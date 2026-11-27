import "server-only";
import Decimal from "decimal.js";
import { Prisma } from "@/generated/prisma/client";
import { database } from "@/server/db/client";
import { identity } from "@/server/auth/core";
import {
  AccessError,
  authorize,
  contextFor,
  requireStepUp,
  scoped,
} from "@/server/authorization/context";
import { can, resource, validateScope } from "./catalog";
import { hrLedgerEnabled } from "./employee-finance";
import { peopleScope } from "@/lib/people-contracts";
import {
  personnelReportQuery,
  personnelAccounts,
  periodRows,
  statement,
  annualRows,
  personnelAccountLabels,
  periodStatusLabels,
  type PersonnelReportDocument,
  type ReportSnapshot,
  type ReportColumn,
  type PersonnelReportQuery,
} from "@/lib/employee-finance-report";
import { renderPersonnelPdf } from "@/server/documents/personnel-pdf";
import {
  renderPersonnelXlsx,
  renderPersonnelCsv,
} from "@/server/documents/personnel-xlsx";

export const personnelReportingEnabled = () =>
  hrLedgerEnabled() && process.env.PUSULA_HR_LEDGER02_FIXTURE === "1";
const views: Record<string, string[]> = {
  periods: ["payroll.view","employeeAdvance.view"],
  salary: ["payroll.view","employeeAdvance.view"],
  advance: ["employeeAdvance.view"],
  work: ["employeeWorkFund.view"],
  reimbursement: ["employeeReimbursement.view"],
  statement: [
    "payroll.view",
    "employeeAdvance.view",
    "employeeWorkFund.view",
    "employeeReimbursement.view",
  ],
  annual: [
    "payroll.view",
    "employeeAdvance.view",
    "employeeWorkFund.view",
    "employeeReimbursement.view",
  ],
};
const accounts: Record<string, string[]> = {
  periods: ["HR_SALARY_DUE", "HR_PAYROLL_EXPENSE","HR_ADVANCE"],
  salary: ["HR_SALARY_DUE", "HR_PAYROLL_EXPENSE","HR_ADVANCE"],
  advance: ["HR_ADVANCE"],
  work: ["HR_WORK"],
  reimbursement: ["HR_REIMBURSE"],
  statement: [...personnelAccounts],
  annual: [...personnelAccounts, "HR_PAYROLL_EXPENSE", "HR_EXPENSE"],
};
const money = (key: string, label: string): ReportColumn => ({
  key,
  label,
  type: "money",
  width: 22,
});
const text = (key: string, label: string): ReportColumn => ({
  key,
  label,
  type: "text",
  width: 28,
});
const titles: Record<string, string> = {
  periods: "Maaş dönem özeti",
  salary: "Açık maaş borçları",
  advance: "Personel maaş avansları",
  work: "Personeldeki iş paraları",
  reimbursement: "Personel masraf alacakları",
  statement: "Personel hesap ekstresi",
  annual: "Aylık ve yıllık personel finansı",
};
export function buildPersonnelReport(
  snapshot: ReportSnapshot,
  q: PersonnelReportQuery,
  generatedAt: string,
) {
  const periods = periodRows(snapshot, q),
    accountStatement = statement(snapshot, q),
    annual = annualRows(snapshot, q);
  const notice =
    "TRY. Borç/alacak şirket defteri perspektifidir; kalan yükümlülükte alacak-borç, avans/iş parasında borç-alacaktır. Bakiye tam yetkili hesap hareketlerinden; tür/fon/kategori filtreleri gösterilen akım satırlarındandır. Departman kırılımı güncel personel kartına göredir; geçmiş departman ataması tutulmaz. Yasal bordro değildir.";
  const document: PersonnelReportDocument = {
    title: titles[q.report],
    company: snapshot.company,
    from: q.from,
    through: q.through,
    generatedAt,
    scope: snapshot.scopeLabel,
    notice,
    sheets: [],
  };
  const periodColumns = [
    text("employeeNumber", "Personel no"),
    text("name", "Personel"),
    text("department", "Departman"),
    money("base", "Temel maaş"),
    money("bonus", "Prim"),
    money("overtime", "Fazla mesai"),
    money("gratuity", "İkramiye"),
    money("other", "Diğer ek kazanç"),
    money("adjustmentUp", "Artırıcı düzeltme"),
    money("adjustmentDown", "Azaltıcı düzeltme"),
    money("netAccrual", "Net tahakkuk"),
    money("offset", "Avans mahsubu"),
    money("grossPaid", "Brüt ödeme hareketi"),
    money("reversedPaid", "Ters çevrilen ödeme"),
    money("paid", "Net gerçek ödeme"),
    money("remaining", "Kalan borç"),
    { key: "dueOn", label: "Vade", type: "date" as const },
    text("status", "Durum"),
  ];
  if (["periods", "salary"].includes(q.report)) {
    const rows = periods.filter(
      (row) => q.report !== "salary" || new Decimal(row.remaining).gt(0),
    );
    document.sheets.push({
      name: "Dönem Özeti",
      columns: periodColumns,
      rows: rows.map((row) => ({
        ...Object.fromEntries(
          periodColumns.map((column) => [
            column.key,
            String(row[column.key as keyof typeof row] ?? ""),
          ]),
        ),
        dueOn: row.dueOn,
        status: periodStatusLabels[row.status],
      })),
    });
    document.sheets.push({
      name: "Ödeme ve Mahsup",
      columns: [
        text("name", "Personel"),
        { key: "bookedOn", label: "Tarih", type: "date" },
        text("kind", "İşlem"),
        money("amount", "Tutar"),
        text("fund", "Fon"),
        text("eventId", "Referans"),
        text("reversesId", "Ters kayıt bağlantısı"),
        text("actorId", "Aktör"),
      ],
      rows: rows.flatMap((row) =>
        row.history
          .filter((e) => ["PAY", "OFFSET"].includes(e.effectiveKind))
          .map((e) => ({ name: row.name, ...e })),
      ),
    });
  } else if (q.report === "annual") {
    const keys = [
      "base",
      "bonus",
      "overtime",
      "gratuity",
      "other",
      "adjustmentUp",
      "adjustment",
      "operating",
      "expense",
      "payrollCash",
      "advanceCash",
      "workCash",
      "reimbursementCash",
      "returns",
      "netCash",
      "offset",
    ] as const;
    const labels = [
      "Maaş gideri",
      "Prim",
      "Fazla mesai",
      "İkramiye",
      "Diğer ek kazanç",
      "Artırıcı düzeltme",
      "Azaltıcı düzeltme",
      "Personel harcaması",
      "Toplam gider",
      "Maaş ödemesi",
      "Avans verme",
      "İş parası verme",
      "Masraf geri ödeme",
      "Alınan iadeler",
      "Net nakit çıkışı",
      "Avans mahsubu",
    ];
    const months = annual.rows.map((row) =>
      money("m" + row.month, `${row.month}. ay`),
    );
    document.sheets.push({
      name: "Yıllık Özet",
      columns: [
        text("metric", "Akım / ay sonu bakiye"),
        ...months,
        money("year", "Yıl toplamı / yıl sonu"),
      ],
      rows: [
        ...keys.map((key, i) => ({
          metric: labels[i],
          ...Object.fromEntries(
            annual.rows.map((row) => ["m" + row.month, row[key]]),
          ),
          year: String(annual.total[key]),
        })),
        ...personnelAccounts.map((kind) => ({
          metric: personnelAccountLabels[kind] + " (ay sonu)",
          ...Object.fromEntries(
            annual.rows.map((row) => ["m" + row.month, row[kind]]),
          ),
          year: annual.rows[11][kind],
        })),
      ],
    });
    document.sheets.push({
      name: "Personel ve Departman",
      columns: [
        text("name", "Personel"),
        text("department", "Departman"),
        money("expense", "Yıllık gider"),
      ],
      rows: annual.byEmployee,
    });
    const departments = new Map<string, Decimal>();
    for (const row of annual.byEmployee)
      departments.set(
        row.department,
        (departments.get(row.department) ?? new Decimal(0)).plus(row.expense),
      );
    document.sheets.push({
      name: "Departman Özeti",
      columns: [
        text("department", "Departman"),
        money("expense", "Yıllık gider"),
      ],
      rows: [...departments].map(([department, total]) => ({
        department,
        expense: total.toFixed(2),
      })),
    });
  } else {
    const selected =
      q.report === "advance"
        ? "HR_ADVANCE"
        : q.report === "work"
          ? "HR_WORK"
          : q.report === "reimbursement"
            ? "HR_REIMBURSE"
            : q.account;
    const totals = accountStatement.totals.filter(
      (row) => !selected || row.account === selected,
    );
    document.sheets.push({
      name: "Hesap Özeti",
      columns: [
        text("account", "Hesap"),
        money("opening", "Açılış"),
        money("debit", "Dönem borç"),
        money("credit", "Dönem alacak"),
        money("net", "Net hareket"),
        money("closing", "Kapanış"),
      ],
      rows: totals.map((row) => ({
        ...row,
        account: personnelAccountLabels[row.account],
      })),
    });
    document.sheets.push({
      name: "Hesap Ekstresi",
      columns: [
        { key: "bookedOn", label: "Tarih", type: "date" },
        text("name", "Personel"),
        text("account", "Hesap"),
        text("kind", "İşlem"),
        text("reason", "Açıklama"),
        text("period", "Maaş dönemi"),
        money("debit", "Borç"),
        money("credit", "Alacak"),
        money("balance", "İşlem sonrası kalan"),
        text("fundLabel", "Fon"),
        text("documentRef", "Belge"),
        text("eventId", "Referans"),
        text("actorId", "Aktör"),
        text("reversesId", "Ters kayıt"),
      ],
      rows: accountStatement.rows
        .filter((row) => !selected || row.accountKind === selected)
        .map(({ before, ...row }) => {
          void before;
          return {
            ...row,
            account:
              personnelAccountLabels[
                row.accountKind as keyof typeof personnelAccountLabels
              ],
            period: row.year ? `${row.year}/${row.month}` : "",
            year: row.year?.toString() ?? null,
            month: row.month?.toString() ?? null,
          };
        }),
    });
  }
  return {
    document,
    periods: ["periods", "salary"].includes(q.report) ? periods : [],
    statement: ["statement", "advance", "work", "reimbursement"].includes(
      q.report,
    )
      ? {
          ...accountStatement,
          rows: accountStatement.rows
            .slice(q.page * 25, (q.page + 1) * 25)
            .map(({ before, ...row }) => {
              void before;
              return row;
            }),
        }
      : null,
    annual: q.report === "annual" ? annual : null,
  };
}

