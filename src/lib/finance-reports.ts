import Decimal from "decimal.js";
import { z } from "zod";
import type {
  PersonnelReportDocument,
  ReportColumn,
} from "./employee-finance-report";

export const financeReportQuery = z
  .object({
    report: z
      .enum(["obligations", "history", "statement", "card"])
      .default("obligations"),
    party: z.enum(["CUSTOMER", "SUPPLIER"]).default("CUSTOMER"),
    account: z.uuid().optional(),
    partyId: z.uuid().optional(),
    from: z.iso.date(),
    through: z.iso.date(),
    search: z.string().trim().max(200).default(""),
    segment: z.string().max(100).default(""),
    city: z.string().max(100).default(""),
    district: z.string().max(100).default(""),
    dueFrom: z.iso.date().optional(),
    dueThrough: z.iso.date().optional(),
    status: z
      .enum(["ALL", "OPEN", "CLOSED", "OVERDUE", "REVERSED"])
      .default("ALL"),
    currency: z.enum(["TRY", "USD", "EUR"]).optional(),
    source: z.enum(["SALE", "DEBT", "EXPENSE"]).optional(),
    method: z.enum(["CASH", "BANK", "CARD"]).optional(),
    fund: z.uuid().optional(),
    kind: z
      .enum(["SALE", "DEBT", "EXPENSE", "COLLECT", "PAY", "REVERSE", "OPENING"])
      .optional(),
    minimum: z
      .string()
      .regex(/^\d{1,14}(\.\d{1,2})?$/)
      .optional(),
    maximum: z
      .string()
      .regex(/^\d{1,14}(\.\d{1,2})?$/)
      .optional(),
    page: z.coerce.number().int().min(0).max(10000).default(0),
  })
  .refine(
    (q) =>
      q.from <= q.through &&
      (!q.dueFrom || !q.dueThrough || q.dueFrom <= q.dueThrough),
    "INVALID_DATE_RANGE",
  )
  .refine(
    (q) => !q.minimum || !q.maximum || new Decimal(q.minimum).lte(q.maximum),
    "INVALID_AMOUNT_RANGE",
  );
export type FinanceReportQuery = z.infer<typeof financeReportQuery>;
export type FinanceParty = {
  id: string;
  partyId: string;
  kind: string;
  currency: string;
  name: string;
  number: string;
  segment: string;
  city: string;
  district: string;
};
export type FinanceEntry = {
  id: string;
  accountId: string;
  bookedOn: string;
  recordedAt: string;
  dueOn: string | null;
  debit: string;
  credit: string;
  kind: string;
  effectiveKind: string;
  saleId: string | null;
  reference: string;
  reason: string;
  actor: string;
  fundId: string | null;
  fund: string | null;
  method: string | null;
  reversesId: string | null;
  reversalId: string | null;
  sourceJournalId: string | null;
  amount: string | null;
  sourceKind?: string | null;
  sourceReference?: string | null;
  allocations: {
    sourceJournalId: string;
    amount: string;
    bookedOn: string;
    reversed: boolean;
  }[];
};
export type FinanceSnapshot = {
  company: string;
  accounts: FinanceParty[];
  entries: FinanceEntry[];
  settlements: {
    sourceJournalId: string;
    amount: string;
    bookedOn: string;
    reversed: boolean;
  }[];
};
export type FinanceRow = Record<string, string | null>;
const D = (v: string | null) => new Decimal(v ?? 0);
const sum = (rows: FinanceRow[], key: string) =>
  rows.reduce((n, r) => n.plus(r[key] ?? 0), new Decimal(0)).toFixed(2);
