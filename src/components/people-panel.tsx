"use client";
import { useCallback, useEffect, useState, useId, type FormEvent } from "react";
import { hrNavigation, hrCardTabs, type HrView } from "@/lib/hr-navigation";
import { EmployeeFinancePanel } from "./employee-finance-panel";
import { PersonnelReportingPanel } from "./personnel-reporting-panel";
import { StepUpVerification } from "./step-up-verification";

type Employee = {
  id: string;
  number: number;
  name: string;
  phone: string;
  email: string;
  jobTitle: string;
  departmentId: string | null;
  startedOn: string;
  endedOn: string | null;
  active: boolean;
  version: number;
};
type Department = {
  id: string;
  name: string;
  active: boolean;
  position: number;
  version: number;
};
type Category = {
  id: string;
  name: string;
  parentId: string | null;
  sensitive: boolean;
  active: boolean;
  position: number;
  version: number;
};
type Invoice = {
  id: string;
  categoryId: string;
  provider: string;
  categoryName: string;
  invoiceNumber: string | null;
  subscriberNo: string;
  installationNo: string;
  serviceYear: number;
  serviceMonth: number;
  issuedOn: string;
  bookedOn: string;
  gross: string;
  net: string;
  vat: string;
  currency: string;
  dueOn: string;
  documentRef: string;
  description: string;
  version: number;
  sourceExpenseId: string | null;
  supplierId: string | null;
  paid: string | null;
  outstanding: string | null;
  status: string;
};
type InvoiceSupplier = { id: string; name: string };
type Salary = {
  id: string;
  amount: string;
  currency: string;
  validFrom: string;
  validTo: string | null;
  paymentDay: number;
  reason: string;
};
type Detail = {
  employee: Employee;
  privateData?: { iban: string; notes: string } | null;
  salaries?: Salary[];
};
type Listing = {
  financeEnabled?: boolean;
  reportingEnabled?:boolean;
  rows: Employee[];
  departments: Department[];
  capabilities: string[];
  hasMore: boolean;
};
const empty: Listing = {
  rows: [],
  departments: [],
  capabilities: [],
  hasMore: false,
};
const noActions: string[] = [];
const invoiceStatus: Record<string, string> = {
  DRAFT: "Taslak",
  APPROVED: "Onaylandı",
  PAID: "Ödendi",
  UNPAID: "Ödeme bekliyor",
  PARTIAL: "Kısmen ödendi",
  OVERDUE: "Vadesi geçti",
  REVERSED: "Ters kayıt",
  LEDGER_UNAVAILABLE: "Defter yetkisi gerekli",
};
const date = (value: string | null | undefined) => value?.slice(0, 10) ?? "";
const money = (value: string | null) =>
  value === null
    ? "Bilinmiyor"
    : new Intl.NumberFormat("tr-TR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Number(value));
const fields = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
};

