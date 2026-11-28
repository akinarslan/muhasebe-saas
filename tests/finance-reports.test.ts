// @vitest-environment node
import { expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildFinanceReport,
  financeReportQuery,
  type FinanceSnapshot,
  type FinanceEntry,
} from "../src/lib/finance-reports";
import {
  renderPersonnelCsv,
  renderPersonnelXlsx,
} from "../src/server/documents/personnel-xlsx";
import { renderPersonnelPdf } from "../src/server/documents/personnel-pdf";
const id = "00000000-0000-4000-8000-000000000001";
const account = {
  id,
  partyId: id,
  kind: "CUSTOMER",
  currency: "TRY",
  name: "İstanbul Çağrı",
  number: "C-1",
  segment: "Reklamcı",
  city: "İstanbul",
  district: "Kadıköy",
};
const entry = (over: Partial<FinanceEntry> = {}): FinanceEntry => ({
  id: "source",
  accountId: id,
  bookedOn: "2026-11-01",
  recordedAt: "2026-11-01T00:00:00Z",
  dueOn: "2026-11-15",
  debit: "100000",
  credit: "0",
  kind: "SALE",
  effectiveKind: "SALE",
  saleId: "sale",
  reference: "SAT-1",
  reason: "Sentetik",
  actor: "actor",
  fundId: null,
  fund: null,
  method: null,
  reversesId: null,
  reversalId: null,
  sourceJournalId: null,
  amount: null,
  allocations: [],
  ...over,
});
const q = (over: object = {}) =>
  financeReportQuery.parse({
    from: "2026-11-01",
    through: "2026-12-31",
    ...over,
  });