const column = (
  key: string,
  label: string,
  type: ReportColumn["type"] = "text",
): ReportColumn => ({ key, label, type, width: type === "money" ? 20 : 26 });
const common = [
  column("party", "Cari"),
  column("reference", "Belge / kaynak"),
  column("bookedOn", "İşlem tarihi", "date"),
];
export function buildFinanceReport(
  snapshot: FinanceSnapshot,
  q: FinanceReportQuery,
) {
  const accounts = snapshot.accounts.filter(
    (a) =>
      a.kind === q.party &&
      (!q.account || a.id === q.account) &&
      (!q.partyId || a.partyId === q.partyId),
  );
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const entries = snapshot.entries
    .filter((e) => byId.has(e.accountId))
    .sort(
      (a, b) =>
        a.bookedOn.localeCompare(b.bookedOn) ||
        a.recordedAt.localeCompare(b.recordedAt) ||
        a.id.localeCompare(b.id),
    );
  const obligationRows: FinanceRow[] = entries
    .filter(
      (e) =>
        !e.reversesId && (e.saleId || ["DEBT", "EXPENSE"].includes(e.kind)),
    )
    .map((e) => {
      const a = byId.get(e.accountId)!;
      const allocations = snapshot.settlements.filter(
        (x) => x.sourceJournalId === e.id && x.bookedOn <= q.through,
      );
      const gross = D(e.debit).minus(e.credit).abs(),
        settled = allocations.reduce(
          (s, x) => s.plus(x.amount),
          new Decimal(0),
        );
      const outstanding = e.reversalId ? new Decimal(0) : gross.minus(settled);
      const last =
        allocations
          .filter((x) => !x.reversed && D(x.amount).gt(0))
          .map((x) => x.bookedOn)
          .sort()
          .at(-1) ?? null;
      const status = e.reversalId
        ? "REVERSED"
        : outstanding.isZero()
          ? "CLOSED"
          : e.dueOn && e.dueOn < q.through
            ? "OVERDUE"
            : "OPEN";
      return {
        id: e.id,
        accountId: a.id,
        partyId: a.partyId,
        party: a.name,
        number: a.number,
        segment: a.segment,
        city: a.city,
        district: a.district,
        reference: e.reference,
        saleId: e.saleId,
        kind: e.kind,
        source: e.saleId ? "SALE" : e.kind,
        bookedOn: e.bookedOn,
        dueOn: e.dueOn,
        currency: a.currency,
        gross: gross.toFixed(2),
        settled: settled.toFixed(2),
        outstanding: outstanding.toFixed(2),
        lastSettlement: last,
        status,
        description: e.reason,
        paymentState: e.reversalId
          ? "Ters kayıt"
          : outstanding.isZero()
            ? "Tamamen kapandı"
            : settled.gt(0)
              ? "Kısmi ödeme"
              : "Ödeme bekliyor",
        dueState: !e.dueOn
          ? "Vade tanımlanmamış"
          : e.dueOn < q.through && outstanding.gt(0)
            ? "Vadesi geçti"
            : "Vadesinde",
      };
    });
  const direction = q.party === "CUSTOMER" ? "COLLECT" : "PAY";
  const history: FinanceRow[] = entries
    .filter((e) => e.effectiveKind === direction)
    .map((e) => {
      const a = byId.get(e.accountId)!;
      return {
        id: e.id,
        accountId: a.id,
        partyId: a.partyId,
        party: a.name,
        number: a.number,
        segment: a.segment,
        city: a.city,
        district: a.district,
        bookedOn: e.bookedOn,
        recordedAt: e.recordedAt,
        reference: e.reference,
        kind: e.kind,
        source: e.sourceKind ?? null,
        sourceReference: e.sourceReference ?? e.sourceJournalId,
        amount: D(e.amount)
          .times(e.reversesId ? -1 : 1)
          .toFixed(2),
        currency: a.currency,
        method: e.method,
        fund: e.fund,
        fundId: e.fundId,
        actor: e.actor,
        description: e.reason,
        status: e.reversesId || e.reversalId ? "REVERSED" : "CLOSED",
        reversesId: e.reversesId,
        reversalId: e.reversalId,
        allocation: e.allocations
          .map((x) => `${x.sourceJournalId}: ${D(x.amount).toFixed(2)}`)
          .join("; "),
      };
    });
  let rows: FinanceRow[],
    columns: ReportColumn[],
    opening = "0.00",
    closing = "0.00",
    debit = "0.00",
    credit = "0.00";
  if (q.report === "statement") {
    if (accounts.length !== 1) throw Error("ACCOUNT_REQUIRED");
    const sign = q.party === "SUPPLIER" ? -1 : 1;
    opening = entries
      .filter((e) => e.bookedOn < q.from)
      .reduce(
        (n, e) => n.plus(D(e.debit).minus(e.credit).times(sign)),
        new Decimal(0),
      )
      .toFixed(2);
    let running = D(opening);
    rows = entries
      .filter((e) => e.bookedOn >= q.from && e.bookedOn <= q.through)
      .map((e) => {
        running = running.plus(D(e.debit).minus(e.credit).times(sign));
        return {
          id: e.id,
          party: accounts[0].name,
          reference: e.reference,
          bookedOn: e.bookedOn,
          recordedAt: e.recordedAt,
          kind: e.kind,
          amount: D(e.debit).plus(e.credit).toFixed(2),
          debit: D(e.debit).toFixed(2),
          credit: D(e.credit).toFixed(2),
          balance: running.toFixed(2),
          currency: accounts[0].currency,
          dueOn: e.dueOn,
          fund: e.fund,
          fundId: e.fundId,
          actor: e.actor,
          reversesId: e.reversesId,
          reversalId: e.reversalId,
          description: e.reason,
        };
      });
    closing = running.toFixed(2);
    debit = sum(rows, "debit");
    credit = sum(rows, "credit");
    columns = [
      ...common,
      column("kind", "İşlem"),
      column("description", "Açıklama"),
      column("debit", "Borç", "money"),
      column("credit", "Alacak", "money"),
      column("balance", "Bakiye", "money"),
      column("currency", "Döviz"),
      column("dueOn", "Vade", "date"),
      column("fund", "Fon"),
      column("actor", "Aktör"),
      column("reversesId", "Ters kayıt"),
    ];
  } else if (q.report === "history") {
    rows = history.filter(
      (e) => e.bookedOn! >= q.from && e.bookedOn! <= q.through,
    );
    columns = [
      ...common,
      column("kind", "İşlem türü"),
      column("sourceReference", "Kaynak satış / borç"),
      column("recordedAt", "Kayıt zamanı"),
      column("amount", "Tutar", "money"),
      column("currency", "Döviz"),
      column("method", "Yöntem"),
      column("fund", "Fon"),
      column("actor", "Aktör"),
      column("allocation", "Dağıtılan kaynaklar"),
      column("description", "Açıklama"),
      column("status", "Durum"),
      column("reversesId", "Ters kayıt"),
    ];
  } else {
    rows = obligationRows.filter(
      (e) =>
        (q.report === "card" || e.bookedOn! >= q.from) &&
        e.bookedOn! <= q.through,
    );
    columns = [
      column("number", "Cari no / kimlik"),
      ...common,
      column("description", "Açıklama"),
      column("segment", "Segment"),
      column("city", "İl"),
      column("district", "İlçe"),
      column("dueOn", "Vade", "date"),
      column("gross", "İlk tutar", "money"),
      column("settled", "Kapanan", "money"),
      column("outstanding", "Kalan", "money"),
      column("currency", "Döviz"),
      column("lastSettlement", "Son ödeme", "date"),
      column("paymentState", "Ödeme durumu"),
      column("dueState", "Vade durumu"),
      column("source", "Kaynak"),
    ];
  }
  const general = rows;
  const selected = rows.filter((r) => {
    const a = r.accountId ? byId.get(r.accountId) : accounts[0];
    const searchable =
      `${r.party ?? ""} ${r.number ?? ""} ${r.reference ?? ""}`.toLocaleLowerCase(
        "tr-TR",
      );
    const amount = D(r.outstanding ?? r.amount ?? r.balance);
    return (
      (!q.search || searchable.includes(q.search.toLocaleLowerCase("tr-TR"))) &&
      (!q.kind || r.kind === q.kind) &&
      (!q.segment || a?.segment === q.segment) &&
      (!q.city || a?.city === q.city) &&
      (!q.district || a?.district === q.district) &&
      (!q.currency || r.currency === q.currency) &&
      (!q.source || r.source === q.source) &&
      (!q.dueFrom || (!!r.dueOn && r.dueOn >= q.dueFrom)) &&
      (!q.dueThrough || (!!r.dueOn && r.dueOn <= q.dueThrough)) &&
      (!q.method || r.method === q.method) &&
      (!q.fund || r.fundId === q.fund) &&
      (!q.minimum || amount.gte(q.minimum)) &&
      (!q.maximum || amount.lte(q.maximum)) &&
      (q.status === "ALL" ||
        (q.status === "OPEN" && ["OPEN", "OVERDUE"].includes(r.status ?? "")) ||
        r.status === q.status)
    );
  });
  const totals = (data: FinanceRow[]) =>
    [...new Set(data.map((r) => r.currency!))].map((currency) => {
      const s = data.filter((r) => r.currency === currency);
      const active = s.filter((r) => r.status !== "REVERSED");
      return {
        currency,
        gross: sum(active, "gross"),
        settled: sum(active, "settled"),
        outstanding: sum(active, "outstanding"),
        canceled: sum(
          s.filter((r) => r.status === "REVERSED"),
          "gross",
        ),
        amount: sum(s, "amount"),
        overdue: sum(
          s.filter((r) => r.status === "OVERDUE"),
          "outstanding",
        ),
      };
    });
  const title =
    q.report === "statement"
      ? "Cari hesap ekstresi"
      : q.report === "history"
        ? q.party === "CUSTOMER"
          ? "Tahsilat geçmişi"
          : "Ödeme geçmişi"
        : q.report === "card"
          ? "Cari hesap kartı"
          : q.party === "CUSTOMER"
            ? "Müşteri alacakları"
            : "Tedarikçi borçları";
  const notice = `Şirket defteri perspektifi: müşteri bakiyesi borç-alacak; tedarikçi bakiyesi alacak-borç. Ekstre bakiyesi tam hesap hareketlerindendir; satır filtreleri bakiyeyi değiştirmez. Genel toplam tarih/kapsam, filtrelenmiş toplam ek filtreler içindir. Seçili faaliyet ayrı defter kapsamıdır; faaliyet seçilmezse yalnız faaliyetsiz şirket kayıtları gösterilir, bütün faaliyetlerin birleşik toplamı değildir. Cari kart toplamları hesaplama tarihine kadardır; başlangıç tarihi kart toplamını daraltmaz. Her rapor kendi tutarlı veri kesitidir; ayrı sayfa istekleri aynı snapshot'a sabitlenmez. Para birimleri ayrıdır; ekonomik işlemler TRY ile sınırlıdır.`;
  const summaryRows =
    q.report === "statement"
      ? [{ currency: accounts[0].currency, opening, debit, credit, closing }]
      : totals(selected);
  const summaryColumns =
    q.report === "statement"
      ? [
          column("currency", "Döviz"),
          column("opening", "Açılış", "money"),
          column("debit", "Dönem borç", "money"),
          column("credit", "Dönem alacak", "money"),
          column("closing", "Kapanış", "money"),
        ]
      : [
          column("currency", "Döviz"),
          column("gross", "Geçerli ilk tutar", "money"),
          column("settled", "Kapanan", "money"),
          column("outstanding", "Açık", "money"),
          column("amount", "İşlem tutarı", "money"),
          column("overdue", "Gecikmiş", "money"),
          column("canceled", "Ters kaynak", "money"),
        ];
  const filterLabel = [
    q.search,
    q.segment,
    q.city,
    q.district,
    q.kind,
    q.method,
    q.source,
    q.status !== "ALL" ? q.status : "",
    q.currency,
    q.minimum ? `En az ${q.minimum}` : "",
    q.maximum ? `En çok ${q.maximum}` : "",
    q.dueFrom ? `Vade ${q.dueFrom}` : "",
    q.dueThrough ? `Vade bitiş ${q.dueThrough}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const document: PersonnelReportDocument = {
    repeatColumns: ["reference", "party", "kind"],
    includeNoticeInCsv: true,
    currencyLabel: [...new Set(accounts.map((a) => a.currency))].join(" / "),
    title,
    company: snapshot.company,
    from: q.from,
    through: q.through,
    generatedAt: new Date().toISOString(),
    scope:
      (accounts.length === 1 ? accounts[0].name : "Yetkili ticari hesaplar") +
      (filterLabel ? " · " + filterLabel : ""),
    notice,
    sheets: [
      { name: "Özet", columns: summaryColumns, rows: summaryRows },
      { name: "Detay", columns, rows: selected },
    ],
  };
  const pageRows = selected.slice(q.page * 50, (q.page + 1) * 50);
  const first = pageRows[0];
  const carried =
    q.report === "statement"
      ? first
        ? D(first.balance)
            .minus(
              D(first.debit)
                .minus(first.credit ?? "0")
                .times(q.party === "SUPPLIER" ? -1 : 1),
            )
            .toFixed(2)
        : closing
      : null;
  const fundOptions = [
    ...new Map(
      entries
        .filter((e) => e.fundId)
        .map((e) => [e.fundId!, { id: e.fundId!, label: e.fund ?? e.fundId! }]),
    ).values(),
  ];
  return {
    document,
    accounts,
    fundOptions,
    rows: pageRows,
    columns,
    total: selected.length,
    generalCount: general.length,
    page: q.page,
    pageSize: 50,
    hasMore: (q.page + 1) * 50 < selected.length,
    opening,
    closing,
    debit,
    credit,
    carried,
    generalTotals: totals(general),
    filteredTotals: totals(selected),
    card: {
      lastSource:
        obligationRows
          .map((r) => r.bookedOn!)
          .sort()
          .at(-1) ?? null,
      lastSettlement:
        history
          .filter((r) => !r.reversesId && !r.reversalId)
          .map((r) => r.bookedOn!)
          .sort()
          .at(-1) ?? null,
    },
  };
}