export function PeoplePanel({
  company,
  activity,
  view = "list",
  mode = "hr",
  onNavigate,
  actions = noActions,
  onPaySupplier,
}: {
  company: string;
  activity: string;
  view?: HrView;
  mode?: "hr" | "categories" | "invoices";
  onNavigate?: (view: HrView) => void;
  actions?: string[];
  onPaySupplier?: (supplierId: string) => void;
}) {
  const scope = { legalEntityId: company, activityId: activity || null };
  const [cardTab, setCardTab] = useState<string>(hrCardTabs[0]);
  const panelId = useId();
  const [listing, setListing] = useState(empty),
    [detail, setDetail] = useState<Detail | null>(null);
  const [selected, setSelected] = useState("");
  const [categories, setCategories] = useState<Category[]>([]),
    [invoices, setInvoices] = useState<Invoice[]>([]);
  const [invoiceSuppliers, setInvoiceSuppliers] = useState<InvoiceSupplier[]>(
    [],
  );
  const [supplierListUnavailable, setSupplierListUnavailable] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null),
    [approvingInvoice, setApprovingInvoice] = useState<Invoice | null>(null);
  const [stepUpReady, setStepUpReady] = useState(false);
  const [invoiceHasMore, setInvoiceHasMore] = useState(false);
  const [invoiceLifecycleEnabled, setInvoiceLifecycleEnabled] =
    useState(false);
  const [category, setCategory] = useState<Category | null>(null),
    [categoryManage, setCategoryManage] = useState(false),
    [sensitiveManage, setSensitiveManage] = useState(false);
  const [q, setQ] = useState(""),
    [active, setActive] = useState("true"),
    [department, setDepartment] = useState(""),
    [page, setPage] = useState(0);
  const [period, setPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [revision, setRevision] = useState(0),
    [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loadedKey, setLoadedKey] = useState("");
  const loadKey = JSON.stringify([
    company,
    activity,
    mode,
    q,
    active,
    page,
    department,
    period,
    revision,
    actions.includes("suppliers.view"),
  ]);
  const loading = loadedKey !== loadKey;
  const request = useCallback(
    async (path: string, body?: unknown, signal?: AbortSignal) => {
      const params = new URLSearchParams({ company, activity });
      const response = await fetch(
        `/api/cloud/workspace/people/${path}${body ? "" : `${path.includes("?") ? "&" : "?"}${params}`}`,
        {
          method: body ? "POST" : "GET",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          ...(body ? { body: JSON.stringify(body) } : { signal }),
        },
      );
      const value = await response.json();
      if (!response.ok) throw new Error(value.error ?? "SERVICE_UNAVAILABLE");
      return value;
    },
    [company, activity],
  );
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({
      q,
      active,
      page: String(page),
      ...(department ? { department } : {}),
    });
    const load =
      mode === "hr"
        ? request(`employees?${params}`, undefined, controller.signal).then(
            (v) => {
              if (!controller.signal.aborted) setListing(v);
            },
          )
        : mode === "categories"
          ? request("categories", undefined, controller.signal).then((v) => {
              if (controller.signal.aborted) return;
              setCategories(v.rows);
              setCategoryManage(v.canManage);
              setSensitiveManage(v.canSensitive);
            })
          : Promise.all([
              request(
                `invoices?year=${period.slice(0, 4)}&month=${Number(period.slice(5, 7))}&page=${page}&provider=${encodeURIComponent(q)}&category=${department}`,
                undefined,
                controller.signal,
              ),
              request("categories", undefined, controller.signal),
              actions.includes("suppliers.view")
                ? request(
                    "invoices/suppliers",
                    undefined,
                    controller.signal,
                  ).then((value) => ({
                    rows: value.rows as InvoiceSupplier[],
                    unavailable: false,
                  })).catch(() => ({ rows: [], unavailable: true }))
                : Promise.resolve({ rows: [], unavailable: true }),
            ]).then(([v, c, supplierResult]) => {
              if (controller.signal.aborted) return;
              setInvoices(v.rows);
              setInvoiceHasMore(v.hasMore ?? false);
              setInvoiceLifecycleEnabled(v.lifecycleEnabled === true);
              setCategories(c.rows);
              setSensitiveManage(c.canSensitive);
              setInvoiceSuppliers(supplierResult.rows);
              setSupplierListUnavailable(supplierResult.unavailable);
            });
    load
      .then(() => {
        if (!controller.signal.aborted) setError("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setListing(empty);
          setDetail(null);
          setSelected("");
          setInvoices([]);
          setInvoiceLifecycleEnabled(false);
          setCategories([]);
          setInvoiceSuppliers([]);
          setSupplierListUnavailable(true);
          setCategory(null);
          setCategoryManage(false);
          setSensitiveManage(false);
          setError(e instanceof Error ? e.message : "SERVICE_UNAVAILABLE");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedKey(loadKey);
      });
    return () => controller.abort();
  }, [
    request,
    mode,
    q,
    active,
    page,
    department,
    period,
    revision,
    loadKey,
    actions,
  ]);
  const save = async (path: string, body: unknown) => {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request(path, body);
      if (!result.id && !result.seeded) throw new Error("SAVE_NOT_CONFIRMED");
      setNotice("Kayıt veritabanına kaydedildi.");
      setRequestKey(crypto.randomUUID());
      setDetail(null);
      setCategory(null);
      if (path === "invoices" || path.startsWith("invoices/")) {
        setEditingInvoice(null);
        setApprovingInvoice(null);
        setStepUpReady(false);
      }
      if (path === "employees") {
        setSelected(result.id);
        setCardTab("Genel Bilgiler");
      }
      setRevision((n) => n + 1);
    } catch (e) {
      if (
        e instanceof Error &&
        ["UNAUTHENTICATED", "FORBIDDEN"].includes(e.message)
      ) {
        setListing(empty);
        setDetail(null);
        setSelected("");
        setCategories([]);
        setCategory(null);
        setCategoryManage(false);
        setSensitiveManage(false);
        setInvoices([]);
      }
      setError(e instanceof Error ? e.message : "SAVE_FAILED");
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    request(`employees/${selected}`, undefined, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDetail(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setDetail(null);
          setSelected("");
          setError(e instanceof Error ? e.message : "SERVICE_UNAVAILABLE");
        }
      });
    return () => controller.abort();
  }, [selected, request, revision]);
  const can = (p: string) => listing.capabilities.includes(p);
  const employeeForm = (employee?: Employee) => (
    <form
      key={`${employee?.id ?? "new"}:${requestKey}`}
      className="hr-fields"
      onSubmit={(e) => {
        const f = fields(e);
        const data = {
          ...scope,
          requestKey,
          name: employee
            ? String(f.name)
            : `${String(f.firstName).trim()} ${String(f.lastName).trim()}`,
          phone: String(f.phone),
          email: String(f.email),
          departmentId: String(f.departmentId) || null,
          jobTitle: String(f.jobTitle),
          startedOn: String(f.startedOn),
          endedOn: String(f.endedOn) || null,
          active: employee?.active ?? true,
        };
        void save(
          employee ? `employees/${employee.id}` : "employees",
          employee
            ? { version: employee.version, data }
            : {
                employee: data,
                ...(can("sensitive.manage") && (f.iban || f.privateNotes)
                  ? {
                      privateData: {
                        iban: String(f.iban ?? "").replace(/\s/g, ""),
                        notes: String(f.privateNotes ?? ""),
                      },
                    }
                  : {}),
                ...(can("salary.manage") && f.initialAmount
                  ? {
                      salary: {
                        amount: String(f.initialAmount),
                        currency: "TRY",
                        validFrom: data.startedOn,
                        validTo: null,
                        paymentDay: Number(f.initialPaymentDay),
                        reason: "İşe giriş maaşı",
                      },
                    }
                  : {}),
              },
        );
      }}
    >
      {employee ? (
        <label>
          Ad soyad
          <input
            name="name"
            required
            maxLength={200}
            defaultValue={employee?.name}
          />
        </label>
      ) : (
        <>
          <label>
            Ad
            <input name="firstName" required maxLength={100} />
          </label>
          <label>
            Soyad
            <input name="lastName" required maxLength={99} />
          </label>
        </>
      )}
      <label>
        Telefon
        <input name="phone" maxLength={40} defaultValue={employee?.phone} />
      </label>
      <label>
        E-posta
        <input name="email" type="email" defaultValue={employee?.email} />
      </label>
      <label>
        Departman
        <select name="departmentId" defaultValue={employee?.departmentId ?? ""}>
          <option value="">Seçilmedi</option>
          {listing.departments
            .filter((d) => d.active || d.id === employee?.departmentId)
            .map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Pozisyon
        <input
          name="jobTitle"
          maxLength={160}
          defaultValue={employee?.jobTitle}
        />
      </label>
      <label>
        İşe giriş
        <input
          name="startedOn"
          type="date"
          required
          defaultValue={date(employee?.startedOn)}
        />
      </label>
      <label>
        İşten ayrılış
        <input
          name="endedOn"
          type="date"
          defaultValue={date(employee?.endedOn)}
        />
      </label>
      {!employee && can("sensitive.manage") && (
        <>
          <label>
            IBAN
            <input name="iban" maxLength={34} />
          </label>
          <label>
            Açıklama (özel)
            <textarea name="privateNotes" maxLength={2000} />
          </label>
        </>
      )}
      {!employee && can("salary.manage") && (
        <>
          <label>
            Başlangıç maaşı (TRY, isteğe bağlı)
            <input
              name="initialAmount"
              inputMode="decimal"
              pattern="[0-9]+(\.[0-9]{1,2})?"
            />
          </label>
          <label>
            Maaş ödeme günü
            <input
              name="initialPaymentDay"
              type="number"
              min={1}
              max={31}
              defaultValue={5}
            />
          </label>
        </>
      )}
      <button className="btn btn-primary" disabled={busy}>
        {employee ? "Değişiklikleri kaydet" : "Personeli kaydet"}
      </button>
    </form>
  );
  return (
    <section className="hr-workspace people-panel" aria-busy={busy || loading}>
      <header className="hr-heading">
        <div>
          <span className="eyebrow">Kalıcı yerel çalışma alanı</span>
          <h1>
            {mode === "hr"
              ? (hrNavigation.find((v) => v.id === view)?.name ??
                "Personel yönetimi")
              : mode === "categories"
                ? "Gider kategorileri"
                : "Fatura ve aylık gider dönemleri"}
          </h1>
          <p>
            Firma ve faaliyet kapsamında, sunucu yetkileriyle korunan kayıtlar.
          </p>
        </div>
      </header>
      {error && (
        <p role="alert">
          {error === "PEOPLE_CONSTRAINT_OR_CONFLICT"
            ? "Kayıt kaydedilemedi. Aynı kayıt, çakışan dönem, kategori ilişkisi veya güncel sürümü kontrol edin."
            : error === "FORBIDDEN"
              ? "Bu işlem için yetkiniz yok."
              : error === "INVALID_INPUT"
                ? "Alanları ve tarihleri kontrol edin."
                : `İşlem tamamlanmadı (${error}).`}{" "}
          Girdileriniz korunuyor.
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {mode === "hr" && listing.reportingEnabled && ["salary","reports","history"].includes(view) ? <PersonnelReportingPanel key={`${company}:${activity}:${view}`} company={company} activity={activity} employees={listing.rows} departments={listing.departments} initialReport={view==='salary'?'periods':view==='reports'?'annual':'statement'} onOpenEmployee={id=>{setSelected(id);setCardTab('Maaş Takibi')}}/> : mode === "hr" && listing.financeEnabled && !["list", "new"].includes(view) && <EmployeeFinancePanel key={`${company}:${activity}:${view}`} company={company} activity={activity} employees={listing.rows} />}
      {loading ? (
        <p role="status">Kayıtlar yükleniyor…</p>
      ) : mode === "hr" ? (
        <>
          {view === "overview" && onNavigate && (
            <>
              <div className="hr-actions">
                <button
                  className="btn btn-primary"
                  disabled={!can("create")}
                  onClick={() => onNavigate("new")}
                >
                  Yeni personel ekle
                </button>
                {!listing.financeEnabled && [
                  "Maaş öde",
                  "Avans ver",
                  "İş parası ver",
                  "Harcama kaydet",
                  "Para iadesi al",
                ].map((action) => (
                  <button
                    key={action}
                    disabled
                    title="HR-LEDGER01 kabulü bekleniyor"
                  >
                    {action}
                  </button>
                ))}
              </div>
              <div className="hr-grid">
                {hrNavigation
                  .filter((n) =>
                    [
                      "list",
                      "salary",
                      "advance",
                      "expenses",
                      "history",
                    ].includes(n.id),
                  )
                  .map((n) => {
                    const Icon = n.icon;
                    return (
                      <button
                        className="panel hr-card"
                        key={n.id}
                        onClick={() => onNavigate(n.id)}
                      >
                        <span className="icon-tile">
                          <Icon size={22} />
                        </span>
                        <h2>{n.name}</h2>
                        <p>
                          {n.id === "list"
                            ? "Kalıcı personel listesi ve kartları"
                            : listing.financeEnabled ? "Yetkili personel finans işlemleri ve geçmiş" : "Kayıtları incele; ekonomik işlem kabulü ayrı yürütülür."}
                        </p>
                      </button>
                    );
                  })}
              </div>
            </>
          )}
          {!listing.financeEnabled && !["overview", "list", "new"].includes(view) && (
            <div className="panel hr-panel">
              <p>
                Bu ekranın bordro, avans, prim veya rapor altyapısı henüz bağlı
                değil. Tutar bilinmiyor; sıfır kabul edilmez.
              </p>
            </div>
          )}
          <div className="panel hr-panel">
            <div className="hr-fields">
              <label>
                Personel ara
                <input
                  aria-label="Personel ara"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(0);
                    setSelected("");
                  }}
                  placeholder="Ad veya personel numarası"
                />
              </label>
              <label>
                Durum
                <select
                  value={active}
                  onChange={(e) => {
                    setActive(e.target.value);
                    setPage(0);
                    setSelected("");
                  }}
                >
                  <option value="true">Aktif</option>
                  <option value="false">Pasif</option>
                  <option value="all">Tümü</option>
                </select>
              </label>
              <label>
                Departman
                <select
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setPage(0);
                    setSelected("");
                  }}
                >
                  <option value="">Tümü</option>
                  {listing.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="people-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Personel no</th>
                    <th>Ad soyad</th>
                    <th>Departman</th>
                    <th>Pozisyon</th>
                    <th>Durum</th>
                    <th>İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {listing.rows.map((e) => (
                    <tr key={e.id}>
                      <td>PER-{String(e.number).padStart(6, "0")}</td>
                      <td>{e.name}</td>
                      <td>
                        {listing.departments.find(
                          (d) => d.id === e.departmentId,
                        )?.name ?? "Belirtilmedi"}
                      </td>
                      <td>{e.jobTitle}</td>
                      <td>{e.active ? "Aktif" : "Pasif"}</td>
                      <td>
                        <button
                          onClick={() => {
                            setSelected(e.id);
                            setCardTab("Genel Bilgiler");
                            setDetail(null);
                          }}
                        >
                          Kartı aç
                        </button>
                        {can("deactivate") && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              void save(`employees/${e.id}/status`, {
                                ...scope,
                                version: e.version,
                                active: !e.active,
                              })
                            }
                          >
                            {e.active ? "Pasifleştir" : "Etkinleştir"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!listing.rows.length && <p>Bu filtrede kayıt bulunamadı.</p>}
            <button disabled={!page} onClick={() => setPage((p) => p - 1)}>
              Önceki
            </button>
            <span> Sayfa {page + 1} </span>
            <button
              disabled={!listing.hasMore}
              onClick={() => setPage((p) => p + 1)}
            >
              Sonraki
            </button>
          </div>
          {view === "new" && can("create") && (
            <div className="panel hr-panel">
              <h2>Personel ekle</h2>
              <p>
                Personel numarası sunucuda verilir. Kullanıcı hesabı
                oluşturulmaz.
              </p>
              {employeeForm()}
            </div>
          )}
          {detail && selected && (
            <div className="panel hr-panel">
              <h2>{detail.employee.name} — Personel kartı</h2>
              <button
                onClick={() => {
                  setDetail(null);
                  setSelected("");
                }}
              >
                Kartı kapat
              </button>
              <div
                className="hr-tabs"
                role="tablist"
                aria-label="Personel kartı"
                onKeyDown={(event) => {
                  const buttons = [
                    ...event.currentTarget.querySelectorAll<HTMLButtonElement>(
                      "[role=tab]",
                    ),
                  ];
                  const index = buttons.findIndex(
                    (b) => b === document.activeElement,
                  );
                  const next =
                    event.key === "ArrowRight"
                      ? (index + 1) % buttons.length
                      : event.key === "ArrowLeft"
                        ? (index + buttons.length - 1) % buttons.length
                        : event.key === "Home"
                          ? 0
                          : event.key === "End"
                            ? buttons.length - 1
                            : -1;
                  if (next >= 0) {
                    event.preventDefault();
                    buttons[next].focus();
                    buttons[next].click();
                  }
                }}
              >
                {hrCardTabs
                  .filter(
                    (t) => t !== "Maaş Takibi" || detail.salaries !== undefined,
                  )
                  .map((t) => (
                    <button
                      type="button"
                      key={t}
                      role="tab"
                      id={`${panelId}-${hrCardTabs.indexOf(t)}`}
                      aria-controls={panelId}
                      aria-selected={cardTab === t}
                      tabIndex={cardTab === t ? 0 : -1}
                      onClick={() => setCardTab(t)}
                    >
                      {t}
                    </button>
                  ))}
              </div>
              {cardTab === "Genel Bilgiler" && (
                <div
                  role="tabpanel"
                  id={panelId}
                  aria-labelledby={`${panelId}-0`}
                >
                  {can("edit") ? (
                    employeeForm(detail.employee)
                  ) : (
                    <dl>
                      <dt>Personel numarası</dt>
                      <dd>
                        PER-{String(detail.employee.number).padStart(6, "0")}
                      </dd>
                      <dt>Görev ve departman</dt>
                      <dd>
                        {detail.employee.jobTitle} ·{" "}
                        {listing.departments.find(
                          (d) => d.id === detail.employee.departmentId,
                        )?.name ?? "Belirtilmedi"}
                      </dd>
                      <dt>Telefon</dt>
                      <dd>{detail.employee.phone || "Belirtilmedi"}</dd>
                      <dt>E-posta</dt>
                      <dd>{detail.employee.email || "Belirtilmedi"}</dd>
                      <dt>Çalışma durumu</dt>
                      <dd>{detail.employee.active ? "Aktif" : "Pasif"}</dd>
                      <dt>Çalışma tarihleri</dt>
                      <dd>
                        {date(detail.employee.startedOn)} –{" "}
                        {date(detail.employee.endedOn) || "Devam ediyor"}
                      </dd>
                    </dl>
                  )}
                  {detail.privateData !== undefined && (
                    <section>
                      <h3>Özel bilgiler</h3>
                      <p>IBAN: {detail.privateData?.iban || "Belirtilmedi"}</p>
                      <p>{detail.privateData?.notes}</p>
                      {can("sensitive.manage") && (
                        <form
                          key={`private:${detail.employee.id}`}
                          className="hr-fields"
                          onSubmit={(e) => {
                            const f = fields(e);
                            void save(
                              `employees/${detail.employee.id}/private`,
                              {
                                ...scope,
                                iban: String(f.iban).replace(/\s/g, ""),
                                notes: String(f.notes),
                              },
                            );
                          }}
                        >
                          <label>
                            IBAN
                            <input
                              name="iban"
                              maxLength={34}
                              defaultValue={detail.privateData?.iban}
                            />
                          </label>
                          <label>
                            Özel not
                            <textarea
                              name="notes"
                              maxLength={2000}
                              defaultValue={detail.privateData?.notes}
                            />
                          </label>
                          <button disabled={busy}>Özel bilgileri kaydet</button>
                        </form>
                      )}
                    </section>
                  )}
                </div>
              )}
              {cardTab === "Maaş Takibi" && detail.salaries !== undefined && (
                <section
                  role="tabpanel"
                  id={panelId}
                  aria-labelledby={`${panelId}-1`}
                >
                  <h3>Maaş geçmişi</h3>
                  <p>
                    {listing.financeEnabled ? "Maaş tarifesi ekonomik ödeme değildir. Tahakkuk, ödeme, mahsup ve kalan tutar aşağıdaki personel finansında izlenir." : "Maaş dönemi ödemeyi göstermez. Ödeme ve kalan maaş bakiyesi henüz hesaplanmıyor."}
                  </p>
                  <ul>
                    {detail.salaries.map((s) => (
                      <li key={s.id}>
                        {date(s.validFrom)} –{" "}
                        {date(s.validTo) || "Devam ediyor"}: {money(s.amount)}{" "}
                        {s.currency} · Ödeme günü {s.paymentDay}
                        <p>{s.reason}</p>
                      </li>
                    ))}
                  </ul>
                  {can("salary.manage") && (
                    <form
                      className="hr-fields"
                      onSubmit={(e) => {
                        const f = fields(e);
                        void save(`employees/${detail.employee.id}/salary`, {
                          ...scope,
                          requestKey,
                          amount: String(f.amount),
                          currency: String(f.currency),
                          validFrom: String(f.validFrom),
                          validTo: String(f.validTo) || null,
                          paymentDay: Number(f.paymentDay),
                          reason: String(f.reason),
                        });
                      }}
                    >
                      <label>
                        Maaş
                        <input
                          name="amount"
                          inputMode="decimal"
                          required
                          pattern="[0-9]+(\.[0-9]{1,2})?"
                        />
                      </label>
                      <label>
                        Para birimi
                        <select name="currency">
                          <option>TRY</option>
                          <option>USD</option>
                          <option>EUR</option>
                        </select>
                      </label>
                      <label>
                        Başlangıç
                        <input type="date" name="validFrom" required />
                      </label>
                      <label>
                        Bitiş
                        <input type="date" name="validTo" />
                      </label>
                      <label>
                        Ödeme günü
                        <input
                          type="number"
                          name="paymentDay"
                          min={1}
                          max={31}
                          required
                        />
                      </label>
                      <label>
                        Gerekçe
                        <input
                          name="reason"
                          minLength={3}
                          maxLength={500}
                          required
                        />
                      </label>
                      <button disabled={busy}>Maaş dönemi ekle</button>
                    </form>
                  )}
                </section>
              )}
              {listing.reportingEnabled && ['Maaş Takibi','Raporlar','Ödeme Geçmişi'].includes(cardTab) ? <PersonnelReportingPanel key={`${company}:${activity}:${selected}:${cardTab}`} company={company} activity={activity} employeeId={selected} employees={[detail.employee]} departments={listing.departments} initialReport={cardTab==='Maaş Takibi'?'periods':cardTab==='Raporlar'?'annual':'statement'}/> : listing.financeEnabled && cardTab === "Maaş Takibi" && <EmployeeFinancePanel key={`${company}:${activity}:${selected}:payroll`} company={company} activity={activity} employeeId={selected} employees={[detail.employee]} />}
              {!["Genel Bilgiler", "Maaş Takibi"].includes(cardTab) && !(listing.reportingEnabled && ["Raporlar", "Ödeme Geçmişi"].includes(cardTab)) && (
                <div
                  role="tabpanel"
                  id={panelId}
                  aria-labelledby={`${panelId}-${hrCardTabs.indexOf(cardTab as (typeof hrCardTabs)[number])}`}
                >
                  <h3>{cardTab}</h3>
                  {listing.financeEnabled && cardTab !== "İlgili İşler" ? <EmployeeFinancePanel key={`${company}:${activity}:${selected}:${cardTab}`} company={company} activity={activity} employeeId={selected} employees={[detail.employee]} /> : <p>
                    Bu bölümün finans, iş bağlantısı veya rapor servisi henüz
                    bağlı değil. Bakiye ve hareketler bilinmiyor; sıfır kabul
                    edilmez. HR04–HR12 / HR-LEDGER01 kabulü bekleniyor.
                  </p>}
                </div>
              )}
            </div>
          )}
          {can("departments.manage") && (
            <details className="panel hr-panel">
              <summary>Departman yönetimi</summary>
              <form
                className="hr-fields"
                onSubmit={(e) => {
                  const f = fields(e);
                  void save("departments", {
                    legalEntityId: company,
                    activityId: null,
                    requestKey,
                    name: String(f.name),
                    active: true,
                    position: 0,
                  });
                }}
              >
                <label>
                  Yeni departman
                  <input name="name" required maxLength={200} />
                </label>
                <button disabled={busy}>Departman ekle</button>
              </form>
              {listing.departments.map((d) => (
                <form
                  className="hr-fields"
                  key={`${d.id}:${d.version}`}
                  onSubmit={(e) => {
                    const f = fields(e);
                    void save(`departments/${d.id}`, {
                      version: d.version,
                      data: {
                        legalEntityId: company,
                        activityId: null,
                        requestKey,
                        name: String(f.name),
                        position: d.position,
                        active: f.active === "on",
                      },
                    });
                  }}
                >
                  <label>
                    Departman
                    <input name="name" defaultValue={d.name} required />
                  </label>
                  <label>
                    <input
                      name="active"
                      type="checkbox"
                      defaultChecked={d.active}
                    />{" "}
                    Aktif
                  </label>
                  <button disabled={busy}>Güncelle</button>
                </form>
              ))}
            </details>
          )}
        </>
      ) : mode === "categories" ? (
        <>
          <div className="panel hr-panel">
            <h2>Kategori ağacı</h2>
            <p>
              Pasifleştirme tarihsel kayıtları silmez. Hassas kategori yeniden
              adlandırmayla genel kategoriye dönüşmez.
            </p>
            {categoryManage && sensitiveManage && (
              <button
                disabled={busy}
                onClick={() => void save("categories/seed", scope)}
              >
                Varsayılan kategorileri tamamla
              </button>
            )}
            <ul>
              {categories.map((c) => (
                <li key={c.id}>
                  {c.parentId
                    ? `${categories.find((p) => p.id === c.parentId)?.name ?? "Üst kategori"} / `
                    : ""}
                  {c.name} · {c.active ? "Aktif" : "Pasif"}
                  {c.sensitive ? " · Hassas" : ""}
                  {categoryManage && (
                    <button onClick={() => setCategory(c)}>Düzenle</button>
                  )}
                </li>
              ))}
            </ul>
          </div>
          {categoryManage && (
            <div className="panel hr-panel">
              <h2>{category ? "Kategori düzenle" : "Kategori ekle"}</h2>
              <form
                className="hr-fields"
                key={`${category?.id ?? "new"}:${requestKey}`}
                onSubmit={(e) => {
                  const f = fields(e);
                  const data = {
                    ...scope,
                    requestKey,
                    name: String(f.name),
                    parentId: String(f.parentId) || null,
                    position: Number(f.position),
                    active: f.active === "on",
                    sensitive: category?.sensitive || f.sensitive === "on",
                  };
                  void save(
                    category ? `categories/${category.id}` : "categories",
                    category ? { version: category.version, data } : data,
                  );
                }}
              >
                <label>
                  Ad
                  <input
                    name="name"
                    required
                    maxLength={200}
                    defaultValue={category?.name}
                  />
                </label>
                <label>
                  Üst kategori
                  <select
                    name="parentId"
                    defaultValue={category?.parentId ?? ""}
                  >
                    <option value="">Ana kategori</option>
                    {categories
                      .filter((c) => c.id !== category?.id && c.active)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Sıra
                  <input
                    name="position"
                    type="number"
                    min={0}
                    max={10000}
                    defaultValue={category?.position ?? 0}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={category?.active ?? true}
                  />{" "}
                  Aktif
                </label>
                {sensitiveManage && (
                  <label>
                    <input
                      type="checkbox"
                      name="sensitive"
                      defaultChecked={category?.sensitive ?? false}
                      disabled={category?.sensitive}
                    />{" "}
                    Hassas
                  </label>
                )}
                <button disabled={busy}>Kategoriyi kaydet</button>
                <button type="button" onClick={() => setCategory(null)}>
                  Yeni kategori
                </button>
              </form>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="panel hr-panel">
            <div className="hr-fields">
              <label>
                Kurum ara
                <input
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(0);
                  }}
                />
              </label>
              <label>
                Fatura türü
                <select
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    setPage(0);
                  }}
                >
                  <option value="">Tümü</option>
                  {categories.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Dönem
              <input
                type="month"
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <p>
              Taslaklar yalnızca belge metadatasıdır; ödeme ve bakiye
              oluşturmaz. Onay, TRY faturayı canonical gider defterine
              aktarır. Tedarikçi ödemesi ayrı olarak Ödemeler ekranından yapılır.
            </p>
            <div className="people-table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Tür</th>
                    <th>Kurum</th>
                    <th>Dönem</th>
                    <th>Tutar</th>
                    <th>Vade</th>
                    <th>Ödenen</th>
                    <th>Kalan</th>
                    <th>Durum</th>
                    <th>İşlem</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map((i) => (
                    <tr key={i.id}>
                      <td>{i.categoryName}</td>
                      <td>{i.provider}</td>
                      <td>
                        {i.serviceYear}/{i.serviceMonth}
                      </td>
                      <td>
                        {money(i.gross)} {i.currency}
                      </td>
                      <td>{date(i.dueOn)}</td>
                      <td>{money(i.paid)}</td>
                      <td>{money(i.outstanding)}</td>
                      <td>{invoiceStatus[i.status] ?? "Bilinmiyor"}</td>
                      <td>
                        {invoiceLifecycleEnabled &&
                          i.status === "DRAFT" &&
                          actions.includes("expenseInvoices.manage") && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  setApprovingInvoice(null);
                                  setEditingInvoice(i);
                                }}
                              >
                                Taslağı düzenle
                              </button>{" "}
                              {[
                                "finance.accounts",
                                "finance.approve",
                                "finance.payables",
                                "suppliers.view",
                              ].every((permission) =>
                                actions.includes(permission),
                              ) && (
                                <button
                                  type="button"
                                  disabled={
                                    busy ||
                                    i.currency !== "TRY" ||
                                    invoiceSuppliers.length === 0
                                  }
                                  onClick={() => {
                                    setEditingInvoice(null);
                                    setApprovingInvoice(i);
                                    setStepUpReady(false);
                                  }}
                                >
                                  Canonical deftere onayla
                                </button>
                              )}
                            </>
                          )}
                        {i.supplierId &&
                          onPaySupplier &&
                          ["UNPAID", "PARTIAL", "OVERDUE"].includes(
                            i.status,
                          ) && (
                            <button
                              type="button"
                              disabled={!actions.includes("finance.pay")}
                              onClick={() => onPaySupplier(i.supplierId!)}
                            >
                              Ödemeye git
                            </button>
                          )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <button disabled={!page} onClick={() => setPage((n) => n - 1)}>
              Önceki
            </button>{" "}
            Sayfa {page + 1}{" "}
            <button
              disabled={!invoiceHasMore}
              onClick={() => setPage((n) => n + 1)}
            >
              Sonraki
            </button>
          </div>
          <details
            className="panel hr-panel"
            open={editingInvoice !== null}
          >
            <summary>
              {editingInvoice ? "Fatura taslağını düzenle" : "Fatura taslağı ekle"}
            </summary>
            <form
              key={editingInvoice?.id ?? "new-invoice"}
              className="hr-fields"
              onSubmit={(e) => {
                const f = fields(e);
                const data = {
                  ...scope,
                  requestKey,
                  categoryId: String(f.categoryId),
                  provider: String(f.provider),
                  invoiceNumber: String(f.invoiceNumber) || null,
                  subscriberNo: String(f.subscriberNo),
                  installationNo: String(f.installationNo),
                  serviceYear: Number(f.period.toString().slice(0, 4)),
                  serviceMonth: Number(f.period.toString().slice(5, 7)),
                  issuedOn: String(f.issuedOn),
                  bookedOn: String(f.bookedOn),
                  dueOn: String(f.dueOn),
                  net: String(f.net),
                  vat: String(f.vat),
                  gross: String(f.gross),
                  currency: String(f.currency),
                  documentRef: String(f.documentRef),
                  description: String(f.description),
                  sourceExpenseId: null,
                };
                void save(
                  editingInvoice ? `invoices/${editingInvoice.id}` : "invoices",
                  editingInvoice
                    ? { version: editingInvoice.version, data }
                    : data,
                );
              }}
            >
              <label>
                Kategori
                <select
                  name="categoryId"
                  required
                  defaultValue={editingInvoice?.categoryId}
                >
                  {editingInvoice &&
                    !categories.some(
                      (c) => c.id === editingInvoice.categoryId,
                    ) && (
                      <option value={editingInvoice.categoryId}>
                        {editingInvoice.categoryName} · mevcut taslak
                      </option>
                    )}
                  {categories
                    .filter((c) => c.active)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              {[
                ["provider", "Kurum"],
                ["invoiceNumber", "Fatura no"],
                ["subscriberNo", "Abone no"],
                ["installationNo", "Tesisat no"],
                ["net", "Net tutar"],
                ["vat", "KDV"],
                ["gross", "Brüt tutar"],
                ["documentRef", "Belge referansı"],
                ["description", "Açıklama"],
                [
                  "sourceExpenseId",
                  "Mevcut gider kaydı kimliği (isteğe bağlı)",
                ],
              ].map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    required={["provider", "net", "vat", "gross"].includes(
                      name,
                    )}
                    maxLength={name === "description" ? 500 : 200}
                    defaultValue={
                      editingInvoice
                        ? String(
                            editingInvoice[
                              name as keyof Invoice
                            ] ?? "",
                          )
                        : undefined
                    }
                  />
                </label>
              ))}
              <label>
                Para birimi
                <select
                  name="currency"
                  defaultValue={editingInvoice?.currency ?? "TRY"}
                >
                  <option>TRY</option>
                  <option>USD</option>
                  <option>EUR</option>
                </select>
              </label>
              <label>
                Hizmet dönemi
                <input
                  type="month"
                  name="period"
                  required
                  defaultValue={
                    editingInvoice
                      ? `${editingInvoice.serviceYear}-${String(
                          editingInvoice.serviceMonth,
                        ).padStart(2, "0")}`
                      : period
                  }
                />
              </label>
              {[
                ["issuedOn", "Fatura tarihi"],
                ["bookedOn", "Kayıt tarihi"],
                ["dueOn", "Vade tarihi"],
              ].map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    type="date"
                    required
                    defaultValue={
                      editingInvoice
                        ? date(editingInvoice[name as "issuedOn" | "bookedOn" | "dueOn"])
                        : undefined
                    }
                  />
                </label>
              ))}
              <button disabled={busy || categories.length === 0}>
                {editingInvoice ? "Taslağı kaydet" : "Fatura taslağını kaydet"}
              </button>
              {editingInvoice && (
                <button
                  type="button"
                  onClick={() => setEditingInvoice(null)}
                >
                  Düzenlemeyi iptal et
                </button>
              )}
            </form>
          </details>
          {approvingInvoice && (
            <section className="panel hr-panel" aria-label="Fatura onayı">
              <h3>Fatura onayı · {approvingInvoice.provider}</h3>
              {approvingInvoice.currency !== "TRY" ? (
                <p>TRY dışı faturalar bu yerel K4 akışında desteklenmiyor.</p>
              ) : (
                <>
                  <p>
                    Bu işlem faturayı bir kez canonical K4 tedarikçi borcu
                    olarak kaydeder. Tutar: {money(approvingInvoice.gross)} TRY.
                    Sonraki ödeme yalnız Ödemeler ekranındaki PAY akışından
                    yapılmalıdır.
                  </p>
                  <StepUpVerification
                    onVerified={() => setStepUpReady(true)}
                    returnLabel="Fatura onayına dön"
                  />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void save(`invoices/${approvingInvoice.id}/approve`, {
                        ...scope,
                        version: approvingInvoice.version,
                        payment: "CREDIT",
                        supplierId: String(f.get("supplierId")) || null,
                        fundAccountId: null,
                      });
                    }}
                  >
                    <label>
                      Tedarikçi
                      <select name="supplierId" required>
                        <option value="">Tedarikçi seçin</option>
                        {invoiceSuppliers.map((supplier) => (
                          <option key={supplier.id} value={supplier.id}>
                            {supplier.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {supplierListUnavailable && (
                      <p role="alert">
                        Tedarikçi listesi yetkili olarak yüklenemedi; onay
                        yapılamaz.
                      </p>
                    )}
                    <button
                      disabled={
                        busy ||
                        !stepUpReady ||
                        supplierListUnavailable ||
                        invoiceSuppliers.length === 0
                      }
                    >
                      Canonical tedarikçi borcunu oluştur
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setApprovingInvoice(null);
                        setStepUpReady(false);
                      }}
                    >
                      İptal
                    </button>
                  </form>
                </>
              )}
            </section>
          )}
        </>
      )}
    </section>
  );
}
