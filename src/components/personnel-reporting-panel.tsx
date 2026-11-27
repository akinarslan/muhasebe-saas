"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import { financeToday, financeMoney } from "@/lib/cloud/finance-ui";
import {
  periodStatusLabels,
  personnelAccountLabels,
  personnelAccounts,
  type PersonnelReportDocument,
  type PersonnelReportQuery,
  type ReportCellType,
} from "@/lib/employee-finance-report";
import type { buildPersonnelReport } from "@/server/cloud/business/personnel-reporting";
import { EmployeeFinancePanel } from "./employee-finance-panel";
import type { EmployeeFinanceCommand } from "@/lib/employee-finance-contracts";
import { StepUpVerification } from "./step-up-verification";

type Bundle = Omit<ReturnType<typeof buildPersonnelReport>, "periods"> & {
  periods: (ReturnType<typeof buildPersonnelReport>["periods"][number] & {
    permissions?: string[];
  })[];
  hasMore?: boolean;
  periodTotals?: Record<string, string>;
};
type Person = { id: string; name: string };
export function PersonnelReportingPanel({
  company,
  activity,
  employees,
  employeeId = "",
  initialReport = "periods",
  onOpenEmployee,
  departments = [],
}: {
  company: string;
  activity: string;
  employees: Person[];
  departments?: Person[];
  employeeId?: string;
  initialReport?: PersonnelReportQuery["report"];
  onOpenEmployee?: (id: string) => void;
}) {
  const today = financeToday();
  const [year, setYear] = useState(today.slice(0, 4)),
    [month, setMonth] = useState(today.slice(5, 7)),
    [report, setReport] = useState(initialReport),
    [person, setPerson] = useState(employeeId),
    [department, setDepartment] = useState(""),
    [account, setAccount] = useState(""),
    [kind, setKind] = useState(""),
    [fund, setFund] = useState(""),
    [category, setCategory] = useState(""),
    [sale, setSale] = useState(""),
    [period, setPeriod] = useState(""),
    [status, setStatus] = useState("all"),
    [overdue, setOverdue] = useState(false),
    [page, setPage] = useState(0),
    [revision, setRevision] = useState(0);
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`),
    [through, setThrough] = useState(`${today.slice(0, 4)}-12-31`);
  const [bundle, setBundle] = useState<Bundle | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [permissions, setPermissions] = useState<string[]>([]),
    [preview, setPreview] = useState<string | null>(null);
  const [operation, setOperation] = useState<{
    employeeId: string;
    preset: Partial<EmployeeFinanceCommand>;
    nonce: number;
  } | null>(null);
  const exportController = useRef<AbortController | null>(null),
    previewRef = useRef<string | null>(null);
  const query = useCallback(
    () =>
      new URLSearchParams({
        company,
        activity,
        report,
        year,
        month,
        from,
        through,
        employee: person,
        department,
        account,
        kind,
        fund,
        category,
        sale,
        period,
        status,
        overdue: String(overdue),
        page: String(page),
      }),
    [
      company,
      activity,
      report,
      year,
      month,
      from,
      through,
      person,
      department,
      account,
      kind,
      fund,
      category,
      sale,
      period,
      status,
      overdue,
      page,
    ],
  );
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/cloud/workspace/employee-finance/capabilities?${new URLSearchParams({ company, activity, employee: person })}`,
      { signal: controller.signal, cache: "no-store" },
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error ?? "FORBIDDEN");
        if (!controller.signal.aborted) setPermissions(data.permissions);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setPermissions([]);
          setBundle(null);
          setPreview(null);
          setError(e.message);
        }
      });
    return () => controller.abort();
  }, [company, activity, person, revision]);
  useEffect(() => {
    if(report==='statement' && !query().get('employee'))return;
    const controller = new AbortController();
    exportController.current?.abort();
    fetch(
      `/api/cloud/workspace/employee-finance/${report === "annual" ? "annual" : report === "periods" || report === "salary" ? "periods" : "statement"}?${query()}`,
      {
        signal: controller.signal,
        cache: "no-store",
        credentials: "same-origin",
      },
    )
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error ?? "Rapor alınamadı");
        if (!controller.signal.aborted) {
          setBundle(data);
          setError("");
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setBundle(null);
          setOperation(null);
          setPreview(null);
          setError(e.message);
        }
      });
    return () => {
      controller.abort();
      exportController.current?.abort();
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
    };
  }, [query, report, revision]);
  useEffect(() => {
    const refresh = () => {
      exportController.current?.abort();
      setBusy(false);
      setBundle(null);
      setOperation(null);
      setPreview(null);
      if (previewRef.current) {
        URL.revokeObjectURL(previewRef.current);
        previewRef.current = null;
      }
      setRevision((n) => n + 1);
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const invalidate = () => {
    exportController.current?.abort();
    setBusy(false);
    setBundle(null);
    setPage(0);
    setOperation(null);
    setPreview(null);
    if (previewRef.current) {
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = null;
    }
  };
  const handleExport = async (format: "pdf" | "xlsx" | "csv") => {
    exportController.current?.abort();
    const controller = new AbortController();
    exportController.current = controller;
    setBusy(true);
    setError("");
    try {
      const params = query();
      params.set("format", format);
      const response = await fetch(
        `/api/cloud/workspace/employee-finance/download?${params}`,
        {
          signal: controller.signal,
          cache: "no-store",
          credentials: "same-origin",
        },
      );
      if (!response.ok) {
        const data = await response.json();
        throw Error(data.error ?? "Export reddedildi");
      }
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(blob);
      if (format === "pdf") {
        if (previewRef.current) URL.revokeObjectURL(previewRef.current);
        previewRef.current = url;
        setPreview(url);
      } else {
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = `PUSULA-HR-${report}-${year}.${format}`;
        anchor.click();
        URL.revokeObjectURL(url);
      }
    } catch (e) {
      if (!controller.signal.aborted) {
        invalidate();
        setError(e instanceof Error ? e.message : "Export reddedildi");
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const change = (setter: (value: string) => void, value: string) => {
    invalidate();
    setter(value);
  };
  const handleSelectOperation = (
    action: EmployeeFinanceCommand["action"],
    row: Bundle["periods"][number],
  ) => {
    const target = row.accrualId;
    setOperation(previous => ({
      employeeId: row.employeeId,
      nonce: (previous?.nonce ?? 0) + 1,
      preset: {
        action,
        ...(action === "ACCRUE"
          ? {
              year: Number(year),
              month: Number(month),
              amount: row.tariff ?? undefined,
              bookedOn: `${year}-${month}-${String(new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate()).padStart(2, "0")}`,
            }
          : {
              targetId: target,
              ...(action === "PAY" ? { amount: row.remaining } : {}),
            }),
      },
    }));
  };
  const value = (v: string | null, type: ReportCellType) =>
    v === null || v === ""
      ? "Belirtilmedi"
      : type === "money"
        ? financeMoney(v)
        : v;
  const periodActions = [
    ["ACCRUE", "Tahakkuk", "payroll.accrue"],
    ["BONUS", "Prim", "payroll.adjust"],
    ["OVERTIME", "Fazla mesai", "payroll.adjust"],
    ["EXTRA", "Ek kazanç", "payroll.adjust"],
    ["OFFSET", "Avans mahsup", "employeeAdvance.offset"],
    ["PAY", "Maaş öde", "payroll.pay"],
    ["ADJUST_DOWN", "Düzeltme", "payroll.adjust"],
    ["REVERSE", "Ters kayıt", "payroll.reverse"],
  ] as const;
  const documentData: PersonnelReportDocument | undefined = bundle?.document;
  const chartMaximum=Math.max(1,...(bundle?.annual?.rows??[]).map(row=>Math.abs(Number(row.expense))));
  return (
    <section
      className="personnel-reporting-panel hr-workspace"
      aria-label="Personel dönem ve raporlar"
    >
      <h2>Maaş dönemleri ve personel raporları</h2>
      <p>
        Gerçek canonical ledger · TRY · Tarihler Europe/Istanbul iş günü
        sınırlarıdır. Hazırlık önizlemesi kayıt oluşturmaz; kıst maaş otomatik
        hesaplanmaz.
      </p>
      <div className="hr-fields">
        <label>
          Rapor türü
          <select
            aria-label="Rapor türü"
            value={report}
            onChange={(e) => {
              change((v) => setReport(v as typeof report), e.target.value);
              setStatus("all");
              setOverdue(false);
            }}
          >
            <option value="periods">Maaş dönem özeti / hazırlık</option>
            <option value="salary">Açık maaş borçları</option>
            <option value="advance">Açık avanslar ve hareketler</option>
            <option value="work">İş paraları ve hareketler</option>
            <option value="reimbursement">Personel masraf alacakları</option>
            <option value="statement">Personel hesap ekstresi</option>
            <option value="annual">Aylık / yıllık özet</option>
          </select>
        </label>
        <label>
          Rapor yılı
          <input
            type="number"
            min="2000"
            max="2200"
            value={year}
            onChange={(e) => {
              change(setYear, e.target.value);
              setFrom(`${e.target.value}-01-01`);
              setThrough(`${e.target.value}-12-31`);
            }}
          />
        </label>
        <label>
          Maaş ayı
          <select
            aria-label="Maaş ayı"
            value={month}
            onChange={(e) => change(setMonth, e.target.value)}
          >
            {Array.from({ length: 12 }, (_, i) =>
              String(i + 1).padStart(2, "0"),
            ).map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
        <label>
          Rapor personeli
          <select
            aria-label="Rapor personeli"
            value={person}
            disabled={!!employeeId}
            onChange={(e) => change(setPerson, e.target.value)}
          >
            <option value="">Yetkili personeller</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
            {person && !employees.some((e) => e.id === person) && (
              <option value={person}>Seçilen personel</option>
            )}
          </select>
        </label>
        <label>
          Başlangıç
          <input
            type="date"
            value={from}
            onChange={(e) => change(setFrom, e.target.value)}
          />
        </label>
        <label>
          Hesaplama tarihi / bitiş
          <input
            type="date"
            value={through}
            onChange={(e) => change(setThrough, e.target.value)}
          />
        </label>
        <label>
          Dönem durumu
          <select
            aria-label="Dönem durumu"
            value={status}
            disabled={report === "annual"}
            onChange={(e) => change(setStatus, e.target.value)}
          >
            <option value="all">Tümü</option>
            {Object.entries(
              ["periods", "salary"].includes(report)
                ? periodStatusLabels
                : { open: "Açık", closed: "Kapalı" },
            ).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={overdue}
            disabled={!["periods", "salary"].includes(report)}
            onChange={(e) => {
              invalidate();
              setOverdue(e.target.checked);
            }}
          />
          Yalnız vadesi geçen
        </label>
      </div>
      <details>
        <summary>Ekstre ve rapor filtreleri</summary>
        <div className="hr-fields">
          <label>
            Departman
            <select
              aria-label="Rapor departmanı"
              value={department}
              onChange={(e) => change(setDepartment, e.target.value)}
            >
              <option value="">Yetkili departmanlar</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Hesap sınıfı
            <select
              aria-label="Hesap sınıfı"
              value={account}
              onChange={(e) => change(setAccount, e.target.value)}
            >
              <option value="">Ayrı hesap sınıfları</option>
              {personnelAccounts.map((a) => (
                <option value={a} key={a}>
                  {personnelAccountLabels[a]}
                </option>
              ))}
            </select>
          </label>
          <label>
            İşlem türü
            <input
              value={kind}
              placeholder="PAY / OFFSET / ..."
              onChange={(e) => change(setKind, e.target.value.toUpperCase())}
            />
          </label>
          <label>
            Maaş dönemi
            <input
              type="month"
              value={period}
              onChange={(e) => change(setPeriod, e.target.value)}
            />
          </label>
          <label>
            Fon kimliği
            <input
              value={fund}
              onChange={(e) => change(setFund, e.target.value)}
            />
          </label>
          <label>
            Gider kategorisi kimliği
            <input
              value={category}
              onChange={(e) => change(setCategory, e.target.value)}
            />
          </label>
          <label>
            Satış referansı
            <input
              value={sale}
              onChange={(e) => change(setSale, e.target.value)}
            />
          </label>
        </div>
      </details>
      <div className="hr-actions">
        <button
          onClick={() => {
            invalidate();
            setRevision((n) => n + 1);
          }}
        >
          Raporu yenile
        </button>
        {permissions.includes("employeeFinance.reports.export") && <>
          <button disabled={busy || !bundle} onClick={()=>void handleExport("pdf")}>PDF indir / önizle</button>
          <button disabled={busy || !bundle} onClick={()=>void handleExport("xlsx")}>Excel XLSX indir</button>
          <button disabled={busy || !bundle} onClick={()=>void handleExport("csv")}>CSV indir</button>
        </>}
      </div>
      {error && (
        <p role="alert">
          {error === "PERSONNEL_FINANCE_SCOPE_REQUIRED"
            ? "Bu toplam yetki nedeniyle güvenli biçimde sunulamıyor."
            : error}
        </p>
      )}
      {error === "STEP_UP_REQUIRED" && (
        <StepUpVerification
          onVerified={() => {
            setError("");
            setRevision((n) => n + 1);
          }}
          returnLabel="Rapora dön"
        />
      )}
      {!bundle && !error && <p role="status">{report==='statement'&&!person?'Hesap ekstresi için personel seçin.':'Yetkili rapor hesaplanıyor…'}</p>}
      {documentData && (
        <>
          <p>
            {documentData.scope} · {documentData.from} / {documentData.through}{" "}
            · {documentData.generatedAt}
          </p>
          <p>{documentData.notice}</p>
          {bundle?.annual && (
            <figure aria-label="Yetkili aylık personel giderleri">
              <figcaption>Aylık ilgili gider (TRY)</figcaption>
              {bundle.annual.rows.map((row) => (
                <div key={row.month}>
                  <span>
                    {row.month}. ay{" "}
                    <svg width="200" height="16" viewBox="0 0 200 16" aria-hidden="true" style={{maxWidth:'45%'}}>
                      <line x1="100" y1="0" x2="100" y2="16" stroke="currentColor"/>
                      <rect x={Number(row.expense)<0?100-Math.abs(Number(row.expense))/chartMaximum*95:100} y="3" width={Math.abs(Number(row.expense))/chartMaximum*95} height="10" fill="currentColor"/>
                    </svg>{" "}
                    {financeMoney(row.expense)}
                  </span>
                </div>
              ))}
              <p>
                Sıfır çizgisinin solu negatif düzeltme, sağı pozitif giderdir.
                Kesin tutarlar yanındaki değerlerde ve tabloda korunur.
              </p>
            </figure>
          )}
          {!!bundle?.periods.length && (
            <>
              <dl className="personnel-period-totals">
                {[
                  ["netAccrual", "Net tahakkuk"],
                  ["paid", "Gerçek ödeme"],
                  ["offset", "Avans mahsubu"],
                  ["remaining", "Kalan borç"],
                ].map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>
                      {financeMoney(
                        bundle.periodTotals?.[key] ??
                          bundle.periods
                            .reduce(
                              (n, row) =>
                                n.plus(
                                  String(row[key as keyof typeof row] ?? "0"),
                                ),
                              new Decimal(0),
                            )
                            .toFixed(2),
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="people-table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Personel</th>
                      <th>Durum / hazırlık</th>
                      <th>İşlemler</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.periods.map((row) => (
                      <tr key={row.employeeId}>
                        <td>
                          <button
                            onClick={() => {
                              if (onOpenEmployee)
                                onOpenEmployee(row.employeeId);
                              else change(setPerson, row.employeeId);
                            }}
                          >
                            {row.employeeNumber} · {row.name}
                          </button>
                        </td>
                        <td>
                          {periodStatusLabels[row.status]}
                          {!row.eligibleForAccrual && !row.accrualId && (
                            <p>
                              Aktif çalışma dönemi dışında; tahakkuk hazırlığına
                              uygun değil.
                            </p>
                          )}
                          {row.partialEmployment && (
                            <p>
                              Kısmi çalışma ayı: tutar yetkili kullanıcı
                              tarafından onaylanır.
                            </p>
                          )}
                          {!row.tariff && !row.accrualId && (
                            <p>Geçerli dönem tarifesi eksik.</p>
                          )}
                        </td>
                        <td>
                          <div className="hr-actions">
                            {periodActions
                              .filter(
                                ([action, , permission]) =>
                                  (row.permissions ?? permissions).includes(
                                    permission,
                                  ) &&
                                  (action === "ACCRUE"
                                    ? !row.accrualId &&
                                      row.tariff &&
                                      row.eligibleForAccrual
                                    : !!row.accrualId),
                              )
                              .map(([action, label]) => (
                                <button
                                  key={action}
                                  onClick={() => handleSelectOperation(action, row)}
                                >
                                  {label}
                                </button>
                              ))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          {documentData.sheets.map((sheet) => (
            <section key={sheet.name}>
              <h3>{sheet.name}</h3>
              <div className="people-table-scroll">
                <table>
                  <thead>
                    <tr>
                      {sheet.columns.map((c) => (
                        <th key={c.key}>{c.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.map((row, i) => (
                      <tr key={i}>
                        {sheet.columns.map((c) => (
                          <td key={c.key}>
                            {value(row[c.key] ?? null, c.type)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
          <div className="hr-actions">
            <button
              disabled={page === 0}
              onClick={() => {
                invalidate();
                setPage(page - 1);
              }}
            >
              Önceki rapor sayfası
            </button>
            <span>{page + 1}</span>
            <button
              disabled={!bundle?.hasMore}
              onClick={() => {
                invalidate();
                setPage(page + 1);
              }}
            >
              Sonraki rapor sayfası
            </button>
          </div>
        </>
      )}
      {operation && (
        <section aria-label="Dönem ekonomik işlemi">
          <h3>Seçilen dönem için onaylı işlem</h3>
          <button onClick={() => setOperation(null)}>
            İşlem formunu kapat
          </button>
          <EmployeeFinancePanel
            key={`${operation.employeeId}:${operation.nonce}`}
            company={company}
            activity={activity}
            employees={employees}
            employeeId={operation.employeeId}
            preset={operation.preset}
            dateRange={{ from: `${year}-${month}-01`, through }}
            onSaved={() => {
              setOperation(null);
              setBundle(null);
              setRevision((n) => n + 1);
            }}
          />
        </section>
      )}
      {preview && (
        <section aria-label="Yetkili PDF önizleme">
          <h3>PDF önizleme</h3>
          <a href={preview} download={`PUSULA-HR-${report}.pdf`}>
            PDF dosyasını kaydet
          </a>
          <button
            onClick={() => {
              if (previewRef.current) URL.revokeObjectURL(previewRef.current);
              previewRef.current = null;
              setPreview(null);
            }}
          >
            Önizlemeyi kapat
          </button>
          <iframe
            title="Personel raporu PDF"
            src={preview}
            style={{ width: "100%", height: "70vh", border: 0 }}
          />
        </section>
      )}
    </section>
  );
}
