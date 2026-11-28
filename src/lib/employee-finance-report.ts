import Decimal from "decimal.js";
import { z } from "zod";

export const personnelAccounts = [
  "HR_SALARY_DUE",
  "HR_ADVANCE",
  "HR_WORK",
  "HR_REIMBURSE",
] as const;
export type PersonnelAccount = (typeof personnelAccounts)[number];
export const personnelReportQuery = z
  .object({
    report: z
      .enum([
        "periods",
        "statement",
        "annual",
        "salary",
        "advance",
        "work",
        "reimbursement",
      ])
      .default("periods"),
    year: z.coerce.number().int().min(2000).max(2200),
    month: z.coerce.number().int().min(1).max(12).default(11),
    from: z.iso.date(),
    through: z.iso.date(),
    employee: z.uuid().optional(),
    department: z.uuid().optional(),
    account: z.enum(personnelAccounts).optional(),
    kind: z
      .string()
      .regex(/^[A-Z_]{1,30}$/)
      .optional(),
    period: z
      .string()
      .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
      .optional(),
    fund: z.uuid().optional(),
    category: z.uuid().optional(),
    sale: z.uuid().optional(),
    status: z
      .enum([
        "all",
        "UNPREPARED",
        "AWAITING_ACCRUAL",
        "WAITING_PAYMENT",
        "PARTIAL",
        "PAID",
        "OVERDUE",
        "REVERSED",
        "open",
        "closed",
      ])
      .default("all"),
    overdue: z.enum(["true", "false"]).default("false"),
    page: z.coerce.number().int().min(0).max(10000).default(0),
  })
  .refine((q) => q.from <= q.through, { message: "DATE_RANGE_REJECTED" });
export type PersonnelReportQuery = z.infer<typeof personnelReportQuery>;
export type ReportEmployee = {
  id: string;
  number: number;
  name: string;
  createdById: string;
  departmentId: string | null;
  departmentName: string | null;
  startedOn: string;
  endedOn: string | null;
  active: boolean;
  salary: {
    amount: string;
    currency: string;
    validFrom: string;
    validTo: string | null;
    paymentDay: number;
  } | null;
};
export type LedgerEntry = {
  id: string;
  employeeId: string;
  eventId: string;
  rootId: string;
  targetId: string | null;
  secondaryId?: string | null;
  sourceTargetId?: string | null;
  kind: string;
  effectiveKind: string;
  earningClass: string | null;
  bookedOn: string;
  recordedAt: string;
  year: number | null;
  month: number | null;
  dueOn: string | null;
  actorId: string;
  reason: string;
  documentRef: string;
  fundId: string | null;
  fundLabel: string | null;
  categoryId: string | null;
  categoryName: string | null;
  saleId: string | null;
  accountKind: string;
  debit: string;
  credit: string;
  reversesId: string | null;
};
export type ReportSnapshot = {
  employees: ReportEmployee[];
  entries: LedgerEntry[];
  company: string;
  complete: boolean;
  limited: boolean;
  scopeLabel: string;
};
const zero = () => new Decimal(0);
const sum = (entries: LedgerEntry[], value: (e: LedgerEntry) => Decimal) =>
  entries.reduce((n, e) => n.plus(value(e)), zero());
const delta = (e: LedgerEntry) => new Decimal(e.debit).minus(e.credit);
const liability = (kind: string) =>
  kind === "HR_SALARY_DUE" || kind === "HR_REIMBURSE";
const normal = (e: LedgerEntry) =>
  liability(e.accountKind) ? delta(e).negated() : delta(e);
const amount = (n: Decimal) => n.toFixed(2);
const endOfMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
const balances = (entries: LedgerEntry[]) =>
  Object.fromEntries(
    personnelAccounts.map((kind) => [
      kind,
      amount(
        sum(
          entries.filter((e) => e.accountKind === kind),
          normal,
        ),
      ),
    ]),
  ) as Record<PersonnelAccount, string>;