const fixture = (): FinanceSnapshot => ({
  company: "Sentetik şirket",
  accounts: [account],
  entries: [
    entry(),
    entry({
      id: "c1",
      bookedOn: "2026-11-10",
      debit: "0",
      credit: "30000",
      kind: "COLLECT",
      effectiveKind: "COLLECT",
      saleId: null,
      sourceJournalId: "source",
      amount: "30000",
    }),
    entry({
      id: "c2",
      bookedOn: "2026-12-05",
      debit: "0",
      credit: "20000",
      kind: "COLLECT",
      effectiveKind: "COLLECT",
      saleId: null,
      sourceJournalId: "source",
      amount: "20000",
    }),
  ],
  settlements: [
    {
      sourceJournalId: "source",
      amount: "30000",
      bookedOn: "2026-11-10",
      reversed: false,
    },
    {
      sourceJournalId: "source",
      amount: "20000",
      bookedOn: "2026-12-05",
      reversed: false,
    },
  ],
});
it("derives partial settlement without counting receipts as sales", () => {
  const b = buildFinanceReport(fixture(), q());
  expect(b.rows).toHaveLength(1);
  expect(b.rows[0]).toMatchObject({
    gross: "100000.00",
    settled: "50000.00",
    outstanding: "50000.00",
    status: "OVERDUE",
    segment: "Reklamcı",
  });
});
it("keeps historical openings and balance perspective", () => {
  const b = buildFinanceReport(
    fixture(),
    q({ report: "statement", account: id, from: "2026-12-01" }),
  );
  expect(b).toMatchObject({
    opening: "70000.00",
    closing: "50000.00",
    credit: "20000.00",
  });
  expect(b.rows[0].balance).toBe("50000.00");
});
it("filters server report rows but keeps distinct whole-scope totals", () => {
  const b = buildFinanceReport(fixture(), q({ city: "Ankara" }));
  expect(b.total).toBe(0);
  expect(b.generalTotals[0].outstanding).toBe("50000.00");
  expect(b.filteredTotals).toEqual([]);
});
it("uses all 205 supplier postings for page carry and closing", () => {
  const s = fixture();
  s.accounts = [{ ...account, kind: "SUPPLIER" }];
  s.settlements = [];
  s.entries = Array.from({ length: 205 }, (_, i) =>
    entry({
      id: String(i).padStart(4, "0"),
      kind: "DEBT",
      effectiveKind: "DEBT",
      saleId: null,
      debit: "0",
      credit: "1.01",
    }),
  );
  const b = buildFinanceReport(
    s,
    q({ party: "SUPPLIER", report: "statement", account: id, page: 4 }),
  );
  expect(b.rows).toHaveLength(5);
  expect(b.carried).toBe("202.00");
  expect(b.closing).toBe("207.05");
  expect(b.document.sheets[1].rows).toHaveLength(205);
  expect(b.rows.at(-1)?.balance).toBe(b.closing);
});
it("never combines currencies", () => {
  const s = fixture();
  s.accounts.push({ ...account, id: "eur", currency: "EUR" });
  s.entries.push(entry({ id: "eur-sale", accountId: "eur", debit: "7.01" }));
  const b = buildFinanceReport(s, q());
  expect(
    Object.fromEntries(
      b.filteredTotals.map((t) => [t.currency, t.outstanding]),
    ),
  ).toEqual({ TRY: "50000.00", EUR: "7.01" });
});
it("nets reversed history while retaining its references", () => {
  const s = fixture();
  s.entries[1].reversalId = "reverse";
  s.entries.push(
    entry({
      id: "reverse",
      kind: "REVERSE",
      effectiveKind: "COLLECT",
      saleId: null,
      amount: "30000",
      reversesId: "c1",
      debit: "30000",
      credit: "0",
    }),
  );
  const b = buildFinanceReport(s, q({ report: "history" }));
  expect(b.filteredTotals[0].amount).toBe("20000.00");
  expect(b.rows.find((r) => r.id === "reverse")?.amount).toBe("-30000.00");
});
it("exports the whole selected report as real CSV/XLSX/PDF", async () => {
  const s = fixture();
  s.accounts[0].name = '=HYPERLINK("https://invalid.example")';
  const b = buildFinanceReport(s, q({ report: "statement", account: id }));
  const csv = renderPersonnelCsv(b.document);
  expect(csv).toContain("70000.00");
  expect(csv).toContain("50000.00");
  expect(csv).not.toContain("\n=HYPERLINK");
  expect(renderPersonnelXlsx(b.document).subarray(0, 2).toString()).toBe("PK");
  const pdf = await PDFDocument.load(await renderPersonnelPdf(b.document));
  expect(pdf.getPageCount()).toBeGreaterThan(1);
  expect(
    Math.round(Math.min(pdf.getPage(0).getWidth(), pdf.getPage(0).getHeight())),
  ).toBe(595);
});
it("validates dates, cursor page and unsupported methods", () => {
  for (const change of [
    { from: "2027-01-01" },
    { page: -1 },
    { method: "CHEQUE" },
    { minimum: "1e3" },
    { through: "2026-02-30" },
  ])
    expect(
      financeReportQuery.safeParse({
        from: "2026-11-01",
        through: "2026-12-31",
        ...change,
      }).success,
    ).toBe(false);
});
it("keeps full ledger balances when only collection rows are displayed", () => {
  const b = buildFinanceReport(
    fixture(),
    q({ report: "statement", account: id, kind: "COLLECT" }),
  );
  expect(b.rows).toHaveLength(2);
  expect(b.opening).toBe("0.00");
  expect(b.carried).toBe("100000.00");
  expect(b.debit).toBe("100000.00");
  expect(b.closing).toBe("50000.00");
});
it("keeps reversed source amounts separate from active receivable totals", () => {
  const s = fixture();
  s.entries = [entry({ reversalId: "reverse" })];
  s.settlements = [];
  const b = buildFinanceReport(s, q());
  expect(b.rows[0].status).toBe("REVERSED");
  expect(b.filteredTotals[0]).toMatchObject({
    gross: "0.00",
    outstanding: "0.00",
    canceled: "100000.00",
  });
});
