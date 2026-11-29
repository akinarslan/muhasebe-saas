import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import { peopleLocalEnabled } from "@/server/db/people-local";
import {
  contextFor,
  scoped,
  authorize,
  AccessError,
  type Context,
  requireStepUp,
} from "@/server/authorization/context";
import {
  resource,
  validateScope,
  can,
  hash,
  type Scope,
  type Tx,
} from "./catalog";
import * as C from "@/lib/people-contracts";
import { expenseGroups, legacyExpenseKeys } from "@/lib/expense-categories";

const edit = z.object({ id: z.uuid(), version: z.number().int().positive() });
const employeePublic = {
  id: true,
  number: true,
  name: true,
  phone: true,
  email: true,
  departmentId: true,
  jobTitle: true,
  startedOn: true,
  endedOn: true,
  active: true,
  version: true,
  createdById: true,
  createdAt: true,
  updatedAt: true,
} as const;
const stableKey = (value: string) => {
  const h = createHash("sha256").update(value).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
};
export async function peopleCommand(tx: Tx, op: string, input: object) {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT public.db02_command(${op},${JSON.stringify(input)}::jsonb) id`;
  return rows[0];
}
async function invoiceUpdateCommand(tx: Tx, input: object) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT public.db02_invoice_update(${JSON.stringify(input)}::jsonb) id`;
  return rows[0];
}
async function invoiceApproveCommand(tx: Tx, input: object) {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT public.b1_invoice_approve(${JSON.stringify(input)}::jsonb) id`;
  return rows[0];
}
export async function seedExpenseCategories(tx: Tx, c: Context, s: Scope) {
  authorize(c, "expenseCategories.view", resource(c, s));
  authorize(c, "expenseCategories.sensitive.view", resource(c, s));
  authorize(c, "expenseCategories.manage", resource(c, s));
  authorize(c, "expenseCategories.sensitive.manage", resource(c, s));
  // User edits are retained. Stable system keys are not labels or sort positions.
  const roots = Object.entries(expenseGroups);
  const existing = await tx.expenseCategory.findMany({
    where: { tenantId: c.tenantId, ...s },
    select: { id: true, systemKey: true, sensitive: true },
  });
  const byKey = new Map<string, { id: string; sensitive: boolean }>(
    existing.flatMap((row) => (row.systemKey ? [[row.systemKey, row]] : [])),
  );
  for (const [i, [name, children]] of roots.entries()) {
    let root = byKey.get(`root:${i}`);
    if (!root) {
      const { id } = await peopleCommand(tx, "category.save", {
        ...s,
        name,
        systemKey: `root:${i}`,
        requestKey: stableKey(
          `${c.tenantId}:${s.legalEntityId}:${s.activityId}:root:${i}`,
        ),
        parentId: null,
        position: i,
        active: true,
        sensitive: i === 3,
      });
      root = { id, sensitive: i === 3 };
      byKey.set(`root:${i}`, root);
    }
    for (const [j, child] of children.entries()) {
      const systemKey = `child:${i}:${j}`;
      if (byKey.has(systemKey)) continue;
      await peopleCommand(tx, "category.save", {
        ...s,
        name: child,
        systemKey,
        requestKey: stableKey(
          `${c.tenantId}:${s.legalEntityId}:${s.activityId}:${systemKey}`,
        ),
        parentId: root.id,
        position: j,
        active: true,
        sensitive: root.sensitive,
      });
    }
  }
  const unknown = byKey.get("root:7");
  if (!unknown) throw new AccessError(409, "CATEGORY_SEED_STATE_REJECTED");
  if (!byKey.has("legacy:INSTALLATION"))
    await peopleCommand(tx, "category.save", {
      ...s,
      name: "Kurulum (eski kategori)",
      systemKey: "legacy:INSTALLATION",
      requestKey: stableKey(
        `${c.tenantId}:${s.legalEntityId}:${s.activityId}:legacy:INSTALLATION`,
      ),
      parentId: unknown.id,
      position: 99,
      active: true,
      sensitive: false,
    });
  return { seeded: true };
}
export async function employeeDetail(tx: Tx, c: Context, s: Scope, id: string) {
  const employee = await tx.employee.findFirst({
    where: { id, tenantId: c.tenantId, ...s },
    select: employeePublic,
  });
  if (!employee) throw new AccessError(404, "EMPLOYEE_NOT_FOUND");
  const r = { ...resource(c, s), createdById: employee.createdById };
  authorize(c, "employees.view", r);
  const [privateData, salaries] = await Promise.all([
    can(c, "employees.sensitive.view", r)
      ? tx.employeePrivate.findFirst({
          where: { employeeId: id, tenantId: c.tenantId, ...s },
          select: { iban: true, notes: true },
        })
      : undefined,
    can(c, "employees.salary.view", r)
      ? tx.employeeSalaryHistory.findMany({
          where: { employeeId: id, tenantId: c.tenantId, ...s },
          orderBy: { validFrom: "desc" },
          take: 100,
          select: {
            id: true,
            amount: true,
            currency: true,
            validFrom: true,
            validTo: true,
            paymentDay: true,
            reason: true,
          },
        })
      : undefined,
  ]);
  return {
    employee,
    ...(privateData !== undefined ? { privateData } : {}),
    ...(salaries !== undefined ? { salaries } : {}),
  };
}
export async function peopleRequest(
  headers: Headers,
  path: string[],
  method: string,
  input: unknown,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  if (!peopleLocalEnabled())
    throw new AccessError(503, "PEOPLE_CLOUD_REVIEW_REQUIRED");
  const c = await contextFor(headers, db, source);
  const s = C.peopleScope.parse(
    method === "GET"
      ? {
          legalEntityId: query.get("company"),
          activityId: query.get("activity") || null,
        }
      : input && typeof input === "object" && "data" in input
        ? input.data
        : input && typeof input === "object" && "employee" in input
          ? input.employee
          : input,
  );
  const [, kind, id, sub] = path;
  if (path.length > 4) throw new AccessError(404, "NOT_FOUND");
  if (method === "POST" && kind === "invoices" && id && sub === "approve") {
    authorize(c, "expenseInvoices.manage", resource(c, s));
    authorize(c, "finance.accounts", resource(c, s));
    authorize(c, "finance.approve", resource(c, s));
    authorize(c, "finance.payables", resource(c, s));
    await requireStepUp(headers, source);
  }
  try {
    return await scoped(
      c,
      async (tx) => {
        await tx.$queryRaw`SELECT set_config('app.activity_id',${s.activityId ?? ""},true),set_config('statement_timeout','10s',true),set_config('lock_timeout','3s',true)`;
        await validateScope(tx, c, s);
        const r = resource(c, s);
        if (method === "GET") {
          if (kind === "employees") {
            if (id) return employeeDetail(tx, c, s, z.uuid().parse(id));
            const listingResource=process.env.PUSULA_HR_LEDGER02_FIXTURE==='1'?{...r,createdById:c.userId}:r;
            if(!can(c,"employees.view",r)) authorize(c, "employees.view", listingResource);
            const q = z
              .string()
              .max(200)
              .parse(query.get("q") ?? "");
            const page = z.coerce
              .number()
              .int()
              .min(0)
              .max(10000)
              .parse(query.get("page") ?? 0);
            const active = z
              .enum(["all", "true", "false"])
              .parse(query.get("active") ?? "true");
            const departmentId = query.get("department")
              ? z.uuid().parse(query.get("department"))
              : undefined;
            const order = z
              .enum(["number", "name"])
              .parse(query.get("order") ?? "number");
            const number = Number(q.replace(/^PER-/i, ""));
            const where = {
              tenantId: c.tenantId,
              ...s,
              ...(active !== "all" ? { active: active === "true" } : {}),
              ...(departmentId ? { departmentId } : {}),
              ...(q
                ? {
                    OR: [
                      { name: { contains: q, mode: "insensitive" as const } },
                      ...(Number.isSafeInteger(number) && number > 0
                        ? [{ number }]
                        : []),
                    ],
                  }
                : {}),
            };
            const [rows, departments] = await Promise.all([
              tx.employee.findMany({
                where,
                select: employeePublic,
                orderBy:
                  order === "name"
                    ? [{ name: "asc" }, { id: "asc" }]
                    : { number: "asc" },
                skip: page * 25,
                take: 26,
              }),
              tx.employeeDepartment.findMany({
                where: { tenantId: c.tenantId, legalEntityId: s.legalEntityId },
                orderBy: [{ position: "asc" }, { name: "asc" }],
                take: 200,
              }),
            ]);
            return {
              rows: rows.slice(0, 25),
              hasMore: rows.length > 25,
              financeEnabled: process.env.PUSULA_HR_LEDGER_FIXTURE === "1",
              reportingEnabled:process.env.PUSULA_HR_LEDGER02_FIXTURE === "1",
              departments,
              capabilities: [
                "create",
                "edit",
                "deactivate",
                "sensitive.view",
                "sensitive.manage",
                "salary.view",
                "salary.manage",
                "departments.manage",
              ].filter((k) => can(c, `employees.${k}`, r)),
            };
          }
          if (kind === "categories") {
            authorize(c, "expenseCategories.view", r);
            if (id && sub === "history")
              return {
                rows: await tx.expenseCategoryRevision.findMany({
                  where: {
                    tenantId: c.tenantId,
                    ...s,
                    categoryId: z.uuid().parse(id),
                  },
                  orderBy: { version: "desc" },
                  take: 100,
                }),
              };
            const rows = await tx.expenseCategory.findMany({
              where: { tenantId: c.tenantId, ...s },
              orderBy: [{ position: "asc" }, { name: "asc" }],
              take: 501,
            });
            if (rows.length > 500)
              throw new AccessError(422, "CATEGORY_LIMIT_NARROW_SCOPE");
            return {
              rows,
              legacyMapping: Object.entries(legacyExpenseKeys).map(
                ([code, key]) => ({
                  code,
                  categoryId: rows.find((c) => c.systemKey === key)?.id ?? null,
                  sensitive: code === "STAFF",
                  classification:
                    code === "OTHER" ? "UNKNOWN" : "PRESERVED_LEGACY",
                }),
              ),
              canManage: can(c, "expenseCategories.manage", r),
              canSensitive: can(c, "expenseCategories.sensitive.manage", r),
            };
          }
          if (kind === "invoices") {
            authorize(c, "expenseInvoices.view", r);
            if (id === "suppliers" && !sub) {
              authorize(c, "suppliers.view", r);
              authorize(c, "finance.payables", r);
              const rows = await tx.supplier.findMany({
                where: {
                  tenantId: c.tenantId,
                  ...s,
                  active: true,
                },
                select: { id: true, name: true },
                orderBy: [{ name: "asc" }, { id: "asc" }],
                take: 201,
              });
              if (rows.length > 200)
                throw new AccessError(422, "SUPPLIER_LIMIT_NARROW_SCOPE");
              return { rows };
            }
            const year = z.coerce
              .number()
              .int()
              .min(2000)
              .max(2200)
              .parse(query.get("year") ?? new Date().getUTCFullYear());
            const month = z.coerce
              .number()
              .int()
              .min(1)
              .max(12)
              .parse(query.get("month") ?? new Date().getUTCMonth() + 1);
            const page = z.coerce
              .number()
              .int()
              .min(0)
              .max(10000)
              .parse(query.get("page") ?? 0);
            const lifecycleEnabled = (
              await tx.$queryRaw<{ enabled: boolean }[]>`
                SELECT to_regprocedure('public.db02_invoice_update(jsonb)') IS NOT NULL enabled
              `
            )[0]?.enabled ?? false;
            const rows = await tx.expenseInvoice.findMany({
              where: {
                tenantId: c.tenantId,
                ...s,
                serviceYear: year,
                serviceMonth: month,
                ...(query.get("provider")
                  ? {
                      provider: {
                        contains: z
                          .string()
                          .max(200)
                          .parse(query.get("provider")),
                        mode: "insensitive" as const,
                      },
                    }
                  : {}),
                ...(query.get("category")
                  ? { categoryId: z.uuid().parse(query.get("category")) }
                  : {}),
              },
              orderBy: [{ dueOn: "asc" }, { id: "asc" }],
              take: 26,
              skip: page * 25,
              select: {
                id: true,
                categoryId: true,
                categoryName: true,
                provider: true,
                invoiceNumber: true,
                subscriberNo: true,
                installationNo: true,
                serviceYear: true,
                serviceMonth: true,
                issuedOn: true,
                bookedOn: true,
                dueOn: true,
                net: true,
                vat: true,
                gross: true,
                currency: true,
                documentRef: true,
                description: true,
                sourceExpenseId: true,
              },
            });
            const lifecycleRows =
              lifecycleEnabled && rows.length
                ? await tx.$queryRaw<
                    { id: string; version: number; status: string }[]
                  >`
                    SELECT id,version,status FROM "ExpenseInvoice"
                    WHERE id=ANY(${rows.map((row) => row.id)}::uuid[])`
                : [];
            const lifecycleById = new Map(
              lifecycleRows.map((row) => [row.id, row]),
            );
            // Financial authority stays in the original ledger. No source => unknown.
            const linked = rows.flatMap((x) =>
              x.sourceExpenseId ? [x.sourceExpenseId] : [],
            );
            type Balance = {
              id: string;
              supplierId: string | null;
              paid: string;
              outstanding: string;
              status: string;
            };
            const balances =
              linked.length &&
              can(c, "finance.accounts", r) &&
              can(c, "finance.payables", r)
                ? await tx.$queryRaw<Balance[]>`
            SELECT x.id,x."supplierId",CASE WHEN rev.id IS NOT NULL THEN 'REVERSED' WHEN x.payment<>'CREDIT' OR coalesce(a.paid,0)>=x.net+x.vat THEN 'PAID' WHEN x."dueOn"<CURRENT_DATE THEN 'OVERDUE' WHEN coalesce(a.paid,0)>0 THEN 'PARTIAL' ELSE 'UNPAID' END status,
              CASE WHEN rev.id IS NOT NULL THEN NULL WHEN x.payment<>'CREDIT' THEN (x.net+x.vat)::text ELSE coalesce(a.paid,0)::numeric(18,2)::text END paid,
              CASE WHEN rev.id IS NOT NULL THEN NULL WHEN x.payment<>'CREDIT' THEN '0' ELSE (x.net+x.vat-coalesce(a.paid,0))::text END outstanding
            FROM "FinanceExpense" x LEFT JOIN "FinanceJournal" rev ON rev."reversesId"=x."journalId"
              AND rev."bookedOn"<=CURRENT_DATE
            LEFT JOIN (SELECT a."sourceJournalId",sum(a.amount) paid FROM "FinanceAllocation" a
              JOIN "FinanceOperation" p ON p.id=a."operationId"
              WHERE p."bookedOn"<=CURRENT_DATE GROUP BY a."sourceJournalId") a ON a."sourceJournalId"=x."journalId"
            WHERE x.id=ANY(${linked}::uuid[])`
                : [];
            const byId = new Map(balances.map((x) => [x.id, x]));
            return {
              lifecycleEnabled,
              rows: rows.slice(0, 25).map((row) => ({
                ...row,
                version: lifecycleById.get(row.id)?.version ?? 1,
                ...(row.sourceExpenseId && byId.get(row.sourceExpenseId)
                  ? byId.get(row.sourceExpenseId)
                  : {
                      paid: null,
                      outstanding: null,
                      supplierId: null,
                      status: row.sourceExpenseId
                        ? "LEDGER_UNAVAILABLE"
                        : "DRAFT",
                    }),
                id: row.id,
              })),
              hasMore: rows.length > 25,
            };
          }
        }
        if (method !== "POST") throw new AccessError(405, "METHOD_UNAVAILABLE");
        const action =
          kind === "employees"
            ? sub === "private"
              ? "employees.sensitive.manage"
              : sub === "salary"
                ? "employees.salary.manage"
                : sub === "status"
                  ? "employees.deactivate"
                  : id
                    ? "employees.edit"
                    : "employees.create"
            : kind === "departments"
              ? "employees.departments.manage"
              : kind === "categories"
                ? "expenseCategories.manage"
                : kind === "invoices"
                  ? "expenseInvoices.manage"
                  : null;
        if (action) authorize(c, action, r);
        if (kind === "categories" && id === "seed")
          return seedExpenseCategories(tx, c, s);
        if (kind === "employees") {
          if (!id) {
            if (input && typeof input === "object" && "employee" in input) {
              const draft = C.employeeWithDetails.parse(input);
              if (draft.privateData)
                authorize(c, "employees.sensitive.manage", r);
              if (draft.salary) authorize(c, "employees.salary.manage", r);
              const result = await peopleCommand(tx, "employee.create", {
                ...draft.employee,
                initialDetailsHash: hash({
                  privateData: draft.privateData ?? null,
                  salary: draft.salary ?? null,
                }),
              });
              if (draft.privateData)
                await peopleCommand(tx, "private.save", {
                  ...C.privateInput.parse({ ...s, ...draft.privateData }),
                  employeeId: result.id,
                });
              if (draft.salary)
                await peopleCommand(tx, "salary.create", {
                  ...C.salaryInput.parse({
                    ...s,
                    ...draft.salary,
                    requestKey: stableKey(
                      `${draft.employee.requestKey}:initial-salary`,
                    ),
                  }),
                  employeeId: result.id,
                });
              return result;
            }
            return peopleCommand(
              tx,
              "employee.create",
              C.employeeInput.parse(input),
            );
          }
          const employeeId = z.uuid().parse(id);
          if (sub === "private")
            return peopleCommand(tx, "private.save", {
              ...C.privateInput.parse(input),
              employeeId,
            });
          if (sub === "salary")
            return peopleCommand(tx, "salary.create", {
              ...C.salaryInput.parse(input),
              employeeId,
            });
          if (sub === "status")
            return peopleCommand(tx, "employee.status", {
              ...C.peopleScope
                .extend({
                  active: z.boolean(),
                  version: z.number().int().positive(),
                })
                .strict()
                .parse(input),
              id: employeeId,
            });
          const changed = z
            .object({
              version: z.number().int().positive(),
              data: C.employeeInput,
            })
            .strict()
            .parse(input);
          return peopleCommand(tx, "employee.edit", {
            ...changed.data,
            ...edit.parse({ id: employeeId, version: changed.version }),
          });
        }
        if (kind === "departments" || kind === "categories") {
          const contract =
            kind === "departments" ? C.departmentInput : C.categoryInput;
          if (!id)
            return peopleCommand(
              tx,
              kind === "departments" ? "department.save" : "category.save",
              contract.parse(input),
            );
          const changed = z
            .object({ version: z.number().int().positive(), data: contract })
            .strict()
            .parse(input);
          return peopleCommand(
            tx,
            kind === "departments" ? "department.save" : "category.save",
            {
              ...changed.data,
              ...edit.parse({ id, version: changed.version }),
            },
          );
        }
        if (kind === "invoices" && id && sub === "approve")
          return invoiceApproveCommand(
            tx,
            C.invoiceApproval.parse({ ...(input as object), id }),
          );
        if (kind === "invoices" && id && !sub) {
          const changed = C.invoiceUpdate.parse({ ...(input as object), id });
          return invoiceUpdateCommand(tx, {
            ...changed.data,
            id: changed.id,
            version: changed.version,
          });
        }
        if (kind === "invoices" && !id)
          return peopleCommand(
            tx,
            "invoice.create",
            C.invoiceInput.parse(input),
          );
        throw new AccessError(404, "NOT_FOUND");
      },
      db,
      s.legalEntityId,
    );
  } catch (error) {
    if (error instanceof AccessError || error instanceof z.ZodError)
      throw error;
    // No SQL payload, server diagnostic, private field or credential reaches the UI.
    throw new AccessError(409, "PEOPLE_CONSTRAINT_OR_CONFLICT");
  }
}
