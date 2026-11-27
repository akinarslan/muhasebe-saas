import type {
  LedgerEntry,
  ReportSnapshot,
  PersonnelReportDocument,
} from "@/lib/employee-finance-report";
export const personId = "00000000-0000-4000-8000-000000000777";
export const reportSnapshot = (): ReportSnapshot => ({
  company: "Sentetik Çığ Şirketi",
  scopeLabel: "Yetkili sentetik kapsam",
  complete: true,
  limited: false,
  employees: [
    {
      id: personId,
      number: 1,
      name: "Çağrı Işık",
      createdById: "fixture-owner",
      departmentId: null,
      departmentName: "Üretim",
      active: true,
      startedOn: "2026-11-01",
      endedOn: null,
      salary: {
        amount: "40000",
        currency: "TRY",
        validFrom: "2026-11-01",
        validTo: null,
        paymentDay: 30,
      },
    },
  ],
  entries: [],
});
export function entry(
  snapshot: ReportSnapshot,
  eventId: string,
  kind: string,
  bookedOn: string,
  postings: [string, string, string][],
  extra: Partial<LedgerEntry> = {},
) {
  const rows = postings.map(
    ([accountKind, debit, credit], index): LedgerEntry => ({
      id: eventId + "-" + index,
      eventId,
      rootId: eventId,
      employeeId: personId,
      targetId: null,
      secondaryId: null,
      sourceTargetId: null,
      kind,
      effectiveKind: kind,
      earningClass: null,
      bookedOn,
      recordedAt: bookedOn + "T12:00:00Z",
      year: 2026,
      month: 11,
      dueOn: "2026-11-30",
      actorId: "fixture-owner",
      reason: "Onaylı sentetik işlem",
      documentRef: "SENTETIK",
      fundId: null,
      fundLabel: null,
      categoryId: null,
      categoryName: null,
      saleId: null,
      accountKind,
      debit,
      credit,
      reversesId: null,
      ...extra,
    }),
  );
  snapshot.entries.push(...rows);
  return rows;
}
export const accrual = (
  s: ReportSnapshot,
  id = "salary",
  date = "2026-11-25",
) =>
  entry(s, id, "ACCRUE", date, [
    ["HR_PAYROLL_EXPENSE", "40000", "0"],
    ["HR_SALARY_DUE", "0", "40000"],
  ]);
export const pdfDocument = (rows = 2): PersonnelReportDocument => ({
  title: "Personel hesap ekstresi",
  company: "Çığ Şirketi",
  from: "2026-11-01",
  through: "2026-11-30",
  generatedAt: "2026-11-27T12:00:00Z",
  scope: "Sentetik yetkili kapsam",
  notice:
    "TRY. İşlem tarihleri Europe/Istanbul gün sınırları; yasal bordro değildir.",
  sheets: [
    {
      name: "Özet",
      columns: [
        { key: "name", label: "Personel", type: "text" },
        { key: "date", label: "Tarih", type: "date" },
        { key: "amount", label: "Tutar", type: "money" },
      ],
      rows: Array.from({ length: rows }, (_, i) => ({
        name: "Çağrı Işık — İğüşöç " + i,
        date: "2026-11-30",
        amount: "40000.00",
      })),
    },
    {
      name: "Detay",
      columns: [
        { key: "text", label: "Açıklama", type: "text" },
        { key: "amount", label: "Kalan", type: "money" },
      ],
      rows: [
        { text: '=HYPERLINK("https://example.invalid")', amount: "-50.25" },
        { text: "+Komut", amount: "750.00" },
      ],
    },
  ],
});
