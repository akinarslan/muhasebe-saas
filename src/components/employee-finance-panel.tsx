"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  employeeFinanceActions,
  employeeFinancePermissions,
  type EmployeeFinanceCommand,
} from "@/lib/employee-finance-contracts";
import { StepUpVerification } from "./step-up-verification";
import { financeToday, financeMoney } from "@/lib/cloud/finance-ui";

export const employeeFinanceLabels: Record<string, string> = {
  ACCRUE: "Maaş tahakkuku",
  BONUS: "Prim",
  OVERTIME: "Fazla mesai",
  EXTRA: "İkramiye / ek kazanç",
  ADJUST_DOWN: "Onaylı dönem azaltma düzeltmesi",
  PAY: "Maaş ödemesi",
  ADVANCE: "Maaş avansı",
  OFFSET: "Avans mahsubu",
  ADVANCE_RETURN: "Avans iadesi",
  WORK: "İş parası verme",
  SPEND: "İş parası harcaması",
  WORK_RETURN: "İş parası iadesi",
  REIMBURSE: "Kendi cebinden masraf",
  REIMBURSE_PAY: "Masraf geri ödemesi",
  REVERSE: "Ters kayıt",
};
type Event = {
  recordedAt: string;
  actorId: string;
  documentRef: string;
  saleId: string | null;
  status: string;
  id: string;
  employeeId: string;
  name: string;
  kind: string;
  amount: string;
  bookedOn: string;
  balance: string | null;
  reason: string;
  reversalId: string | null;
  fundLabel: string | null;
  year: number | null;
  month: number | null;
  categorySnapshot: { name: string } | null;
};
type Employee = { id: string; name: string };
type Breakdown = {
  id: string;
  name: string;
  payrollDue: string;
  advance: string;
  workFund: string;
  reimbursement: string;
  expense: string;
};
class FinanceFetchError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
const fmt = (v: string | null | undefined) =>
  v == null ? "Bilinmiyor" : financeMoney(v).replace(/ TL$/, "");