export async function personnelReportingRequest(
  headers: Headers,
  path: string[],
  method: string,
  _input: unknown,
  query: URLSearchParams,
  db = database(),
  source = identity(),
) {
  if (!personnelReportingEnabled())
    throw new AccessError(503, "PEOPLE_CLOUD_REVIEW_REQUIRED");
  if (
    method !== "GET" ||
    !["periods", "statement", "annual", "download"].includes(path[1])
  )
    throw new AccessError(404, "NOT_FOUND");
  const raw = Object.fromEntries(
    [...query].filter(([, value]) => value !== ""),
  );
  const q = personnelReportQuery.parse({
    ...raw,
    report:
      query.get("report") ?? (path[1] === "download" ? "statement" : path[1]),
  });
  if (q.report === "statement" && !q.employee)
    throw new AccessError(422, "EMPLOYEE_REQUIRED_FOR_STATEMENT");
  if (q.report === "advance") q.account = "HR_ADVANCE";
  if (q.report === "work") q.account = "HR_WORK";
  if (q.report === "reimbursement") q.account = "HR_REIMBURSE";
  const s = peopleScope.parse({
    legalEntityId: query.get("company"),
    activityId: query.get("activity") || null,
  });
  const c = await contextFor(headers, db, source),
    r = resource(c, s),
    required =
      q.report === "statement" && q.account
        ? [
            {
              HR_SALARY_DUE: "payroll.view",
              HR_ADVANCE: "employeeAdvance.view",
              HR_WORK: "employeeWorkFund.view",
              HR_REIMBURSE: "employeeReimbursement.view",
            }[q.account],
          ]
        : views[q.report],
    kinds =
      q.report === "statement" && q.account ? [q.account] : accounts[q.report];
  authorize(c, "finance.accounts", r);
  if (path[1] === "download") await requireStepUp(headers, source);
  const snapshot = await scoped(
    c,
    async (tx) => {
      await tx.$queryRaw`SELECT set_config('app.activity_id',${s.activityId ?? ""},true),set_config('statement_timeout','10s',true)`;
      await validateScope(tx, c, s);
      let owner = c.userId;
      if (q.employee) {
        const employee = await tx.employee.findFirst({
          where: { id: q.employee, tenantId: c.tenantId, ...s },
          select: { createdById: true },
        });
        if (!employee) throw new AccessError(404, "EMPLOYEE_NOT_FOUND");
        owner = employee.createdById;
      }
      const target = { ...r, createdById: q.employee ? owner : undefined },
        ownTarget = { ...target, createdById: owner };
      for (const permission of [
        "employees.view",
        "employeeFinance.reports.view",
        ...required,
        ...(q.report === "statement" ? ["employeeFinance.history.view"] : []),
        ...(path[1] === "download" ? ["employeeFinance.reports.export"] : []),
      ]) {
        if (!can(c, permission, target)) authorize(c, permission, ownTarget);
      }
      const permissionSql = Prisma.join(
        [
          "employees.view",
          "employeeFinance.reports.view",
          ...required,
          ...(q.report === "statement" ? ["employeeFinance.history.view"] : []),
          ...(path[1] === "download" ? ["employeeFinance.reports.export"] : []),
        ].map(
          (permission) =>
            Prisma.sql`public.pusula_can(${permission},e."tenantId",e."legalEntityId",e."activityId",e."createdById")`,
        ),
        " AND ",
      );
      const result = await tx.$queryRaw<{ result: ReportSnapshot }[]>`
      WITH selected AS (
       SELECT e.*,d.name department FROM "Employee" e LEFT JOIN "EmployeeDepartment" d ON d.id=e."departmentId"
       WHERE e."tenantId"=${c.tenantId}::uuid AND e."legalEntityId"=${s.legalEntityId}::uuid AND e."activityId" IS NOT DISTINCT FROM ${s.activityId}::uuid
       AND (${q.employee ?? null}::uuid IS NULL OR e.id=${q.employee ?? null}::uuid) AND (${q.department ?? null}::uuid IS NULL OR e."departmentId"=${q.department ?? null}::uuid) AND ${permissionSql}
       ORDER BY e.number LIMIT 501
      ), salary AS (
       SELECT DISTINCT ON (h."employeeId") h.* FROM "EmployeeSalaryHistory" h JOIN selected e ON e.id=h."employeeId" WHERE h."validFrom"<=make_date(${q.year}::int,${q.month}::int,1) AND (h."validTo" IS NULL OR h."validTo">=make_date(${q.year}::int,${q.month}::int,1)) ORDER BY h."employeeId",h."validFrom" DESC
      ), ledger AS (
       SELECT p.id,p.debit::text,p.credit::text,a.kind "accountKind",x.id "eventId",x."employeeId",x."rootId",x."targetId",coalesce(orig."targetId",x."targetId") "sourceTargetId",coalesce(orig."secondaryId",x."secondaryId") "secondaryId",x.kind,coalesce(orig.kind,x.kind) "effectiveKind",coalesce(orig."earningClass",x."earningClass") "earningClass",coalesce(root.year,x.year) "year",coalesce(root.month,x.month) "month",
        o."bookedOn"::text,o."dueOn"::text,o."createdAt" "recordedAt",o."createdById" "actorId",o.reason,o."reversesId",x."documentRef",o."fundAccountId" "fundId",fund.label "fundLabel",coalesce(x."categoryId",orig."categoryId") "categoryId",coalesce(x."categorySnapshot"->>'name',orig."categorySnapshot"->>'name') "categoryName",x."saleId"
       FROM "EmployeeFinanceEvent" x JOIN selected e ON e.id=x."employeeId" JOIN "FinanceOperation" o ON o.id=x."operationId" JOIN "FinancePosting" p ON p."journalId"=x."journalId" JOIN "FinanceAccount" a ON a.id=p."accountId"
       LEFT JOIN "EmployeeFinanceEvent" orig ON x.kind='REVERSE' AND orig.id=x."targetId" LEFT JOIN "EmployeeFinanceEvent" root ON root.id=x."rootId" LEFT JOIN "FinanceAccount" fund ON fund.id=o."fundAccountId"
       WHERE o."bookedOn"<=${q.through}::date ORDER BY o."bookedOn",o."createdAt",x.id,p.id LIMIT 5001
      ) SELECT jsonb_build_object(
       'company',(SELECT name FROM "LegalEntity" WHERE id=${s.legalEntityId}::uuid),
       'employees',coalesce((SELECT jsonb_agg(jsonb_build_object('id',e.id,'number',e.number,'name',e.name,'createdById',e."createdById",'departmentId',e."departmentId",'departmentName',e.department,'active',e.active,'startedOn',e."startedOn"::text,'endedOn',e."endedOn"::text,'salary',CASE WHEN h.id IS NULL THEN NULL ELSE jsonb_build_object('amount',h.amount::text,'currency',h.currency,'validFrom',h."validFrom"::text,'validTo',h."validTo"::text,'paymentDay',h."paymentDay") END)) FROM selected e LEFT JOIN salary h ON h."employeeId"=e.id),'[]'::jsonb),
       'entries',coalesce((SELECT jsonb_agg(to_jsonb(l)) FROM ledger l),'[]'::jsonb),
       'complete',NOT EXISTS(SELECT 1 FROM selected e WHERE NOT public.hr020_employee_complete(e.id,ARRAY[${Prisma.join(kinds)}]::text[])),
       'limited',(SELECT count(*) FROM selected)>500 OR (SELECT count(*) FROM ledger)>5000,
       'scopeLabel','Yetkili personel kapsamı — kullanıcı kaydı sahipliği; çalışan kimliği sahipliği değildir'
      ) result`;
      if (!result[0].result.complete)
        throw new AccessError(403, "PERSONNEL_FINANCE_SCOPE_REQUIRED");
      if (result[0].result.limited)
        throw new AccessError(422, "REPORT_LIMIT_NARROW_FILTER");
      return result[0].result;
    },
    db,
    s.legalEntityId,
  );
  const bundle = buildPersonnelReport(snapshot, q, new Date().toISOString());
  if (path[1] !== "download")
    return {
      ...bundle,
      periodTotals: Object.fromEntries(
        ["netAccrual", "paid", "offset", "remaining"].map((key) => [
          key,
          bundle.periods
            .reduce(
              (n, row) => n.plus(String(row[key as keyof typeof row] ?? "0")),
              new Decimal(0),
            )
            .toFixed(2),
        ]),
      ),
      hasMore: bundle.document.sheets.some(
        (sheet) => sheet.rows.length > (q.page + 1) * 25,
      ),
      periods: bundle.periods
        .slice(q.page * 25, (q.page + 1) * 25)
        .map((row) => ({
          ...row,
          permissions: [
            "payroll.accrue",
            "payroll.adjust",
            "employeeAdvance.offset",
            "payroll.pay",
            "payroll.reverse",
          ].filter((permission) =>
            can(c, permission, {
              ...r,
              createdById: snapshot.employees.find(
                (employee) => employee.id === row.employeeId,
              )?.createdById,
            }),
          ),
        })),
      document: {
        ...bundle.document,
        sheets: bundle.document.sheets.map((sheet) => ({
          ...sheet,
          rows:
            sheet.rows.length > 25
              ? sheet.rows.slice(q.page * 25, (q.page + 1) * 25)
              : sheet.rows,
        })),
      },
      annual: bundle.annual
        ? {
            ...bundle.annual,
            byEmployee: bundle.annual.byEmployee.slice(
              q.page * 25,
              (q.page + 1) * 25,
            ),
          }
        : null,
    };
  const format = query.get("format");
  if (!["pdf", "xlsx", "csv"].includes(format ?? ""))
    throw new AccessError(400, "INVALID_FORMAT");
  let bytes: Uint8Array | string;
  try {
    bytes =
      format === "pdf"
        ? await renderPersonnelPdf(bundle.document)
        : format === "xlsx"
          ? renderPersonnelXlsx(bundle.document)
          : renderPersonnelCsv(bundle.document);
  } catch (error) {
    if (
      error instanceof Error &&
      [
        "XLSX_PRECISION_LIMIT",
        "REPORT_EXPORT_LIMIT",
        "PDF_ROW_TOO_LARGE",
      ].includes(error.message)
    )
      throw new AccessError(422, error.message);
    throw error;
  }
  return new Response(
    typeof bytes === "string" ? bytes : new Uint8Array(bytes),
    {
      headers: {
        "Content-Type":
          format === "pdf"
            ? "application/pdf"
            : format === "xlsx"
              ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="PUSULA-HR-${q.report}-${q.from}-${q.through}.${format}"`,
        "Cache-Control": "private, no-store, max-age=0",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
        Vary: "Cookie",
      },
    },
  );
}
