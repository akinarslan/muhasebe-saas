import "server-only";
import { z } from "zod";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import { peopleLocalEnabled } from "@/server/db/people-local";
import {
  AccessError,
  authorize,
  contextFor,
  scoped,
  requireStepUp,
} from "@/server/authorization/context";
import { resource, validateScope, can, type Tx } from "./catalog";
import {
  employeeFinanceCommand,
  employeeFinancePermissions,
  employeeFinanceView,
  employeeFinanceActions,
} from "@/lib/employee-finance-contracts";
import { peopleScope } from "@/lib/people-contracts";

export function hrLedgerEnabled() {
  return process.env.PUSULA_HR_LEDGER_FIXTURE === "1" && peopleLocalEnabled();
}
export async function requireCompleteEmployeeFinanceScope(tx: Tx) {
  if (!hrLedgerEnabled()) return;
  const rows = await tx.$queryRaw<
    { complete: boolean }[]
  >`SELECT public.hr019_scope_complete() complete`;
  if (!rows[0]?.complete)
    throw new AccessError(403, "PERSONNEL_FINANCE_SCOPE_REQUIRED");
  if (process.env.PUSULA_HR_LEDGER02_FIXTURE === "1") {
    const legacy = await tx.$queryRaw<
      { complete: boolean }[]
    >`SELECT public.hr020_legacy_complete() complete`;
    if (!legacy[0]?.complete)
      throw new AccessError(403, "PERSONNEL_FINANCE_SCOPE_REQUIRED");
  }
}
export async function employeeFinanceRequest(
  headers: Headers,
  path: string[],
  method: string,
  input: unknown,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  if (!hrLedgerEnabled())
    throw new AccessError(503, "PEOPLE_CLOUD_REVIEW_REQUIRED");
  const c = await contextFor(headers, db, source);
  const s = peopleScope.parse(
    method === "GET"
      ? {
          legalEntityId: query.get("company"),
          activityId: query.get("activity") || null,
        }
      : input,
  );
  const scopeResource = resource(c, s);
  const data = method === "POST" ? employeeFinanceCommand.parse(input) : null;
  if (data) await requireStepUp(headers, source);
  try {
    return await scoped(
      c,
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.activity_id',${s.activityId ?? ""},true),set_config('statement_timeout','10s',true),set_config('lock_timeout','3s',true)`;
        await validateScope(tx, c, s);
        const employeeId =
          data?.employeeId ??
          (query.get("employee")
            ? z.uuid().parse(query.get("employee"))
            : null);
        const employee = employeeId
          ? await tx.employee.findFirst({
              where: { id: employeeId, tenantId: c.tenantId, ...s },
              select: { createdById: true },
            })
          : null;
        if (employeeId && !employee)
          throw new AccessError(404, "EMPLOYEE_NOT_FOUND");
        const r = {
          ...scopeResource,
          ...(employee ? { createdById: employee.createdById } : {}),
        };
        if (path[1] !== "capabilities")
          authorize(c, "finance.accounts", scopeResource);
        if (path.length !== 2) throw new AccessError(404, "NOT_FOUND");
        if (data && path[1] === "commands") {
          // Reversal permission is determined against the original event inside SQL.
          if (data.action !== "REVERSE")
            authorize(c, employeeFinancePermissions[data.action], r);
          const rows =
            process.env.PUSULA_HR_LEDGER02_FIXTURE === "1"
              ? await tx.$queryRaw<
                  { id: string }[]
                >`SELECT public.hr020_command(${JSON.stringify(data)}::jsonb) id`
              : await tx.$queryRaw<
                  { id: string }[]
                >`SELECT public.hr019_command(${JSON.stringify(data)}::jsonb) id`;
          return rows[0];
        }
        if (method !== "GET") throw new AccessError(404, "NOT_FOUND");
        if (path[1] === "capabilities") {
          const capabilityResource = process.env.PUSULA_HR_LEDGER02_FIXTURE === "1" && !employeeId ? {...r, createdById:c.userId} : r;
          if (!can(c,"employees.view",r)) authorize(c, "employees.view", capabilityResource);
          return {
            permissions: Object.keys(c.grants).length
              ? [
                  "payroll.view",
                  "payroll.accrue",
                  "payroll.pay",
                  "payroll.adjust",
                  "payroll.reverse",
                  "employeeAdvance.view",
                  "employeeAdvance.issue",
                  "employeeAdvance.offset",
                  "employeeAdvance.return",
                  "employeeAdvance.reverse",
                  "employeeWorkFund.view",
                  "employeeWorkFund.issue",
                  "employeeWorkFund.expense",
                  "employeeWorkFund.return",
                  "employeeWorkFund.reverse",
                  "employeeReimbursement.view",
                  "employeeReimbursement.create",
                  "employeeReimbursement.pay",
                  "employeeReimbursement.reverse",
                  "employeeFinance.history.view",
                  "employeeFinance.reports.view",
                  "employeeFinance.reports.export",
                ].filter((p) => can(c, p, r) || can(c,p,capabilityResource))
              : [],
          };
        }
        const page = z.coerce
          .number()
          .int()
          .min(0)
          .max(10000)
          .parse(query.get("page") ?? 0);
        const from = z.iso.date().parse(query.get("from") ?? "2000-01-01"),
          through = z.iso.date().parse(query.get("through") ?? "2200-12-31");
        if (from > through) throw new AccessError(422, "DATE_RANGE_REJECTED");
        const domain = z
          .enum(["payroll", "advance", "work", "reimbursement", "all"])
          .parse(query.get("domain") ?? "all");
        const views =
          domain === "all"
            ? [
                "payroll.view",
                "employeeAdvance.view",
                "employeeWorkFund.view",
                "employeeReimbursement.view",
              ]
            : [
                employeeFinanceView(
                  {
                    payroll: "ACCRUE",
                    advance: "ADVANCE",
                    work: "WORK",
                    reimbursement: "REIMBURSE",
                  }[domain],
                ),
              ];
        for (const permission of views) authorize(c, permission, r);
        if (path[1] === "funds") {
          const rows = await tx.$queryRaw<
            { id: string; kind: string; label: string }[]
          >`SELECT id,kind,label FROM "FinanceAccount" WHERE kind IN ('CASH','BANK') AND currency='TRY' ORDER BY kind,id LIMIT 100`;
          return { items: rows };
        }
        if (path[1] === "outcome") {
          const key = z.uuid().parse(query.get("key"));
          const rows = await tx.$queryRaw<
            { id: string }[]
          >`SELECT x.id FROM "EmployeeFinanceEvent" x JOIN "FinanceOperation" o ON o.id=x."operationId" WHERE o."requestKey"=${key}::uuid AND o."createdById"=${c.userId}`;
          return { id: rows[0]?.id ?? null };
        }
        if (["overview", "report", "export"].includes(path[1])) {
          for (const permission of [
            "finance.accounts",
            "finance.cash",
            "finance.bank",
          ])
            authorize(c, permission, { ...r, createdById: undefined });
          authorize(c, "employees.view", employeeId ? r : scopeResource);
          authorize(c, "employeeFinance.reports.view", r);
          if (path[1] === "export")
            authorize(c, "employeeFinance.reports.export", r);
          for (const p of [
            "payroll.view",
            "employeeAdvance.view",
            "employeeWorkFund.view",
            "employeeReimbursement.view",
          ])
            authorize(c, p, employeeId ? r : { ...r, createdById: undefined });
          if (employeeId) {
            const rows = await tx.$queryRaw<
              { complete: boolean }[]
            >`SELECT public.hr019_employee_complete(${employeeId}::uuid) complete`;
            if (!rows[0]?.complete)
              throw new AccessError(403, "PERSONNEL_FINANCE_SCOPE_REQUIRED");
          } else await requireCompleteEmployeeFinanceScope(tx);
          const rows = await tx.$queryRaw<{ result: unknown }[]>`
          WITH entries AS (
            SELECT p.debit,p.credit,a.kind,j."bookedOn",coalesce(orig.kind,x.kind) "eventKind" FROM "FinancePosting" p JOIN "FinanceAccount" a ON a.id=p."accountId" JOIN "FinanceJournal" j ON j.id=p."journalId" JOIN "EmployeeFinanceEvent" x ON x."journalId"=j.id LEFT JOIN "EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId"
            WHERE a.kind LIKE 'HR_%' AND j."bookedOn"<=${through}::date AND (${employeeId}::uuid IS NULL OR a.id IN (SELECT "accountId" FROM "EmployeeFinanceAccount" WHERE "employeeId"=${employeeId}::uuid))
          ) SELECT jsonb_build_object('payrollDue',coalesce(sum(credit-debit) FILTER(WHERE kind='HR_SALARY_DUE'),0)::text,'advance',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_ADVANCE'),0)::text,'workFund',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_WORK'),0)::text,'reimbursement',coalesce(sum(credit-debit) FILTER(WHERE kind='HR_REIMBURSE'),0)::text,'expense',coalesce(sum(debit-credit) FILTER(WHERE kind IN ('HR_PAYROLL_EXPENSE','HR_EXPENSE') AND "bookedOn">=${from}::date),0)::text,
          'openingPayrollDue',coalesce(sum(credit-debit) FILTER(WHERE kind='HR_SALARY_DUE' AND "bookedOn"<${from}::date),0)::text,
          'openingAdvance',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_ADVANCE' AND "bookedOn"<${from}::date),0)::text,
          'openingWorkFund',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_WORK' AND "bookedOn"<${from}::date),0)::text,
          'openingReimbursement',coalesce(sum(credit-debit) FILTER(WHERE kind='HR_REIMBURSE' AND "bookedOn"<${from}::date),0)::text,
          'salaryExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_PAYROLL_EXPENSE' AND "eventKind"='ACCRUE' AND "bookedOn">=${from}::date),0)::text,
          'bonusExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_PAYROLL_EXPENSE' AND "eventKind"='BONUS' AND "bookedOn">=${from}::date),0)::text,
          'overtimeExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_PAYROLL_EXPENSE' AND "eventKind"='OVERTIME' AND "bookedOn">=${from}::date),0)::text,
          'extraExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_PAYROLL_EXPENSE' AND "eventKind"='EXTRA' AND "bookedOn">=${from}::date),0)::text,
          'adjustmentExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_PAYROLL_EXPENSE' AND "eventKind"='ADJUST_DOWN' AND "bookedOn">=${from}::date),0)::text,
          'operatingExpense',coalesce(sum(debit-credit) FILTER(WHERE kind='HR_EXPENSE' AND "bookedOn">=${from}::date),0)::text) result FROM entries`;
          const cash = await tx.$queryRaw<
            { netCashOut: string }[]
          >`SELECT coalesce(-sum(m.amount),0)::text "netCashOut",coalesce(sum(greatest(m.amount,0)),0)::text "cashIn",coalesce(sum(greatest(-m.amount,0)),0)::text "cashOut" FROM "FinanceFundMovement" m JOIN "FinanceOperation" o ON o.id=m."operationId" JOIN "EmployeeFinanceEvent" x ON x."operationId"=o.id WHERE o."bookedOn" BETWEEN ${from}::date AND ${through}::date AND (${employeeId}::uuid IS NULL OR x."employeeId"=${employeeId}::uuid)`;
          const byEmployee = await tx.$queryRaw<unknown[]>`SELECT e.id,e.name,
            coalesce(sum(p.credit-p.debit) FILTER(WHERE a.kind='HR_SALARY_DUE'),0)::text "payrollDue",
            coalesce(sum(p.debit-p.credit) FILTER(WHERE a.kind='HR_ADVANCE'),0)::text advance,
            coalesce(sum(p.debit-p.credit) FILTER(WHERE a.kind='HR_WORK'),0)::text "workFund",
            coalesce(sum(p.credit-p.debit) FILTER(WHERE a.kind='HR_REIMBURSE'),0)::text reimbursement,
            coalesce(sum(p.debit-p.credit) FILTER(WHERE a.kind IN ('HR_PAYROLL_EXPENSE','HR_EXPENSE') AND j."bookedOn">=${from}::date),0)::text expense
            FROM "Employee" e LEFT JOIN "FinanceAccount" a ON a."employeeId"=e.id LEFT JOIN "FinancePosting" p ON p."accountId"=a.id AND EXISTS(SELECT 1 FROM "FinanceJournal" posted WHERE posted.id=p."journalId" AND posted."bookedOn"<=${through}::date) LEFT JOIN "FinanceJournal" j ON j.id=p."journalId"
            WHERE e."tenantId"=${c.tenantId}::uuid AND e."legalEntityId"=${s.legalEntityId}::uuid AND e."activityId" IS NOT DISTINCT FROM ${s.activityId}::uuid AND (${employeeId}::uuid IS NULL OR e.id=${employeeId}::uuid) AND (j.id IS NULL OR j."bookedOn"<=${through}::date)
            GROUP BY e.id,e.name ORDER BY e.name,e.id LIMIT 201 OFFSET ${page * 200}`;
          return {
            totals: rows[0].result,
            cash: cash[0],
            from,
            through,
            currency: "TRY",
            employeeBreakdown: byEmployee.slice(0, 200),
            employeeHasMore: byEmployee.length > 200,
          };
        }
        if (path[1] !== "events") throw new AccessError(404, "NOT_FOUND");
        authorize(c, "employeeFinance.history.view", r);
        const eventKind = query.get("kind")
          ? z.enum(employeeFinanceActions).parse(query.get("kind"))
          : null;
        const period = query.get("period")
          ? z
              .string()
              .regex(/^20\d{2}-(0[1-9]|1[0-2])$/)
              .parse(query.get("period"))
          : null;
        const fundId = query.get("fund")
          ? z.uuid().parse(query.get("fund"))
          : null;
        const saleId = query.get("sale")
          ? z.uuid().parse(query.get("sale"))
          : null;
        const status = z
          .enum(["all", "open", "closed", "partial", "reversed", "unknown"])
          .parse(query.get("status") ?? "all");
        const rows = await tx.$queryRaw<unknown[]>`
        WITH events AS (
        SELECT x.id,x."employeeId",e.name,x."createdAt" "recordedAt",x."createdById" "actorId",x.kind,x.year,x.month,x."rootId",x."targetId",x."secondaryId",x."categorySnapshot",x."salarySnapshot",x."documentRef",x.purpose,x."expectedCloseOn"::text,x."saleId",x.quantity::text,x."unitRate"::text,
          o.amount::text,o."bookedOn"::text,o."dueOn"::text,o.reason,o."journalId",o."fundAccountId",f.label "fundLabel",r.id "reversalId",
          CASE WHEN x.kind='ACCRUE' THEN public.hr019_balance(x.id,'HR_SALARY_DUE') WHEN x.kind='ADVANCE' THEN public.hr019_balance(x.id,'HR_ADVANCE') WHEN x.kind='WORK' THEN public.hr019_balance(x.id,'HR_WORK') WHEN x.kind IN ('SPEND','REIMBURSE') AND public.pusula_can('employeeReimbursement.view',x."tenantId",x."legalEntityId",x."activityId",e."createdById") THEN public.hr019_balance(x.id,'HR_REIMBURSE') END::text balance
        FROM "EmployeeFinanceEvent" x JOIN "Employee" e ON e.id=x."employeeId" JOIN "FinanceOperation" o ON o.id=x."operationId"
        LEFT JOIN "FinanceAccount" f ON f.id=o."fundAccountId" LEFT JOIN "EmployeeFinanceEvent" r ON r.kind='REVERSE' AND r."targetId"=x.id
        WHERE (${employeeId}::uuid IS NULL OR x."employeeId"=${employeeId}::uuid) AND o."bookedOn" BETWEEN ${from}::date AND ${through}::date
          AND (${eventKind}::text IS NULL OR x.kind=${eventKind})
          AND (${fundId}::uuid IS NULL OR o."fundAccountId"=${fundId}::uuid)
          AND (${saleId}::uuid IS NULL OR x."saleId"=${saleId}::uuid)
          AND (${period}::text IS NULL OR EXISTS(SELECT 1 FROM "EmployeeFinanceEvent" root WHERE root.id=x."rootId" AND lpad(root.year::text,4,'0')||'-'||lpad(root.month::text,2,'0')=${period}))
          AND (${domain}='all' OR public.hr019_view(CASE WHEN x.kind='REVERSE' THEN (SELECT orig.kind FROM "EmployeeFinanceEvent" orig WHERE orig.id=x."targetId") ELSE x.kind END)=${views[0]})
        ), classified AS (SELECT events.*,CASE WHEN kind='REVERSE' OR "reversalId" IS NOT NULL THEN 'reversed' WHEN kind NOT IN ('ACCRUE','ADVANCE','WORK','SPEND','REIMBURSE') THEN 'closed' WHEN balance IS NULL THEN 'unknown' WHEN balance::numeric=0 THEN 'closed' WHEN balance::numeric<amount::numeric THEN 'partial' ELSE 'open' END status FROM events)
        SELECT * FROM classified WHERE (${status}='all' OR status=${status}) ORDER BY "bookedOn" DESC,"recordedAt" DESC,id DESC LIMIT 26 OFFSET ${page * 25}`;
        return { items: rows.slice(0, 25), hasMore: rows.length > 25, page };
      },
      db,
      s.legalEntityId,
    );
  } catch (error) {
    if (error instanceof AccessError || error instanceof z.ZodError)
      throw error;
    const record=(value:unknown):Record<string,unknown>=>value!==null&&typeof value==='object'?value as Record<string,unknown>:{};
    const meta=record(record(error).meta);
    const sqlState=meta.code??record(record(meta.driverAdapterError).cause).originalCode;
    if (sqlState === "42501")
      throw new AccessError(403, "FORBIDDEN");
    throw new AccessError(409, "EMPLOYEE_FINANCE_COMMAND_REJECTED");
  }
}
