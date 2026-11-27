import { describe, it, expect } from "vitest";
import {
  periodRows,
  statement,
  annualRows,
  personnelReportQuery,
} from "@/lib/employee-finance-report";
import {
  reportSnapshot,
  entry,
  accrual,
  personId,
} from "./helpers/personnel-report";
const query = (extra: object = {}) =>
  personnelReportQuery.parse({
    year: 2026,
    month: 11,
    from: "2026-11-01",
    through: "2026-11-30",
    ...extra,
  });
describe("canonical personnel report semantics", () => {
  it('does not present excluded account classes as zero balances',()=>{
    const s=reportSnapshot();accrual(s);entry(s,'advance','ADVANCE','2026-11-24',[['HR_ADVANCE','10000','0']]);
    const result=statement(s,query({account:'HR_SALARY_DUE'}));
    expect(Object.keys(result.closing)).toEqual(['HR_SALARY_DUE']);
    expect(result.totals).toHaveLength(1);
    expect(result.closing.HR_SALARY_DUE).toBe('40000.00');
    expect(result.rows.every(row=>!('HR_ADVANCE' in row.before))).toBe(true);
  });
  it('filters annual flows by the requested dates while retaining full historical stock balances',()=>{
    const s=reportSnapshot();accrual(s);
    entry(s,'future-pay','PAY','2026-12-05', [['HR_SALARY_DUE','25000','0'],['CASH','0','25000']],{targetId:'salary',rootId:'salary'});
    const result=annualRows(s,query({report:'annual',from:'2026-11-26'}));
    expect(result.total.expense).toBe('0.00');
    expect(result.byEmployee[0].expense).toBe('0.00');
    expect(result.rows[10].HR_SALARY_DUE).toBe('40000.00');
    expect(result.rows[11].HR_SALARY_DUE).toBe('40000.00');
    expect(result.total.payrollCash).toBe('0.00');
  });
  it("separates 45k accrued, 10k offset and 20k real payment, leaving 15k", () => {
    const s = reportSnapshot();
    accrual(s);
    entry(
      s,
      "bonus",
      "BONUS",
      "2026-11-25",
      [
        ["HR_PAYROLL_EXPENSE", "3000", "0"],
        ["HR_SALARY_DUE", "0", "3000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    entry(
      s,
      "overtime",
      "OVERTIME",
      "2026-11-25",
      [
        ["HR_PAYROLL_EXPENSE", "2000", "0"],
        ["HR_SALARY_DUE", "0", "2000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    entry(s, "advance", "ADVANCE", "2026-11-25", [
      ["HR_ADVANCE", "10000", "0"],
      ["CASH", "0", "10000"],
    ]);
    entry(
      s,
      "offset",
      "OFFSET",
      "2026-11-26",
      [
        ["HR_SALARY_DUE", "10000", "0"],
        ["HR_ADVANCE", "0", "10000"],
      ],
      { rootId: "salary", targetId: "salary", secondaryId: "advance" },
    );
    entry(
      s,
      "pay",
      "PAY",
      "2026-11-30",
      [
        ["HR_SALARY_DUE", "20000", "0"],
        ["BANK", "0", "20000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    const row = periodRows(s, query())[0];
    expect(row).toMatchObject({
      base: "40000.00",
      bonus: "3000.00",
      overtime: "2000.00",
      netAccrual: "45000.00",
      paid: "20000.00",
      offset: "10000.00",
      remaining: "15000.00",
      status: "PARTIAL",
    });
    expect(annualRows(s, query()).total.expense).toBe("45000.00");
  });
  it("keeps November historical closing 25k after December pays the remaining 25k", () => {
    const s = reportSnapshot();
    accrual(s);
    entry(
      s,
      "pay-nov",
      "PAY",
      "2026-11-30",
      [
        ["HR_SALARY_DUE", "15000", "0"],
        ["CASH", "0", "15000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    entry(
      s,
      "pay-dec",
      "PAY",
      "2026-12-05",
      [
        ["HR_SALARY_DUE", "25000", "0"],
        ["BANK", "0", "25000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    expect(periodRows(s, query())[0].remaining).toBe("25000.00");
    expect(periodRows(s, query({ through: "2026-12-05" }))[0].remaining).toBe(
      "0.00",
    );
    const annual = annualRows(s, query({ through: "2026-12-31" }));
    expect(annual.rows[10]).toMatchObject({
      HR_SALARY_DUE: "25000.00",
      expense: "40000.00",
      payrollCash: "15000.00",
    });
    expect(annual.rows[11]).toMatchObject({
      HR_SALARY_DUE: "0.00",
      expense: "0.00",
      payrollCash: "25000.00",
    });
    expect(annual.total.HR_SALARY_DUE).toBe("0.00");
    expect(annual.total.expense).toBe("40000.00");
  });
  it("does not treat a payment reversal as an accrual reversal", () => {
    const s = reportSnapshot();
    accrual(s);
    entry(
      s,
      "pay",
      "PAY",
      "2026-11-26",
      [
        ["HR_SALARY_DUE", "15000", "0"],
        ["CASH", "0", "15000"],
      ],
      { rootId: "salary", targetId: "salary" },
    );
    entry(
      s,
      "reverse-pay",
      "REVERSE",
      "2026-11-27",
      [
        ["HR_SALARY_DUE", "0", "15000"],
        ["CASH", "15000", "0"],
      ],
      {
        rootId: "salary",
        targetId: "pay",
        sourceTargetId: "salary",
        effectiveKind: "PAY",
        reversesId: "pay",
      },
    );
    expect(periodRows(s, query())[0]).toMatchObject({
      grossPaid: "15000.00",
      reversedPaid: "15000.00",
      paid: "0.00",
      remaining: "40000.00",
      status: "WAITING_PAYMENT",
      accrualId: "salary",
    });
    expect(periodRows(s, query({ through: "2026-11-26" }))[0].remaining).toBe(
      "25000.00",
    );
  });
  it("keeps work fund, advance and reimbursement independent with no duplicate expense", () => {
    const s = reportSnapshot();
    entry(s, "work", "WORK", "2026-11-25", [
      ["HR_WORK", "2000", "0"],
      ["CASH", "0", "2000"],
    ]);
    entry(
      s,
      "spend",
      "SPEND",
      "2026-11-26",
      [
        ["HR_EXPENSE", "1650", "0"],
        ["HR_WORK", "0", "1650"],
      ],
      { rootId: "work", targetId: "work" },
    );
    entry(
      s,
      "return",
      "WORK_RETURN",
      "2026-11-27",
      [
        ["CASH", "350", "0"],
        ["HR_WORK", "0", "350"],
      ],
      { rootId: "work", targetId: "work" },
    );
    entry(s, "advance", "ADVANCE", "2026-11-25", [
      ["HR_ADVANCE", "10000", "0"],
      ["BANK", "0", "10000"],
    ]);
    entry(
      s,
      "offset",
      "OFFSET",
      "2026-11-26",
      [
        ["HR_SALARY_DUE", "6000", "0"],
        ["HR_ADVANCE", "0", "6000"],
      ],
      { rootId: "salary", secondaryId: "advance" },
    );
    entry(s, "claim", "REIMBURSE", "2026-11-25", [
      ["HR_EXPENSE", "750", "0"],
      ["HR_REIMBURSE", "0", "750"],
    ]);
    entry(
      s,
      "claim-pay",
      "REIMBURSE_PAY",
      "2026-11-27",
      [
        ["HR_REIMBURSE", "300", "0"],
        ["CASH", "0", "300"],
      ],
      { rootId: "claim", targetId: "claim" },
    );
    expect(statement(s, query()).closing).toMatchObject({
      HR_WORK: "0.00",
      HR_ADVANCE: "4000.00",
      HR_REIMBURSE: "450.00",
    });
    const annual = annualRows(s, query());
    expect(annual.total.expense).toBe("2400.00");
    expect(annual.total.netCash).toBe("11950.00");
  });
  it("computes page-two running balances before applying display filters", () => {
    const s = reportSnapshot();
    entry(s, "000-base", "ACCRUE", "2026-11-25", [
      ["HR_SALARY_DUE", "0", "1000"],
    ]);
    for (let i = 1; i <= 60; i++)
      entry(
        s,
        String(i).padStart(3, "0"),
        "PAY",
        "2026-11-26",
        [["HR_SALARY_DUE", "10", "0"]],
        { rootId: "000-base", targetId: "000-base" },
      );
    const result = statement(
      s,
      query({ account: "HR_SALARY_DUE", page: 1, kind: "PAY" }),
    );
    expect(result.pageOpening.HR_SALARY_DUE).toBe("750.00");
    expect(result.rows[25].balance).toBe("740.00");
    expect(result.closing.HR_SALARY_DUE).toBe("400.00");
    expect(result.totals[0]).toMatchObject({
      debit: "600.00",
      credit: "1000.00",
    });
  });
  it("does not merge different personnel running balances", () => {
    const s = reportSnapshot();
    entry(s, "a", "ACCRUE", "2026-11-25", [["HR_SALARY_DUE", "0", "1000"]]);
    s.employees.push({ ...s.employees[0], id: "second", name: "İkinci Kişi" });
    entry(s, "b", "ACCRUE", "2026-11-26", [["HR_SALARY_DUE", "0", "500"]], {
      employeeId: "second",
    });
    const result = statement(s, query());
    expect(result.rows.find((e) => e.employeeId === personId)?.balance).toBe(
      "1000.00",
    );
    expect(result.rows.find((e) => e.employeeId === "second")?.balance).toBe(
      "500.00",
    );
    expect(result.closing.HR_SALARY_DUE).toBe("1500.00");
  });
  it("keeps explicit extra earning classifications and does not guess legacy EXTRA", () => {
    const s = reportSnapshot();
    accrual(s);
    for (const [id, earningClass] of [
      ["grat", "GRATUITY"],
      ["up", "ADJUST_UP"],
      ["legacy", null],
    ] as const)
      entry(s, id, "EXTRA", "2026-11-25", [["HR_SALARY_DUE", "0", "1000"]], {
        rootId: "salary",
        targetId: "salary",
        earningClass,
      });
    expect(periodRows(s, query())[0]).toMatchObject({
      gratuity: "1000.00",
      adjustmentUp: "1000.00",
      other: "1000.00",
      netAccrual: "43000.00",
    });
  });
  it("uses report as-of date for overdue and shows missing tariff without fake zero accrual", () => {
    const s = reportSnapshot();
    accrual(s);
    expect(periodRows(s, query())[0].isOverdue).toBe(false);
    expect(periodRows(s, query({ through: "2026-12-01" }))[0].status).toBe(
      "OVERDUE",
    );
    const empty = reportSnapshot();
    empty.employees[0].salary = null;
    expect(periodRows(empty, query())[0]).toMatchObject({
      status: "UNPREPARED",
      tariff: null,
      accrualId: null,
    });
  });
});