export function periodRows(snapshot: ReportSnapshot, q: PersonnelReportQuery) {
  const monthStart = `${q.year}-${String(q.month).padStart(2, "0")}-01`,
    monthEnd = endOfMonth(q.year, q.month);
  return snapshot.employees
    .filter(
      (e) => e.startedOn <= monthEnd && (!e.endedOn || e.endedOn >= monthStart),
    )
    .map((employee) => {
      const entries = snapshot.entries.filter(
        (e) =>
          e.employeeId === employee.id &&
          e.accountKind === "HR_SALARY_DUE" &&
          e.year === q.year &&
          e.month === q.month &&
          e.bookedOn <= q.through,
      );
      const originals = entries.filter((e) => e.kind === "ACCRUE");
      const active = originals
        .filter(
          (e) =>
            !entries.some(
              (r) =>
                r.kind === "REVERSE" &&
                r.effectiveKind === "ACCRUE" &&
                r.targetId === e.eventId,
            ),
        )
        .at(-1);
      const component = (kind: string, classification?: string) =>
        amount(
          sum(
            entries.filter(
              (e) =>
                e.effectiveKind === kind &&
                (!classification || e.earningClass === classification),
            ),
            normal,
          ),
        );
      const base = component("ACCRUE"),
        bonus = component("BONUS"),
        overtime = component("OVERTIME");
      const gratuity = component("EXTRA", "GRATUITY"),
        adjustmentUp = component("EXTRA", "ADJUST_UP");
      const other = amount(
        sum(
          entries.filter(
            (e) =>
              e.effectiveKind === "EXTRA" &&
              !["GRATUITY", "ADJUST_UP"].includes(e.earningClass ?? ""),
          ),
          normal,
        ),
      );
      const adjustmentDown = amount(
        sum(
          entries.filter((e) => e.effectiveKind === "ADJUST_DOWN"),
          normal,
        ).negated(),
      );
      const netAccrual = sum(
        entries.filter((e) =>
          ["ACCRUE", "BONUS", "OVERTIME", "EXTRA", "ADJUST_DOWN"].includes(
            e.effectiveKind,
          ),
        ),
        normal,
      );
      const grossPaid = sum(
          entries.filter((e) => e.kind === "PAY"),
          (e) => delta(e),
        ),
        reversedPaid = sum(
          entries.filter(
            (e) => e.kind === "REVERSE" && e.effectiveKind === "PAY",
          ),
          (e) => delta(e).negated(),
        );
      const paid = grossPaid.minus(reversedPaid),
        offset = sum(
          entries.filter((e) => e.effectiveKind === "OFFSET"),
          (e) => delta(e),
        );
      const remaining = sum(entries, normal),
        dueOn = active?.dueOn ?? null;
      const isOverdue = remaining.gt(0) && dueOn !== null && dueOn < q.through;
      const tariff =
        employee.salary?.currency === "TRY" ? employee.salary.amount : null;
      const eligibleForAccrual =
        employee.active &&
        employee.startedOn <= monthEnd &&
        (!employee.endedOn || employee.endedOn >= monthStart);
      const paymentStatus = !active
        ? originals.length
          ? "REVERSED"
          : tariff && eligibleForAccrual
            ? "AWAITING_ACCRUAL"
            : "UNPREPARED"
        : remaining.eq(0)
          ? "PAID"
          : paid.plus(offset).gt(0)
            ? "PARTIAL"
            : "WAITING_PAYMENT";
      const status = isOverdue ? "OVERDUE" : paymentStatus;
      return {
        employeeId: employee.id,
        employeeNumber: String(employee.number),
        name: employee.name,
        department: employee.departmentName ?? "Belirtilmedi",
        year: q.year,
        month: q.month,
        base,
        bonus,
        overtime,
        gratuity,
        other,
        adjustmentUp,
        adjustmentDown,
        netAccrual: amount(netAccrual),
        grossPaid: amount(grossPaid),
        reversedPaid: amount(reversedPaid),
        paid: amount(paid),
        offset: amount(offset),
        remaining: amount(remaining),
        dueOn,
        status,
        paymentStatus,
        isOverdue,
        accrualId: active?.eventId ?? null,
        tariff,
        eligibleForAccrual,
        startedOn: employee.startedOn,
        endedOn: employee.endedOn,
        partialEmployment:
          employee.startedOn > monthStart ||
          (!!employee.endedOn && employee.endedOn < monthEnd),
        openAdvance: balances(
          snapshot.entries.filter(
            (e) => e.employeeId === employee.id && e.bookedOn <= q.through,
          ),
        ).HR_ADVANCE,
        history: entries.map((e) => ({
          eventId: e.eventId,
          kind: e.kind,
          effectiveKind: e.effectiveKind,
          bookedOn: e.bookedOn,
          amount: amount(delta(e).abs()),
          fund: e.fundLabel,
          actorId: e.actorId,
          reversesId: e.reversesId,
        })),
      };
    })
    .filter(
      (row) =>
        (q.status === "all" || row.status === q.status) &&
        (q.overdue !== "true" || row.isOverdue),
    );
}
const rowMatches = (e: LedgerEntry, q: PersonnelReportQuery) =>
  (!q.kind || e.kind === q.kind) &&
  (!q.period || `${e.year}-${String(e.month).padStart(2, "0")}` === q.period) &&
  (!q.fund || e.fundId === q.fund) &&
  (!q.category || e.categoryId === q.category) &&
  (!q.sale || e.saleId === q.sale);