const statusLabels: Record<string, string> = {
  open: "Açık",
  partial: "Kısmi",
  closed: "Kapalı",
  reversed: "Ters kayıtlı",
  unknown: "Bilinmiyor",
};
const balanceKinds = ["ACCRUE", "ADVANCE", "WORK", "SPEND", "REIMBURSE"];
const effect: Record<string, string> = {
  ACCRUE: "Maaş gideri ve maaş borcu artar; nakit hareketi yok.",
  BONUS: "Ek kazanç gideri ve maaş borcu artar; nakit hareketi yok.",
  OVERTIME: "Fazla mesai gideri ve maaş borcu artar; nakit hareketi yok.",
  EXTRA: "Ek kazanç gideri ve maaş borcu artar; nakit hareketi yok.",
  ADJUST_DOWN:
    "Maaş borcu ve dönem gideri azalır; nakit değişmez. Yalnız onaylı düzeltme tutarı girilir.",
  PAY: "Maaş borcu ve seçilen fon azalır; ikinci gider oluşmaz.",
  ADVANCE: "Fon azalır, avans alacağı artar; gider oluşmaz.",
  OFFSET: "Maaş borcu ve avans alacağı azalır; nakit ve gider değişmez.",
  ADVANCE_RETURN: "Fon artar, avans alacağı azalır; gider oluşmaz.",
  WORK: "Fon azalır, iş parası alacağı artar; gider oluşmaz.",
  SPEND: "İş parası azalır, işletme gideri oluşur; ikinci fon çıkışı olmaz.",
  WORK_RETURN: "Fon artar, iş parası azalır; gider oluşmaz.",
  REIMBURSE: "İşletme gideri ve personele masraf borcu artar; fon değişmez.",
  REIMBURSE_PAY: "Masraf borcu ve fon azalır; ikinci gider oluşmaz.",
  REVERSE:
    "Kaynak işlem ters posting ile düzeltilir; bağımlı işlemler varsa reddedilir.",
};
export function EmployeeFinancePanel({
  company,
  activity,
  employees,
  employeeId = "",
  preset,
  dateRange,
  onSaved,
}: {
  company: string;
  activity: string;
  employees: Employee[];
  employeeId?: string;
  preset?: Partial<EmployeeFinanceCommand>;
  dateRange?: { from: string; through: string };
  onSaved?: () => void;
}) {
  const [permissions, setPermissions] = useState<string[]>([]),
    [items, setItems] = useState<Event[]>([]),
    [funds, setFunds] = useState<{ id: string; label: string; kind: string }[]>(
      [],
    ),
    [categories, setCategories] = useState<{ id: string; name: string }[]>([]);
  const [person, setPerson] = useState(employeeId),
    [domainChoice, setDomain] = useState("payroll"),
    [actionChoice, setAction] = useState<EmployeeFinanceCommand["action"]>(
      preset?.action ?? "ACCRUE",
    ),
    [page, setPage] = useState(0),
    [hasMore, setHasMore] = useState(false),
    [revision, setRevision] = useState(0);
  const [targetChoice,setTargetChoice]=useState(preset?.targetId??'');
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [pending, setPending] = useState<EmployeeFinanceCommand | null>(null),
    [busy, setBusy] = useState(false),
    [totals, setTotals] = useState<Record<string, string> | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const reportController = useRef<AbortController | null>(null);
  const [breakdown, setBreakdown] = useState<Breakdown[]>([]),
    [reportLimited, setReportLimited] = useState(false);
  const [from, setFrom] = useState(
      () => dateRange?.from ?? `${financeToday().slice(0, 7)}-01`,
    ),
    [through, setThrough] = useState(
      () => dateRange?.through ?? financeToday(),
    );
  const [historyKind, setHistoryKind] = useState(""),
    [historyPeriod, setHistoryPeriod] = useState(""),
    [historyStatus, setHistoryStatus] = useState("all"),
    [historyFund, setHistoryFund] = useState(""),
    [historySale, setHistorySale] = useState("");
  const [advancePage,setAdvancePage]=useState(0);
  const [advanceResult,setAdvanceResult]=useState<{key:string;items:Event[];hasMore:boolean}|null>(null);
  useEffect(
    () => () => reportController.current?.abort(),
    [company, activity, person, from, through],
  );
  const domainPermissions: Record<string, string> = {
    payroll: "payroll.view",
    advance: "employeeAdvance.view",
    work: "employeeWorkFund.view",
    reimbursement: "employeeReimbursement.view",
  };
  const domains = Object.keys(domainPermissions).filter((k) =>
    permissions.includes(domainPermissions[k]),
  );
  const domain =
    domainChoice === "all" && domains.length === 4
      ? "all"
      : domains.includes(domainChoice)
        ? domainChoice
        : (domains[0] ?? domainChoice);
  const actions = employeeFinanceActions.filter((k) =>
    k === "REVERSE"
      ? permissions.some((p) => p.endsWith(".reverse"))
      : permissions.includes(employeeFinancePermissions[k]),
  );
  const action = actions.includes(actionChoice)
    ? actionChoice
    : (actions[0] ?? actionChoice);
  const query = useCallback(
    (extra: Record<string, string> = {}) =>
      new URLSearchParams({
        company,
        activity,
        domain,
        from,
        through,
        ...extra,
      }).toString(),
    [company, activity, domain, from, through],
  );
  const request = useCallback(
    async (path: string, body?: object, signal?: AbortSignal) => {
      const response = await fetch(
        `/api/cloud/workspace/employee-finance/${path}`,
        {
          method: body ? "POST" : "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal,
          headers: body ? { "Content-Type": "application/json" } : undefined,
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const json = await response.json();
      if (!response.ok) {
        throw new FinanceFetchError(
          json.error ?? "İşlem reddedildi",
          response.status,
        );
      }
      return json;
    },
    [],
  );
  const advanceQuery=query({employee:person,domain:'advance',kind:'ADVANCE',from:'2000-01-01',page:String(advancePage),status:'all'});
  const advanceChoices=permissions.includes('employeeAdvance.view')&&advanceResult?.key===advanceQuery?advanceResult.items:[];
  useEffect(()=>{
    if(action!=='OFFSET'||!person||!permissions.includes('employeeAdvance.view'))return;
    const controller=new AbortController();
    request(`events?${advanceQuery}`,undefined,controller.signal)
      .then(data=>{if(!controller.signal.aborted)setAdvanceResult({key:advanceQuery,items:data.items,hasMore:data.hasMore});})
      .catch(failure=>{if(!controller.signal.aborted){setAdvanceResult(null);setError(failure instanceof Error?failure.message:'Avanslar yüklenemedi');}});
    return()=>controller.abort();
  },[action,person,permissions,advanceQuery,request,revision]);
  useEffect(() => {
    const controller = new AbortController();
    request(
      `capabilities?${new URLSearchParams({ company, activity, employee: person })}`,
      undefined,
      controller.signal,
    )
      .then((d) => setPermissions(d.permissions))
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setItems([]);
          setAdvanceResult(null);
          setTotals(null);
          setPending(null);
        }
      });
    return () => controller.abort();
  }, [company, activity, person, request]);
  useEffect(() => {
    if (!permissions.length) return;
    const controller = new AbortController();
    request(
      `events?${query({ employee: person, page: String(page), kind: historyKind, period: historyPeriod, status: historyStatus, fund: historyFund, sale: historySale })}`,
      undefined,
      controller.signal,
    )
      .then((d) => {
        setItems(d.items);
        setHasMore(d.hasMore);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setItems([]);
          setAdvanceResult(null);
          setTotals(null);
          setPending(null);
          setError(e.message);
        }
      });
    return () => controller.abort();
  }, [
    person,
    page,
    query,
    request,
    revision,
    permissions,
    historyKind,
    historyPeriod,
    historyStatus,
    historyFund,
    historySale,
  ]);
  useEffect(() => {
    if (!permissions.length) return;
    const controller = new AbortController();
    request(
      `funds?${query({ employee: person })}`,
      undefined,
      controller.signal,
    )
      .then((d) => setFunds(d.items))
      .catch(() => {
        if (!controller.signal.aborted) setFunds([]);
      });
    return () => controller.abort();
  }, [query, request, permissions, person]);
  useEffect(() => {
    if (!["SPEND", "REIMBURSE"].includes(action)) return;
    const controller = new AbortController();
    fetch(
      `/api/cloud/workspace/people/categories?${new URLSearchParams({ company, activity })}`,
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((d) =>
        setCategories(d.rows.filter((x: { active: boolean }) => x.active)),
      )
      .catch(() => {
        if (!controller.signal.aborted) setCategories([]);
      });
    return () => controller.abort();
  }, [action, company, activity]);
  useEffect(() => {
    if (pending && error !== "STEP_UP_REQUIRED") confirmRef.current?.focus();
  }, [pending, error]);
  const prepare = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setNotice("");
    setPending({
      legalEntityId: company,
      activityId: activity || null,
      action,
      ...(action === "EXTRA" && f.earningClass
        ? {
            earningClass: String(f.earningClass) as
              "GRATUITY" | "OTHER" | "ADJUST_UP",
          }
        : {}),
      employeeId: person,
      idempotencyKey: crypto.randomUUID(),
      intentKey: crypto.randomUUID(),
      currency: "TRY",
      confirmed: true,
      amount: String(f.amount),
      bookedOn: String(f.bookedOn),
      dueOn: f.dueOn ? String(f.dueOn) : null,
      reason: String(f.reason),
      targetId: f.targetId ? String(f.targetId) : null,
      secondaryId: f.secondaryId ? String(f.secondaryId) : null,
      fundAccountId: f.fundAccountId ? String(f.fundAccountId) : null,
      categoryId: f.categoryId ? String(f.categoryId) : null,
      year: f.year ? Number(f.year) : null,
      month: f.month ? Number(f.month) : null,
      allowReimbursement: f.allowReimbursement === "on",
      documentRef: String(f.documentRef ?? ""),
      purpose: String(f.purpose ?? ""),
      expectedCloseOn: f.expectedCloseOn ? String(f.expectedCloseOn) : null,
      saleId: null,
      quantity: f.quantity ? String(f.quantity) : null,
      unitRate: f.unitRate ? String(f.unitRate) : null,
      nature: "OPERATING_EXPENSE",
    });
  };
  const submit = async () => {
    if (!pending || busy) return;
    setBusy(true);
    setError("");
    try {
      const found = await request(
        `outcome?${query({ key: pending.idempotencyKey })}`,
      );
      const saved = found.id ? found : await request("commands", pending);
      setNotice(`İşlem kaydedildi: ${saved.id}`);
      setPending(null);
      setRevision((v) => v + 1);
      setTotals(null);
      onSaved?.();
    } catch (e) {
      if (
        e instanceof FinanceFetchError &&
        (e.status === 401 || e.status === 403) &&
        e.message !== "STEP_UP_REQUIRED"
      ) {
        setPending(null);
        setItems([]);
        setAdvanceResult(null);
        setTotals(null);
      }
      setError(e instanceof Error ? e.message : "İşlem tamamlanmadı");
    } finally {
      setBusy(false);
    }
  };
  const report = async (exporting = false) => {
    reportController.current?.abort();
    const controller = new AbortController();
    reportController.current = controller;
    setError("");
    try {
      const d = await request(
        `${exporting ? "export" : "report"}?${query({ domain: "all", employee: person })}`,
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setTotals({ ...d.totals, ...d.cash });
      setBreakdown(d.employeeBreakdown ?? []);
      setReportLimited(d.employeeHasMore === true);
      if (exporting) {
        const data =
          "\uFEFF" +
          "Alan;Tutar TRY\r\n" +
          Object.entries({ ...d.totals, ...d.cash })
            .map(([k, v]) => `${k};${v}`)
            .join("\r\n");
        const url = URL.createObjectURL(
          new Blob([data], { type: "text/csv;charset=utf-8" }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "personel-finans.csv";
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      if (controller.signal.aborted) return;
      setTotals(null);
      setError(e instanceof Error ? e.message : "Rapor alınamadı");
    }
  };
  const cash = [
    "PAY",
    "ADVANCE",
    "ADVANCE_RETURN",
    "WORK",
    "WORK_RETURN",
    "REIMBURSE_PAY",
  ].includes(action);
  const targetKinds: Record<string, string[]> = {
    PAY: ["ACCRUE"],
    BONUS: ["ACCRUE"],
    OVERTIME: ["ACCRUE"],
    EXTRA: ["ACCRUE"],
    ADJUST_DOWN: ["ACCRUE"],
    OFFSET: ["ACCRUE"],
    ADVANCE_RETURN: ["ADVANCE"],
    SPEND: ["WORK"],
    WORK_RETURN: ["WORK"],
    REIMBURSE_PAY: ["REIMBURSE", "SPEND"],
    REVERSE: employeeFinanceActions.filter((x) => x !== "REVERSE"),
  };
  return (
    <section
      className="hr-workspace employee-finance-panel"
      aria-label="Personel finans işlemleri"
    >
      <h2>Personel finansı</h2>
      <p>
        TRY · Kullanıcı onaylı kayıtlar. Stok/demirbaş, yasal bordro ve otomatik
        para transferi desteklenmez.
      </p>
      {error && (
        <p role="alert">
          {error} — Kaydedildiği doğrulanmadan tekrar işlem oluşturmayın. Aynı
          onayı yeniden denemek güvenlidir.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error === "STEP_UP_REQUIRED" && (
        <StepUpVerification
          onVerified={() => setError("")}
          returnLabel="Personel işlemine dön"
        />
      )}
      <div className="hr-fields">
        <label>
          Finans başlangıç tarihi
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(0);
              setTotals(null);
            }}
          />
        </label>
        <label>
          Finans bitiş tarihi
          <input
            type="date"
            value={through}
            onChange={(e) => {
              setThrough(e.target.value);
              setPage(0);
              setTotals(null);
            }}
          />
        </label>
      </div>
      <div className="hr-fields">
        <label>
          Finans personeli
          <select
            aria-label="Finans personeli"
            value={person}
            onChange={(e) => {
              setPerson(e.target.value);
              setTargetChoice('');
              setAdvancePage(0);
              setItems([]);
              setPage(0);
              setPending(null);
              setTotals(null);
            }}
            disabled={!!employeeId || busy || !!pending}
          >
            <option value="">Personel seçin</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Finans alanı
          <select
            aria-label="Finans alanı"
            disabled={busy || !!pending}
            value={domain}
            onChange={(e) => {
              setDomain(e.target.value);
              setItems([]);
              setTotals(null);
              setPage(0);
            }}
          >
            <option value="payroll">Maaş</option>
            <option value="advance">Avans</option>
            <option value="work">İş parası</option>
            <option value="reimbursement">Masraf alacakları</option>
            <option value="all">Tüm yetkili geçmiş</option>
          </select>
        </label>
      </div>
      <details>
        <summary>Geçmiş filtreleri</summary>
        <div className="hr-fields">
          <label>
            İşlem türü
            <select
              value={historyKind}
              onChange={(e) => {
                setHistoryKind(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Tümü</option>
              {employeeFinanceActions.map((k) => (
                <option key={k} value={k}>
                  {employeeFinanceLabels[k]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Tahakkuk dönemi
            <input
              type="month"
              value={historyPeriod}
              onChange={(e) => {
                setHistoryPeriod(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            Kayıt durumu
            <select
              value={historyStatus}
              onChange={(e) => {
                setHistoryStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">Tümü</option>
              <option value="open">Açık</option>
              <option value="partial">Kısmi</option>
              <option value="closed">Kapalı</option>
              <option value="reversed">Ters kayıtlı</option>
              <option value="unknown">Kalanı görüntülenemeyen</option>
            </select>
          </label>
          <label>
            Fon filtresi
            <select
              value={historyFund}
              onChange={(e) => {
                setHistoryFund(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Tümü</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Bağlı satış kimliği
            <input
              value={historySale}
              pattern="[a-fA-F0-9-]{36}"
              onChange={(e) => {
                setHistorySale(e.target.value);
                setPage(0);
              }}
              placeholder="Satış UUID"
            />
          </label>
        </div>
        <p>
          Durum, kayıt tarihindeki değil güncel kalan tutara göre gösterilir.
          WorkOrder filtresi henüz desteklenmez.
        </p>
      </details>
      <form onSubmit={prepare} className="hr-fields">
        <label>
          Ekonomik işlem
          <select
            aria-label="Ekonomik işlem"
            value={action}
            onChange={(e) => {setAction(e.target.value as EmployeeFinanceCommand["action"]);setTargetChoice('');}}
          >
            {actions.map((k) => (
              <option key={k} value={k}>
                {employeeFinanceLabels[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tutar (TRY)
          <input
            name="amount"
            defaultValue={preset?.amount}
            inputMode="decimal"
            pattern="[0-9]+([.][0-9]{1,2})?"
            required
          />
        </label>
        <label>
          İşlem tarihi
          <input
            name="bookedOn"
            type="date"
            defaultValue={preset?.bookedOn ?? financeToday()}
            required
          />
        </label>
        <label>
          Vade
          <input name="dueOn" type="date" />
        </label>
        {action === "ACCRUE" && (
          <>
            <label>
              Yıl
              <input
                name="year"
                type="number"
                min="2000"
                max="2200"
                defaultValue={
                  preset?.year ?? Number(financeToday().slice(0, 4))
                }
                required
              />
            </label>
            <label>
              Ay
              <input
                name="month"
                type="number"
                min="1"
                max="12"
                defaultValue={
                  preset?.month ?? Number(financeToday().slice(5, 7))
                }
                required
              />
            </label>
          </>
        )}
        {targetKinds[action] && (
          <label>
            Kaynak kayıt
            <select
              name="targetId"
              required
              aria-label="Kaynak kayıt"
              value={targetChoice}
              onChange={event=>setTargetChoice(event.target.value)}
            >
              <option value="">
                Kaynak seçin — ilgili finans alanını açın
              </option>
              {preset?.targetId &&
                !items.some((x) => x.id === preset.targetId) && (
                  <option value={preset.targetId}>
                    Seçilen maaş dönemi · {preset.targetId}
                  </option>
                )}
              {items
                .filter(
                  (x) =>
                    x.employeeId === person &&
                    !x.reversalId &&
                    targetKinds[action].includes(x.kind),
                )
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {employeeFinanceLabels[x.kind]} · {x.bookedOn} ·{" "}
                    {fmt(x.amount)} · kalan {fmt(x.balance)}
                  </option>
                ))}
            </select>
          </label>
        )}
        {action === "OFFSET" && (
          <div>
          <label>
            Avans kaydı
            <select
              name="secondaryId"
              aria-label="Mahsup edilecek avans"
              defaultValue=""
              required
            >
              <option value="">Yetkili avans seçin</option>
              {advanceChoices.filter(row=>row.employeeId===person&&row.kind==='ADVANCE').map(row=><option key={row.id} value={row.id} disabled={!!row.reversalId||row.balance===null||Number(row.balance)<=0}>{row.bookedOn} · {fmt(row.amount)} · kalan {fmt(row.balance)}</option>)}
            </select>
          </label>
            <span className="hr-actions">
              <button type="button" disabled={advancePage===0} onClick={()=>setAdvancePage(p=>p-1)}>Önceki avanslar</button>
              <button type="button" disabled={advanceResult?.key!==advanceQuery||!advanceResult.hasMore} onClick={()=>setAdvancePage(p=>p+1)}>Sonraki avanslar</button>
            </span>
          </div>
        )}
        {action === "EXTRA" && (
          <label>
            Ek kazanç türü
            <select name="earningClass" defaultValue="OTHER">
              <option value="GRATUITY">İkramiye</option>
              <option value="OTHER">Diğer onaylı ek kazanç</option>
              <option value="ADJUST_UP">Artırıcı dönem düzeltmesi</option>
            </select>
          </label>
        )}
        {cash && (
          <label>
            Kasa / banka
            <select name="fundAccountId" required>
              <option value="">Fon seçin</option>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.kind} · {f.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {["SPEND", "REIMBURSE"].includes(action) && (
          <>
            <label>
              İşletme gider kategorisi
              <select name="categoryId" required>
                <option value="">Kategori seçin</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Belge referansı
              <input name="documentRef" maxLength={200} />
            </label>
          </>
        )}
        {action === "SPEND" && (
          <label>
            <input type="checkbox" name="allowReimbursement" />
            İş parasını aşan kısmın ayrı masraf borcu olmasını onaylıyorum
          </label>
        )}
        {action === "WORK" && (
          <>
            <label>
              Amaç
              <input name="purpose" maxLength={200} />
            </label>
            <label>
              Hesap kapatma tarihi
              <input name="expectedCloseOn" type="date" />
            </label>
          </>
        )}
        {["OVERTIME", "BONUS", "EXTRA"].includes(action) && (
          <>
            <label>
              Saat / miktar (isteğe bağlı)
              <input name="quantity" inputMode="decimal" />
            </label>
            <label>
              Birim tarife (isteğe bağlı)
              <input name="unitRate" inputMode="decimal" />
            </label>
          </>
        )}
        <label>
          Açıklama
          <input name="reason" minLength={3} maxLength={500} required />
        </label>
        <p>{effect[action]}</p>
        <button disabled={!person || busy || !!pending || !actions.length}>
          İşlemi incele
        </button>
      </form>
      {pending && error !== "STEP_UP_REQUIRED" && (
        <section
          role="alertdialog"
          aria-modal="true"
          aria-label="Ekonomik işlem onayı"
          onKeyDown={(e) => {
            if (e.key === "Escape" && !busy) setPending(null);
            if (e.key === "Tab") {
              const buttons = Array.from(
                e.currentTarget.querySelectorAll<HTMLButtonElement>(
                  "button:not(:disabled)",
                ),
              );
              const first = buttons[0],
                last = buttons.at(-1);
              if (e.shiftKey && document.activeElement === first) {
                e.preventDefault();
                last?.focus();
              } else if (!e.shiftKey && document.activeElement === last) {
                e.preventDefault();
                first?.focus();
              }
            }
          }}
        >
          <h3>Ekonomik işlem onayı</h3>
          <p>
            {employees.find((x) => x.id === pending.employeeId)?.name} ·{" "}
            {employeeFinanceLabels[pending.action]} · {fmt(pending.amount)} TRY
            · {pending.bookedOn}
          </p>
          <p>
            Fon:{" "}
            {funds.find((f) => f.id === pending.fundAccountId)?.label ??
              "Nakit hareketi yok / kaynak ters kayıt"}
          </p>
          <p>{effect[pending.action]}</p>
          <button
            ref={confirmRef}
            onClick={() => setPending(null)}
            disabled={busy}
          >
            Vazgeç
          </button>
          <button onClick={submit} disabled={busy}>
            {busy ? "Doğrulanıyor…" : "Onayla ve kaydet"}
          </button>
        </section>
      )}
      <div className="hr-actions">
        <button
          disabled={!permissions.includes("employeeFinance.reports.view")}
          onClick={() => report()}
        >
          Finans raporunu getir
        </button>
        <button
          disabled={!permissions.includes("employeeFinance.reports.export")}
          onClick={() => report(true)}
        >
          CSV dışa aktar
        </button>
      </div>
      {totals && (
        <>
          <p>
            Borç/alacaklar bitiş tarihi itibarıyla; gider ve nakit hareketleri
            seçilen aralık içindir. Açılış değerleri başlangıç tarihinden
            öncesidir.
          </p>
          <dl>
            {Object.entries(totals).map(([k, v]) => (
              <div key={k}>
                <dt>
                  {{
                    payrollDue: "Maaş borcu",
                    advance: "Açık avans",
                    workFund: "Personeldeki iş parası",
                    reimbursement: "Masraf borcu",
                    expense: "Personel gideri",
                    netCashOut: "Net fon çıkışı",
                    cashIn: "Personel para iadeleri / giriş",
                    cashOut: "Personel fon çıkışları",
                    openingPayrollDue: "Açılış maaş borcu",
                    openingAdvance: "Açılış avans alacağı",
                    openingWorkFund: "Açılış iş parası",
                    openingReimbursement: "Açılış masraf borcu",
                    salaryExpense: "Dönem maaş gideri",
                    adjustmentExpense: "Dönem azaltma düzeltmesi",
                    bonusExpense: "Dönem prim gideri",
                    overtimeExpense: "Dönem fazla mesai",
                    extraExpense: "Dönem ikramiye / ek kazanç",
                    operatingExpense: "Dönem işletme harcamaları",
                  }[k] ?? k}
                </dt>
                <dd>{fmt(v)} TRY</dd>
              </div>
            ))}
          </dl>
          <div className="people-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Personel</th>
                  <th>Maaş borcu</th>
                  <th>Avans</th>
                  <th>İş parası</th>
                  <th>Masraf borcu</th>
                  <th>Dönem gideri</th>
                </tr>
              </thead>
              <tbody>
                {breakdown.map((x) => (
                  <tr key={x.id}>
                    <td>{x.name}</td>
                    <td>{fmt(x.payrollDue)}</td>
                    <td>{fmt(x.advance)}</td>
                    <td>{fmt(x.workFund)}</td>
                    <td>{fmt(x.reimbursement)}</td>
                    <td>{fmt(x.expense)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {reportLimited && (
            <p>
              Personel listesi ilk 200 kayıtla sınırlı. Toplamlar tam kapsamdır;
              kişi seçerek daraltın.
            </p>
          )}
        </>
      )}
      <div className="people-table-scroll">
        <table>
          <thead>
            <tr>
              <th>İşlem</th>
              <th>Personel / aktör</th>
              <th>Tarih / dönem</th>
              <th>Tutar</th>
              <th>Güncel kalan</th>
              <th>Fon / açıklama</th>
              <th>Referans</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.id}>
                <td>
                  {employeeFinanceLabels[x.kind]}{" "}
                  {x.reversalId && "(ters kayıtlı)"}
                  <br />
                  <small>
                    {x.kind === "REVERSE" || x.reversalId
                      ? "Ters kayıtlı"
                      : balanceKinds.includes(x.kind)
                        ? (statusLabels[x.status] ?? "")
                        : "Kaydedildi"}
                  </small>
                </td>
                <td>
                  {x.name}
                  <br />
                  <small>{x.actorId}</small>
                </td>
                <td>
                  {x.bookedOn} {x.year && `${x.year}/${x.month}`}
                  <br />
                  <small>
                    {x.recordedAt
                      ? new Date(x.recordedAt).toLocaleString("tr-TR", {
                          timeZone: "Europe/Istanbul",
                        })
                      : ""}
                  </small>
                </td>
                <td>{fmt(x.amount)}</td>
                <td>
                  {balanceKinds.includes(x.kind)
                    ? fmt(x.balance)
                    : "Ana kayıtta izlenir"}
                </td>
                <td>
                  {x.fundLabel} {x.reason}
                </td>
                <td>
                  <code>{x.id}</code>
                  <br />
                  {x.documentRef}
                  <br />
                  {x.saleId && <code>{x.saleId}</code>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="hr-actions">
        <button disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
          Önceki finans sayfası
        </button>
        <span>{page + 1}</span>
        <button disabled={!hasMore} onClick={() => setPage((p) => p + 1)}>
          Sonraki finans sayfası
        </button>
      </div>
      <p>
        Bağlı iş maliyeti/WorkOrder aktarımı desteklenmiyor. Ekonomik olaylar
        ikinci kez genel gider olarak oluşturulmaz.
      </p>
    </section>
  );
}
