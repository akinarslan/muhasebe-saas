"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Decimal from "decimal.js";
import { ExpensePlanning } from "./expense-planning";
import { useScopedFetch } from "./use-scoped-fetch";
import { Button } from "./ui/button";
import { StepUpVerification } from "./step-up-verification";
import { turkishMoney } from "@/lib/cloud/treasury-contracts";
import {
  financeToday,
  financeMoney as money,
  financeDates,
  remainingPreview,
  type FinanceEntry,
  type FinanceView,
} from "@/lib/cloud/finance-ui";
import { ExpenseDesk } from "./expense-desk";
import { FinanceQuickActions } from "./finance-quick-actions";
import { FinancePlanningPanel } from "./finance-planning-panel";
import { FinanceReportPanel } from "./finance-report-panel";

type Fund = { id: string; kind: string; label: string; balance: string };
type Doc = {
  journalId: string;
  saleId: string | null;
  accountId: string;
  partyId: string;
  gross: string;
  outstanding: string;
  dueOn: string;
};
type Party = { id: string; name: string };
type Account = {
  id: string;
  kind: string;
  customerId: string | null;
  supplierId: string | null;
};
type Statement = {
  balance: string;
  entries: {
    id: string;
    bookedOn: string;
    debit: string;
    credit: string;
    balance: string;
    reason: string;
  }[];
};
type Movement = {
  id: string;
  journalId: string;
  bookedOn: string;
  kind: string;
  amount: string;
  method: string | null;
  reason: string;
  reference: string;
  party: string | null;
  fund: string;
  accountId: string;
  sourceJournalId: string | null;
  reversesId: string | null;
  reversalId: string | null;
};
type Loaded = {
  key: string;
  funds: Fund[];
  documents: Doc[];
  parties: Party[];
  accounts: Account[];
  history: { items: Movement[]; limited: boolean } | null;
};
const sections: { view: FinanceView; title: string; permission?: string }[] = [
  { view: "invoices", title: "Faturalar" },
  { view: "planning", title: "Kurum İçi Giderler · Faturalar ve kategoriler" },
  { view: "calendar", title: "Ödeme ve Vade Takvimi" },
  { view: "instruments", title: "Çek ve Senetler" },
  { view: "cashflow", title: "Nakit Akışı" },
  { view: "overview", title: "Finansal Genel Bakış" },
  { view: "receivables", title: "Alacaklar" },
  { view: "payables", title: "Borçlar", permission: "finance.payables" },
  { view: "collect", title: "Tahsilatlar" },
  {
    view: "pay",
    title: "Ödemeler · Tedarikçi ödemeleri",
    permission: "finance.payables",
  },
  {
    view: "expenses",
    title: "Ödemeler · Kurum İçi Giderler · Büro",
    permission: "finance.payables",
  },
  { view: "kitchen", title: "Kurum İçi Giderler · Mutfak" },
  { view: "personnel", title: "Kurum İçi Giderler · Personel" },
  { view: "other", title: "Diğer ödemeler" },
  { view: "funds", title: "Kasa ve Banka" },
  { view: "daily", title: "Günlük Finans Takibi" },
  {
    view: "statement",
    title: "Cari Hesap Ekstreleri",
    permission: "reports.finance",
  },
];
export function financeError(e: unknown) {
  const code = e instanceof Error ? e.message : "";
  return (
    (
      {
        ACCOUNTING_CLOUD_REVIEW_REQUIRED:
          "Finans bu bulut ortamında henüz kullanıma açılmadı. Yerel kabul, canlı migration veya deployment onayı değildir.",
        PERSONNEL_FINANCE_REVIEW_REQUIRED:
          "Bu kapsamda personel kaydı var. Genel cari ekranda güvenle sunulamayan ayrıntılar için yetkili personel raporlarını kullanın.",
        FORBIDDEN: "Bu işlem veya hesap için yetkiniz yok.",
        STEP_UP_REQUIRED: "Parola ve TOTP ile işlem doğrulamasını tamamlayın.",
        PENDING_STORAGE_UNAVAILABLE:
          "Tarayıcı bekleyen işlem referansını güvenle saklayamıyor. Yeni finans kaydı gönderilmedi; oturum depolamasını etkinleştirin.",
        RESULT_LIMIT_NARROW_FILTER:
          "Kayıt sınırı aşıldı. Tarih aralığını daraltın; eksik toplam gösterilmiyor.",
        OFFICE_CATEGORY_UNSUPPORTED:
          "Büro giderlerinde yalnız kira ve elektrik desteklenir.",
        OTHER_CATEGORY_UNSUPPORTED:
          "Seçilen kategori bu gider ekranında desteklenmiyor.",
        FINANCE_COMMAND_REJECTED:
          "İşlem reddedildi. Belge kalanı, fon bakiyesi, referans ve yetkinizi kontrol edin.",
      } as Record<string, string>
    )[code] ||
    "İşlem tamamlanamadı. Sonuç belirsizse yeni kayıt göndermeden bekleyen sonucu sorgulayın."
  );
}
type Props = {
  company: string;
  activity: string;
  actions: string[];
  customers: Party[];
  entry?: FinanceEntry;
  principal?: string;
  onPersonnel?: () => void;
};
export function FinanceDesk(props: Props) {
  return (
    <FinanceWorkspace
      key={`${props.company}:${props.activity}:${props.principal ?? ""}:${[...props.actions].sort().join(",")}`}
      {...props}
    />
  );
}
function FinanceWorkspace({
  company,
  activity,
  actions,
  customers,
  entry: initial,
  principal = "session",
  onPersonnel,
}: Props) {
  const [entry, setEntry] = useState<FinanceEntry>(
    initial ?? { view: "overview" },
  );
  const [dates, setDates] = useState(() => financeDates("Bugün"));
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [error, setError] = useState(""),
    [pending, setPending] = useState("");
  const [selectedId, setSelectedId] = useState(""),
    [partyId, setPartyId] = useState(initial?.partyId ?? "");
  const [amount, setAmount] = useState(""),
    [method, setMethod] = useState("CASH"),
    [statement, setStatement] = useState<
      (Statement & { through: string }) | null
    >(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const scopedFetch = useScopedFetch(`${principal}:${company}:${activity}`);
  const live = useRef(true),
    inFlight = useRef(false);
  const partyCache = useRef<Party[] | null>(null);
  const key = `pusula.finance.pending:${principal}:${company}:${activity}`;
  const legacyKey = `pusula.finance.pending:${company}:${activity}`;
  const can = useCallback((p: string) => actions.includes(p), [actions]);
  const call = useCallback(
    async <T,>(path: string, method = "GET", body?: object): Promise<T> => {
      const response = await scopedFetch(
        `/api/cloud/workspace/${path}${path.includes("?") ? "&" : "?"}company=${encodeURIComponent(company)}${activity ? `&activity=${encodeURIComponent(activity)}` : ""}`,
        {
          method,
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          ...(body
            ? {
                body: JSON.stringify({
                  ...body,
                  legalEntityId: company,
                  activityId: activity || null,
                }),
              }
            : {}),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "FINANCE_REJECTED");
      return result;
    },
    [scopedFetch, company, activity],
  );
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    try {
      const stored =
        sessionStorage.getItem(key) || sessionStorage.getItem(legacyKey);
      if (stored) {
        sessionStorage.setItem(key, stored);
        Promise.resolve().then(() => {
          if (live.current) setPending(stored);
        });
      }
    } catch {
      Promise.resolve().then(() => {
        if (live.current)
          setError(financeError(new Error("PENDING_STORAGE_UNAVAILABLE")));
      });
    }
  }, [key, legacyKey]);
  const view = entry.view,
    compose = !!entry.compose;
  const detailedReports =
    ["receivables", "payables", "statement", "collect", "pay"].includes(view) &&
    !compose;
  const readKey = `${view}:${compose}:${dates.from}:${dates.through}:${revision}`;
  useEffect(() => {
    let active = true;
    if (!can("finance.accounts") || detailedReports) return;
    const load = async () => {
      const fundsNeeded =
        view === "funds" ||
        view === "expenses" ||
        view === "other" ||
        ((view === "collect" || view === "pay") && compose);
      const docsNeeded =
        view === "receivables" ||
        view === "payables" ||
        ((view === "collect" || view === "pay") && compose);
      const payable = view === "pay" || view === "payables";
      const partiesNeeded =
        (payable || view === "expenses" || view === "other") &&
        can("suppliers.view");
      const range = `from=${dates.from}&through=${dates.through}`;
      const [funds, documents, parties, accounts, history] = await Promise.all([
        fundsNeeded ? call<Fund[]>("finance/b-funds") : [],
        docsNeeded
          ? call<Doc[]>(
              `finance/b-documents${payable ? "?party=SUPPLIER" : ""}`,
            )
          : [],
        partiesNeeded
          ? (partyCache.current ??
            call<Party[]>("suppliers").then((rows) => {
              partyCache.current = rows;
              return rows;
            }))
          : [],
        view === "statement" ? call<Account[]>("finance/accounts") : [],
        (view === "collect" || view === "pay") && !compose
          ? call<Loaded["history"]>(
              `finance/history?kind=${view === "collect" ? "COLLECT" : "PAY"}&${range}`,
            )
          : null,
      ]);
      if (active) {
        setLoaded({
          key: readKey,
          funds,
          documents,
          parties,
          accounts,
          history,
        });
        setError("");
      }
    };
    void load().catch((e) => {
      if (active) {
        setLoaded(null);
        setError(financeError(e));
      }
    });
    return () => {
      active = false;
    };
  }, [
    readKey,
    view,
    compose,
    dates.from,
    dates.through,
    call,
    can,
    detailedReports,
  ]);
  const data = loaded?.key === readKey ? loaded : null;
  const open = (next: FinanceEntry) => {
    setEntry(next);
    setSelectedId("");
    setPartyId(next.partyId ?? "");
    setAmount("");
    setMethod("CASH");
    setStatement(null);
    setError("");
    setNotice("");
  };
  const run = async (operation: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
    } catch (e) {
      if (live.current) setError(financeError(e));
    } finally {
      inFlight.current = false;
      if (live.current) setBusy(false);
    }
  };
  const clearPending = () => {
    sessionStorage.removeItem(key);
    sessionStorage.removeItem(legacyKey);
    if (live.current) setPending("");
  };
  const record = async (kind: string, path: string, body: object) => {
    let stored: string | null;
    try {
      stored = sessionStorage.getItem(key) || sessionStorage.getItem(legacyKey);
      sessionStorage.setItem(`${key}:check`, "1");
      sessionStorage.removeItem(`${key}:check`);
    } catch {
      throw new Error("PENDING_STORAGE_UNAVAILABLE");
    }
    if (pending || stored) throw Error("PENDING");
    const intent = await call<{ id: string }>("finance/intents", "POST", {
      kind,
      clientKey: crypto.randomUUID(),
    });
    // Persist only the opaque reconciliation reference before the economic command.
    sessionStorage.setItem(key, intent.id);
    if (live.current) setPending(intent.id);
    const committed = await call<{ id: string }>(`finance/${path}`, "POST", {
      ...(kind === "EXPENSE" ? {} : { fee: "0" }),
      ...body,
      intentId: intent.id,
      idempotencyKey: crypto.randomUUID(),
      currency: "TRY",
    });
    clearPending();
    if (live.current) {
      setNotice(
        `İşlem sunucuda kaydedildi. Referans: ${committed.id}. Gerçek bakiyeler yeniden okunuyor.`,
      );
      if (view !== "collect" && view !== "pay") setSelectedId("");
      setAmount("");
      setRevision((n) => n + 1);
    }
  };
  const selected = data?.documents.find((d) => d.journalId === selectedId);
  const docs =
    data?.documents.filter((d) => !partyId || d.partyId === partyId) ?? [];
  const names = new Map(
    [...customers, ...(data?.parties ?? [])].map((p) => [p.id, p.name]),
  );
  const after = selected
    ? remainingPreview(selected.outstanding, amount)
    : null;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    void run(async () => {
      if (!selected || after === null) throw Error("INVALID_AMOUNT");
      await record(
        view === "collect" ? "COLLECT" : "PAY",
        view === "collect" ? "collect" : "pay",
        {
          sourceJournalId: selected.journalId,
          accountId: selected.accountId,
          fundAccountId: String(f.get("fund")),
          method,
          amount: turkishMoney(amount),
          bookedOn: String(f.get("date")),
          reason: String(f.get("reason")),
          externalRef: String(f.get("reference")),
          terminalApproved: f.get("approved") === "on",
        },
      );
    });
  };
  const datesUI = (
    <div className="finance-date-filter">
      <label>
        Dönem
        <select
          aria-label="Finans dönemi"
          onChange={(e) => {
            if (e.target.value !== "Özel tarih aralığı")
              setDates(financeDates(e.target.value));
          }}
          defaultValue="Bugün"
        >
          {[
            "Bugün",
            "Dün",
            "Bu hafta",
            "Bu ay",
            "Bu yıl",
            "Özel tarih aralığı",
          ].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </label>
      <label>
        Başlangıç
        <input
          type="date"
          value={dates.from}
          onChange={(e) => setDates((d) => ({ ...d, from: e.target.value }))}
        />
      </label>
      <label>
        Bitiş
        <input
          type="date"
          value={dates.through}
          onChange={(e) => setDates((d) => ({ ...d, through: e.target.value }))}
        />
      </label>
    </div>
  );
  if (!can("finance.accounts"))
    return <p role="alert">Finans görüntüleme yetkisi gerekli.</p>;
  const allowed =
    !sections.find((s) => s.view === view)?.permission ||
    can(sections.find((s) => s.view === view)!.permission!);
  const refresh = () => {
    setStatement(null);
    setRevision((n) => n + 1);
  };
  return (
    <section className="finance-workspace" aria-label="Finans çalışma alanı">
      <header>
        <h2>Finans Yönetimi</h2>
        <p>
          TRY · Europe/Istanbul · Yalnız gerçekleşen kayıtlar sunucudan okunur.
          POS, banka bakiyesi değildir.
        </p>
        <FinanceQuickActions actions={actions} open={open} />
      </header>
      <details className="finance-section-switch">
        <summary>Diğer finans ekranları</summary>{" "}
        <nav className="finance-navigation" aria-label="Finans menüsü">
          {sections.map((s) => (
            <Button
              key={s.view}
              variant={view === s.view ? "default" : "outline"}
              aria-current={view === s.view ? "page" : undefined}
              disabled={!!s.permission && !can(s.permission)}
              onClick={() => open({ view: s.view })}
            >
              {s.title}
            </Button>
          ))}
        </nav>
      </details>
      <h3>{sections.find((s) => s.view === view)?.title}</h3>
      <Button variant="outline" disabled={busy} onClick={refresh}>
        Görünen finans verilerini yenile
      </Button>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {pending && (
        <div className="finance-pending" role="status">
          <p>
            Sonucu kesinleşmemiş işlem var. Yeni ödeme göndermeden sonucu
            sorgulayın.
          </p>
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const r = await call<{ state: string }>(
                  `finance/outcome/${pending}`,
                );
                if (r.state === "SUCCEEDED" || r.state === "CANCELLED") {
                  clearPending();
                  refresh();
                  setNotice(
                    r.state === "SUCCEEDED"
                      ? "Sunucu kaydı doğrulandı; ikinci kayıt oluşturulmadı."
                      : "İşlem iptal edilmiş.",
                  );
                } else
                  setNotice(
                    "Sonuç henüz kesinleşmedi; tekrar sorgulayın veya kesinleşmemiş işlemi kapatın.",
                  );
              })
            }
          >
            Sonucu sorgula
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await call("finance/cancel-intent", "POST", {
                  intentId: pending,
                });
                clearPending();
                setNotice("Kesinleşmemiş işlem kapatıldı.");
              })
            }
          >
            Kesinleşmemiş işlemi kapat
          </Button>
        </div>
      )}
      {!allowed ? (
        <p role="alert">Bu ekran için yetkiniz yok.</p>
      ) : (
        <>
          {detailedReports ? (
            <FinanceReportPanel
              key={`${principal}:${company}:${activity}:${actions.join(",")}:${view}:${entry.partyId ?? ""}`}
              company={company}
              activity={activity}
              principal={principal}
              actions={actions}
              view={view}
              partyId={entry.partyId}
              revision={revision}
              open={open}
            />
          ) : (
            <>
              {["planning", "invoices"].includes(view) && (
                <ExpensePlanning
                  key={view}
                  section={view}
                  onPersonnel={onPersonnel}
                  onExpense={() => open({ view: "expenses" })}
                />
              )}
              {(view === "calendar" || view === "cashflow") && (
                <FinancePlanningPanel
                  key={`${principal}:${company}:${activity}:${actions.join(",")}:${view}`}
                  scopeKey={`${principal}:${company}:${activity}:${actions.join(",")}`}
                  revision={revision}
                  mode={view}
                  call={call}
                />
              )}
              {view === "instruments" && (
                <p role="status">
                  Çek, senet ve taksit yaşam döngüsü henüz uygulanmadı. Belge
                  teslimi kasa/banka tahsilatı değildir; bu ekranda finansal
                  işlem oluşturulmaz.
                </p>
              )}
              {["kitchen", "personnel"].includes(view) ? (
                <div className="finance-unavailable">
                  <h4>
                    {view === "personnel"
                      ? "Özel personel yetkileri bekleniyor"
                      : "Kalıcı kategori desteği bekleniyor"}
                  </h4>
                  <p>
                    FINANCE01-C tamamlanmadan işlem oluşturulamaz. Avans maaş
                    gideri sayılmaz.
                  </p>
                  {view === "personnel" && onPersonnel && (
                    <Button variant="outline" onClick={onPersonnel}>
                      Personel Yönetimi
                    </Button>
                  )}
                  <div className="finance-category-options">
                    {(view === "kitchen"
                      ? [
                          "Çay",
                          "Kahve",
                          "Şeker",
                          "İçme suyu",
                          "Yemek",
                          "Market alışverişi",
                          "İçecekler",
                          "Mutfak malzemeleri",
                          "Diğer",
                        ]
                      : view === "personnel"
                        ? [
                            "Maaş",
                            "Avans",
                            "SGK",
                            "Fazla mesai",
                            "Prim",
                            "İkramiye",
                            "Yol ve ulaşım",
                            "Harcırah",
                            "Diğer",
                          ]
                        : ["Diğer alacaklılara ödeme"]
                    ).map((s) => (
                      <Button disabled key={s}>
                        {s} · Henüz desteklenmiyor
                      </Button>
                    ))}
                  </div>
                </div>
              ) : null}
              {["overview", "daily", "expenses", "other"].includes(view) && (
                <ExpenseDesk
                  key={`${view}:${revision}`}
                  mode={
                    view === "expenses"
                      ? "expenses"
                      : view === "other"
                        ? "other"
                        : "summary"
                  }
                  dates={dates}
                  datesUI={datesUI}
                  call={call}
                  record={record}
                  run={run}
                  busy={busy}
                  pending={!!pending}
                  actions={actions}
                  suppliers={data?.parties ?? []}
                  funds={data?.funds ?? []}
                  refresh={refresh}
                />
              )}
              {["receivables", "payables"].includes(view) && (
                <>
                  {!data && !error ? (
                    <p role="status">Açık belgeler yükleniyor…</p>
                  ) : (
                    data && (
                      <>
                        <p>
                          Sunucunun sağladığı açık belgeler. En fazla 200 kayıt;
                          kapsam sınırı aşılırsa hata gösterilir.
                        </p>
                        <div className="table-scroll" tabIndex={0}>
                          <table>
                            <thead>
                              <tr>
                                <th>Cari / belge</th>
                                <th>Brüt</th>
                                <th>Açık</th>
                                <th>Vade</th>
                                <th>İşlem</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.documents.map((d) => (
                                <tr key={d.journalId}>
                                  <td>
                                    {names.get(d.partyId) ?? d.partyId}
                                    <br />
                                    {d.saleId ?? d.journalId}
                                  </td>
                                  <td>{money(d.gross)}</td>
                                  <td>{money(d.outstanding)}</td>
                                  <td>{d.dueOn}</td>
                                  <td>
                                    <Button
                                      disabled={
                                        !can(
                                          view === "receivables"
                                            ? "finance.collect"
                                            : "finance.pay",
                                        )
                                      }
                                      onClick={() =>
                                        open({
                                          view:
                                            view === "receivables"
                                              ? "collect"
                                              : "pay",
                                          compose: true,
                                          partyId: d.partyId,
                                        })
                                      }
                                    >
                                      {view === "receivables"
                                        ? "Tahsilat al"
                                        : "Ödeme yap"}
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {!data.documents.length && (
                          <p>Açık belge bulunamadı.</p>
                        )}
                      </>
                    )
                  )}
                </>
              )}
              {view === "payables" && can("finance.approve") && (
                <details>
                  <summary>Onaylı tedarikçi borç belgesi oluştur</summary>
                  <StepUpVerification
                    onVerified={() => setError("")}
                    returnLabel="Finans formuna dön"
                  />
                  <form
                    className="finance-form"
                    aria-label="Borç belgesi formu"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void run(async () => {
                        const account = await call<{ id: string }>(
                          "finance/accounts",
                          "POST",
                          {
                            kind: "SUPPLIER",
                            partyId: String(f.get("supplier")),
                          },
                        );
                        await record("DEBT", "debt", {
                          accountId: account.id,
                          amount: turkishMoney(String(f.get("amount"))),
                          bookedOn: String(f.get("date")),
                          dueOn: String(f.get("due")),
                          externalRef: String(f.get("reference")),
                          reason: "Onaylı tedarikçi borç belgesi",
                        });
                      });
                    }}
                  >
                    <label>
                      Tedarikçi
                      <select name="supplier" required>
                        <option value="">Seçin</option>
                        {data?.parties.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Belge brüt tutarı
                      <input name="amount" required />
                    </label>
                    <label>
                      Belge tarihi
                      <input
                        name="date"
                        type="date"
                        defaultValue={financeToday()}
                        required
                      />
                    </label>
                    <label>
                      Vade
                      <input
                        name="due"
                        type="date"
                        defaultValue={financeToday()}
                        required
                      />
                    </label>
                    <label>
                      Belge referansı
                      <input
                        name="reference"
                        minLength={3}
                        maxLength={200}
                        required
                      />
                    </label>
                    <Button disabled={busy || !!pending}>
                      Onaylayarak borç kaydet
                    </Button>
                  </form>
                </details>
              )}
              {(view === "collect" || view === "pay") && (
                <>
                  {compose ? (
                    <>
                      <StepUpVerification
                        onVerified={() => setError("")}
                        returnLabel="Finans formuna dön"
                      />
                      {!data ? (
                        !error && <p role="status">Form verileri yükleniyor…</p>
                      ) : (
                        <form
                          aria-label={
                            view === "collect"
                              ? "Tahsilat giriş formu"
                              : "Ödeme giriş formu"
                          }
                          onSubmit={submit}
                          className="finance-form"
                        >
                          <label>
                            {view === "collect" ? "Müşteri" : "Tedarikçi"}
                            <select
                            aria-label={view === "collect" ? "Müşteri" : "Tedarikçi"}
                              value={partyId}
                              onChange={(e) => {
                                setPartyId(e.target.value);
                                setSelectedId("");
                                setAmount("");
                              }}
                            >
                              <option value="">Cari seçin</option>
                              {[
                                ...new Set(
                                  data.documents.map((d) => d.partyId),
                                ),
                              ].map((id) => (
                                <option key={id} value={id}>
                                  {names.get(id) ?? id}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            İlgili açık belge
                            <select
                              aria-label="İlgili açık belge"
                              required
                              value={selectedId}
                              onChange={(e) => {
                                setSelectedId(e.target.value);
                                setAmount("");
                              }}
                            >
                              <option value="">Belge seçin</option>
                              {docs.map((d) => (
                                <option key={d.journalId} value={d.journalId}>
                                  {d.saleId ?? d.journalId} ·{" "}
                                  {money(d.outstanding)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <p>
                            Listelenen belgelerin açık toplamı:{" "}
                            {money(
                              docs
                                .reduce(
                                  (n, d) => n.plus(d.outstanding),
                                  new Decimal(0),
                                )
                                .toFixed(2),
                            )}
                            . Genel cari bakiyenin yerine geçmez.
                          </p>
                          {selected && (
                            <output aria-label="Güncel kaynak kalanı">
                              {money(selected.outstanding)}
                            </output>
                          )}
                          <label>
                            Tutar (TL)
                            <input
                              required
                              inputMode="decimal"
                              value={amount}
                              onChange={(e) => setAmount(e.target.value)}
                              placeholder="1.250,00"
                            />
                          </label>
                          <Button
                            type="button"
                            disabled={!selected}
                            onClick={() =>
                              selected &&
                              setAmount(selected.outstanding.replace(".", ","))
                            }
                          >
                            Kalanın tamamı
                          </Button>
                          <p>
                            İşlem öncesi belge kalanı:{" "}
                            {selected
                              ? money(selected.outstanding)
                              : "Belge seçin"}
                            <br />
                            İşlem sonrası tahmini kalan:{" "}
                            {after === null
                              ? "Geçerli tutar girin"
                              : money(after)}
                            . Kesin bakiye commit sonrası sunucudan okunur.
                          </p>
                          <label>
                            İşlem tarihi
                            <input
                              type="date"
                              name="date"
                              defaultValue={financeToday()}
                              required
                            />
                          </label>
                          <label>
                            Ödeme yöntemi
                            <select
                              aria-label="Ödeme yöntemi"
                              value={method}
                              onChange={(e) => setMethod(e.target.value)}
                            >
                              <option value="CASH">Nakit</option>
                              <option value="BANK">Havale / EFT</option>
                              {view === "collect" && (
                                <option value="CARD">Kredi kartı / POS</option>
                              )}
                            </select>
                          </label>
                          <label>
                            Kasa / banka / POS
                            <select name="fund" required>
                              <option value="">Hesap seçin</option>
                              {data.funds
                                .filter(
                                  (f) =>
                                    f.kind ===
                                    (method === "CARD" ? "POS" : method),
                                )
                                .map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.label} · {money(f.balance)}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label>
                            Açıklama
                            <input
                              name="reason"
                              minLength={3}
                              maxLength={500}
                              required
                            />
                          </label>
                          <label>
                            Belge / banka referansı
                            <input
                              name="reference"
                              maxLength={200}
                              minLength={method === "CASH" ? undefined : 3}
                              required={method !== "CASH"}
                            />
                          </label>
                          {method === "CARD" && (
                            <label>
                              <input type="checkbox" name="approved" required />
                              Terminal onaylandı. Tutar önce POS bekleyene
                              gider, banka değildir. Kart numarası/CVV girmeyin.
                            </label>
                          )}
                          <Button
                            type="submit"
                            disabled={
                              busy ||
                              !!pending ||
                              after === null ||
                              !can(
                                view === "collect"
                                  ? "finance.collect"
                                  : "finance.pay",
                              )
                            }
                          >
                            {view === "collect"
                              ? "Tahsilatı kaydet"
                              : "Ödemeyi kaydet"}
                          </Button>
                        </form>
                      )}
                    </>
                  ) : (
                    <>
                      {datesUI}
                      <p>
                        Seçili tarihte en fazla 200 işlem. Bu liste bütün
                        işletme geçmişi veya toplamı değildir. Personel
                        ayrıntısı bu kapsamda açılmaz.
                      </p>
                      {!data && !error && (
                        <p role="status">Geçmiş yükleniyor…</p>
                      )}
                      {data?.history && (
                        <>
                          <div className="table-scroll" tabIndex={0}>
                            <table>
                              <thead>
                                <tr>
                                  <th>Tarih / işlem</th>
                                  <th>Cari / kaynak</th>
                                  <th>Tutar / yöntem</th>
                                  <th>Hesap</th>
                                  <th>Açıklama / belge</th>
                                  <th>Durum</th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.history.items.map((m) => (
                                  <tr key={m.id}>
                                    <td>
                                      {m.bookedOn}
                                      <br />
                                      {m.id}
                                    </td>
                                    <td>
                                      {m.party ?? "Cari bilgisi sağlanmadı"}
                                      <br />
                                      {m.sourceJournalId ?? m.journalId}
                                    </td>
                                    <td>
                                      {money(m.amount)}
                                      <br />
                                      {m.method ?? "Yöntem sağlanmadı"}
                                    </td>
                                    <td>{m.fund}</td>
                                    <td>
                                      {m.reason}
                                      <br />
                                      {m.reference}
                                    </td>
                                    <td>
                                      {m.reversesId
                                        ? `Ters kayıt · ${m.reversesId}`
                                        : m.reversalId
                                          ? `İptal/ters · ${m.reversalId}`
                                          : "Gerçekleşti"}
                                      {can("finance.approve") &&
                                        !m.reversalId &&
                                        !m.reversesId && (
                                          <Button
                                            disabled={busy || !!pending}
                                            onClick={() =>
                                              void run(async () => {
                                                const reason = window.prompt(
                                                  "Ters kayıt gerekçesi (en az 3 karakter)",
                                                );
                                                if (
                                                  !reason ||
                                                  reason.trim().length < 3
                                                )
                                                  return;
                                                await call(
                                                  "finance/reversals",
                                                  "POST",
                                                  {
                                                    journalId: m.journalId,
                                                    idempotencyKey:
                                                      crypto.randomUUID(),
                                                    bookedOn: financeToday(),
                                                    reason,
                                                  },
                                                );
                                                refresh();
                                                setNotice(
                                                  "Ters kayıt sunucuda oluşturuldu.",
                                                );
                                              })
                                            }
                                          >
                                            Ters kayıt
                                          </Button>
                                        )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                          {data.history.limited && (
                            <p role="status">
                              200 kayıt sınırı: tarih aralığını daraltın; daha
                              eski kayıtlar gösterilmiyor.
                            </p>
                          )}
                          {!data.history.items.length && (
                            <p>Seçilen aralıkta gerçekleşmiş işlem yok.</p>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )}
              {view === "statement" && (
                <>
                  <p>
                    Personel kaydı içeren kapsam özel yetki tamamlanana kadar
                    kapalıdır. Ekstre en fazla 1000 satır; limitte eksik toplam
                    yerine hata döner.
                  </p>
                  {datesUI}
                  <label>
                    Cari hesap
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const id = e.target.value;
                        setStatement(null);
                        if (id)
                          void run(async () => {
                            const result = await call<Statement>(
                              `finance/b-statement/${id}?through=${dates.through}`,
                            );
                            if (live.current)
                              setStatement({
                                ...result,
                                through: dates.through,
                              });
                          });
                      }}
                    >
                      <option value="">Seçin</option>
                      {data?.accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {names.get(a.customerId ?? a.supplierId ?? "") ??
                            a.customerId ??
                            a.supplierId}
                        </option>
                      ))}
                    </select>
                  </label>
                  {statement && statement.through === dates.through && (
                    <>
                      <p>Genel cari bakiye: {money(statement.balance)}</p>
                      <div className="table-scroll" tabIndex={0}>
                        <table>
                          <thead>
                            <tr>
                              <th>Tarih</th>
                              <th>Açıklama</th>
                              <th>Borç</th>
                              <th>Alacak</th>
                              <th>Bakiye</th>
                            </tr>
                          </thead>
                          <tbody>
                            {statement.entries.map((s) => (
                              <tr key={s.id}>
                                <td>{s.bookedOn}</td>
                                <td>{s.reason}</td>
                                <td>{money(s.debit)}</td>
                                <td>{money(s.credit)}</td>
                                <td>{money(s.balance)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </>
              )}
              {view === "funds" && (
                <>
                  {!data && !error && <p role="status">Hesaplar yükleniyor…</p>}
                  {data && (
                    <div className="table-scroll" tabIndex={0}>
                      <table>
                        <thead>
                          <tr>
                            <th>Hesap</th>
                            <th>Tür</th>
                            <th>Gerçek bakiye</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.funds.map((f) => (
                            <tr key={f.id}>
                              <td>{f.label}</td>
                              <td>{f.kind}</td>
                              <td>{money(f.balance)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {can("finance.approve") && (
                    <details>
                      <summary>Para hesabı ve açılış</summary>
                      <StepUpVerification
                        onVerified={() => setError("")}
                        returnLabel="Finans formuna dön"
                      />
                      <form
                        className="finance-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void run(async () => {
                            await call("finance/funds", "POST", {
                              kind: String(f.get("kind")),
                              label: String(f.get("label")),
                            });
                            refresh();
                          });
                        }}
                      >
                        <label>
                          Hesap türü
                          <select name="kind">
                            <option value="CASH">Kasa</option>
                            <option value="BANK">Banka</option>
                            <option value="POS">POS bekleyen</option>
                          </select>
                        </label>
                        <label>
                          Hesap adı
                          <input name="label" required minLength={2} />
                        </label>
                        <Button disabled={busy}>Para hesab? oluştur</Button>
                      </form>
                      <form
                        className="finance-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void run(() =>
                            record("OPEN", "fund-opening", {
                              fundAccountId: String(f.get("fund")),
                              amount: turkishMoney(String(f.get("amount"))),
                              bookedOn: String(f.get("date")),
                              reason: "Onaylı para hesabı açılışı",
                            }),
                          );
                        }}
                      >
                        <label>
                          Açılış hesabı
                          <select name="fund" required>
                            <option value="">Seçin</option>
                            {data?.funds.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label>
                          A??l?? tutarı
                          <input name="amount" required />
                        </label>
                        <label>
                          Açılış tarihi
                          <input
                            name="date"
                            type="date"
                            required
                            defaultValue={financeToday()}
                          />
                        </label>
                        <Button disabled={busy || !!pending}>
                          Açılışı kaydet
                        </Button>
                      </form>
                    </details>
                  )}
                  {can("finance.approve") && (
                    <>
                      <StepUpVerification
                        onVerified={() => setError("")}
                        returnLabel="Finans formuna dön"
                      />
                      <form
                        className="finance-form"
                        aria-label="POS settlement formu"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const f = new FormData(e.currentTarget);
                          void run(() =>
                            record("SETTLE", "settle", {
                              sourceJournalId: String(f.get("source")),
                              fundAccountId: String(f.get("bank")),
                              amount: turkishMoney(String(f.get("amount"))),
                              fee: turkishMoney(String(f.get("fee"))),
                              externalRef: String(f.get("reference")),
                              reason: String(f.get("reason")),
                              bookedOn: String(f.get("date")),
                            }),
                          );
                        }}
                      >
                        <h4>POS → Banka settlement</h4>
                        <p>
                          Kaynak kart tahsilatının journal referansı gerekir.
                          POS bekleyen, komisyon ve net banka mevcut sunucu
                          komutuyla ayrılır.
                        </p>
                        <label>
                          POS tahsilat journal ID
                          <input name="source" required />
                        </label>
                        <label>
                          Banka
                          <select name="bank" required>
                            <option value="">Seçin</option>
                            {data?.funds
                              .filter((f) => f.kind === "BANK")
                              .map((f) => (
                                <option key={f.id} value={f.id}>
                                  {f.label}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label>
                          Brüt tutar
                          <input name="amount" required />
                        </label>
                        <label>
                          Komisyon
                          <input name="fee" required defaultValue="0,00" />
                        </label>
                        <label>
                          Tarih
                          <input
                            name="date"
                            type="date"
                            required
                            defaultValue={financeToday()}
                          />
                        </label>
                        <label>
                          Referans
                          <input
                            name="reference"
                            required
                            minLength={3}
                            maxLength={200}
                          />
                        </label>
                        <label>
                          Açıklama
                          <input
                            name="reason"
                            required
                            minLength={3}
                            maxLength={500}
                          />
                        </label>
                        <Button disabled={busy || !!pending}>
                          Settlement kaydet
                        </Button>
                      </form>
                    </>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