export function statement(snapshot: ReportSnapshot, q: PersonnelReportQuery) {
  const entries = snapshot.entries
    .filter(
      (e) =>
        personnelAccounts.includes(e.accountKind as PersonnelAccount) &&
        (!q.account || e.accountKind === q.account) &&
        e.bookedOn <= q.through,
    )
    .sort(
      (a, b) =>
        a.bookedOn.localeCompare(b.bookedOn) ||
        a.recordedAt.localeCompare(b.recordedAt) ||
        a.eventId.localeCompare(b.eventId) ||
        a.id.localeCompare(b.id),
    );
  const opening = balances(entries.filter((e) => e.bookedOn < q.from)),
    closing = balances(entries);
  const visibleClasses=personnelAccounts.filter(kind=>!q.account || q.account===kind);
  const pickBalances=(values:Record<string,string>)=>Object.fromEntries(visibleClasses.map(kind=>[kind,values[kind]]));
  const totals = visibleClasses.map((kind) => {
    const rows = entries.filter(
      (e) => e.bookedOn >= q.from && e.accountKind === kind,
    );
    return {
      account: kind,
      opening: opening[kind],
      debit: amount(sum(rows, (e) => new Decimal(e.debit))),
      credit: amount(sum(rows, (e) => new Decimal(e.credit))),
      net: amount(sum(rows, normal)),
      closing: closing[kind],
    };
  });
  const running = Object.fromEntries(
    personnelAccounts.map((kind) => [kind, zero()]),
  ) as Record<PersonnelAccount, Decimal>;
  const byPerson = new Map<string, Record<PersonnelAccount, Decimal>>();
  const names = new Map(snapshot.employees.map((e) => [e.id, e.name]));
  const source = (e: LedgerEntry) => {
    if (e.accountKind === "HR_SALARY_DUE") return e.rootId;
    if (e.accountKind === "HR_ADVANCE")
      return e.effectiveKind === "OFFSET"
        ? e.secondaryId
        : e.effectiveKind === "ADVANCE"
          ? e.kind === "REVERSE"
            ? (e.sourceTargetId ?? e.targetId)
            : e.eventId
          : (e.sourceTargetId ?? e.targetId);
    if (e.accountKind === "HR_WORK")
      return e.effectiveKind === "WORK"
        ? e.kind === "REVERSE"
          ? (e.sourceTargetId ?? e.targetId)
          : e.eventId
        : (e.sourceTargetId ?? e.targetId);
    return ["REIMBURSE", "SPEND"].includes(e.effectiveKind)
      ? e.kind === "REVERSE"
        ? e.reversesId
        : e.eventId
      : (e.sourceTargetId ?? e.targetId);
  };
  const sourceBalances = new Map<string, Decimal>();
  for (const e of entries) {
    const key = e.employeeId + e.accountKind + source(e);
    sourceBalances.set(
      key,
      (sourceBalances.get(key) ?? zero()).plus(normal(e)),
    );
  }
  const rows = entries.flatMap((e) => {
    const kind = e.accountKind as PersonnelAccount,
      before = Object.fromEntries(
        personnelAccounts.map((k) => [k, amount(running[k])]),
      ) as Record<PersonnelAccount, string>;
    running[kind] = running[kind].plus(normal(e));
    let person = byPerson.get(e.employeeId);
    if (!person) {
      person = Object.fromEntries(
        personnelAccounts.map((k) => [k, zero()]),
      ) as Record<PersonnelAccount, Decimal>;
      byPerson.set(e.employeeId, person);
    }
    person[kind] = person[kind].plus(normal(e));
    if (e.bookedOn < q.from || !rowMatches(e, q)) return [];
    const sourceBalance =
      sourceBalances.get(e.employeeId + e.accountKind + source(e)) ?? zero();
    if (
      (q.status === "open" && !sourceBalance.gt(0)) ||
      (q.status === "closed" && !sourceBalance.eq(0))
    )
      return [];
    return [
      {
        ...e,
        balance: amount(person[kind]),
        before:pickBalances(before),
        name: names.get(e.employeeId) ?? "",
      },
    ];
  });
  // Running balances include all authorized entries before applying display filters and paging.
  return {
    opening:pickBalances(opening),
    closing:pickBalances(closing),
    totals,
    rows,
    page: q.page,
    pageOpening: rows[q.page * 25]?.before ?? pickBalances(closing),
    hasMore: rows.length > (q.page + 1) * 25,
  };
}
export function annualRows(snapshot: ReportSnapshot, q: PersonnelReportQuery) {
  const rows = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1,
      from = `${q.year}-${String(month).padStart(2, "0")}-01`,
      through = endOfMonth(q.year, month);
    const entries = snapshot.entries.filter(
      (e) => e.bookedOn >= from && e.bookedOn <= through && e.bookedOn>=q.from && e.bookedOn<=q.through && rowMatches(e, q),
    );
    const expense = (kind?: string, classification?: string) =>
      amount(
        sum(
          entries.filter(
            (e) =>
              ["HR_PAYROLL_EXPENSE", "HR_EXPENSE"].includes(e.accountKind) &&
              (!kind || e.effectiveKind === kind) &&
              (!classification || e.earningClass === classification),
          ),
          delta,
        ),
      );
    const cash = (kind?: string) =>
      amount(
        sum(
          entries.filter(
            (e) =>
              ["CASH", "BANK"].includes(e.accountKind) &&
              (!kind || e.effectiveKind === kind),
          ),
          (e) => delta(e).negated(),
        ),
      );
    return {
      month: String(month),
      base: expense("ACCRUE"),
      bonus: expense("BONUS"),
      overtime: expense("OVERTIME"),
      gratuity: expense("EXTRA", "GRATUITY"),
      other: amount(
        sum(
          entries.filter(
            (e) =>
              e.accountKind === "HR_PAYROLL_EXPENSE" &&
              e.effectiveKind === "EXTRA" &&
              !["GRATUITY","ADJUST_UP"].includes(e.earningClass??""),
          ),
          delta,
        ),
      ),
      adjustmentUp:expense("EXTRA","ADJUST_UP"),
      adjustment: expense("ADJUST_DOWN"),
      operating: amount(
        sum(
          entries.filter((e) => e.accountKind === "HR_EXPENSE"),
          delta,
        ),
      ),
      expense: expense(),
      payrollCash: cash("PAY"),
      advanceCash: cash("ADVANCE"),
      workCash: cash("WORK"),
      reimbursementCash: cash("REIMBURSE_PAY"),
      returns: amount(
        sum(
          entries.filter(
            (e) =>
              ["CASH", "BANK"].includes(e.accountKind) &&
              ["ADVANCE_RETURN", "WORK_RETURN"].includes(e.effectiveKind),
          ),
          delta,
        ),
      ),
      netCash: cash(),
      offset: amount(
        sum(
          entries.filter(
            (e) =>
              e.accountKind === "HR_SALARY_DUE" && e.effectiveKind === "OFFSET",
          ),
          delta,
        ),
      ),
      ...balances(snapshot.entries.filter((e) => e.bookedOn <= through && e.bookedOn<=q.through)),
    };
  });
  const flowKeys = [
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
  const total: Record<string, string> = {
    month: "Yıl toplamı",
    ...Object.fromEntries(
      flowKeys.map((key) => [
        key,
        amount(rows.reduce((n, row) => n.plus(row[key]), zero())),
      ]),
    ),
    ...Object.fromEntries(
      personnelAccounts.map((kind) => [kind, rows[11][kind]]),
    ),
  };
  return {
    rows,
    total,
    byEmployee: snapshot.employees.map((employee) => ({
      id: employee.id,
      name: employee.name,
      department: employee.departmentName ?? "Belirtilmedi",
      expense: amount(
        sum(
          snapshot.entries.filter(
            (e) =>
              e.employeeId === employee.id &&
              e.bookedOn >= `${q.year}-01-01` &&
              e.bookedOn <= `${q.year}-12-31` &&
              e.bookedOn>=q.from && e.bookedOn<=q.through &&
              ["HR_PAYROLL_EXPENSE", "HR_EXPENSE"].includes(e.accountKind) &&
              rowMatches(e, q),
          ),
          delta,
        ),
      ),
    })),
  };
}

export type ReportCellType = "text" | "money" | "date";
export type ReportColumn = {
  key: string;
  label: string;
  type: ReportCellType;
  width?: number;
};
export type ReportSheet = {
  name: string;
  columns: ReportColumn[];
  rows: Record<string, string | null>[];
};
export type PersonnelReportDocument = {
  currencyLabel?: string;
  includeNoticeInCsv?: boolean;
  repeatColumns?: string[];
  title: string;
  company: string;
  from: string;
  through: string;
  generatedAt: string;
  scope: string;
  notice: string;
  sheets: ReportSheet[];
};
export const personnelAccountLabels: Record<PersonnelAccount, string> = {
  HR_SALARY_DUE: "Maaş borcu",
  HR_ADVANCE: "Maaş avansı alacağı",
  HR_WORK: "Personeldeki iş parası",
  HR_REIMBURSE: "Masraf geri ödeme borcu",
};
export const periodStatusLabels: Record<string, string> = {
  UNPREPARED: "Hazırlanmadı",
  AWAITING_ACCRUAL: "Tahakkuk bekliyor",
  WAITING_PAYMENT: "Ödeme bekliyor",
  PARTIAL: "Kısmi ödendi",
  PAID: "Ödendi",
  OVERDUE: "Vadesi geçti",
  REVERSED: "Ters kayıt geçmişi",
};
