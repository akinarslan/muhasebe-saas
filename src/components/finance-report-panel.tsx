"use client";
import { useEffect, useState, useRef } from "react";
import { Button } from "./ui/button";
import { StepUpVerification } from "./step-up-verification";
import { useScopedFetch } from "./use-scoped-fetch";
import {
  financeToday,
  type FinanceEntry as Entry,
} from "@/lib/cloud/finance-ui";
import type { buildFinanceReport, FinanceRow } from "@/lib/finance-reports";
type Bundle = ReturnType<typeof buildFinanceReport> & {
  needsAccount?: boolean;
};
type Props = {
  company: string;
  activity: string;
  principal: string;
  actions: string[];
  view: string;
  partyId?: string;
  revision: number;
  open: (e: Entry) => void;
};
export function FinanceReportPanel({
  company,
  activity,
  principal,
  actions,
  view,
  partyId,
  revision,
  open,
}: Props) {
  const party = view === "payables" || view === "pay" ? "SUPPLIER" : "CUSTOMER";
  const initialReport =
    view === "statement"
      ? "statement"
      : view === "collect" || view === "pay"
        ? "history"
        : "obligations";
  const [query, setQuery] = useState<Record<string, string>>({
    party,
    report: initialReport,
    from: `${financeToday().slice(0, 4)}-01-01`,
    through: financeToday(),
    ...(partyId ? { partyId } : {}),
  });
  const [page, setPage] = useState(0),
    [refresh, setRefresh] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: Bundle } | null>(
      null,
    ),
    [error, setError] = useState("");
  const [busy, setBusy] = useState(false),
    [preview, setPreview] = useState<string | null>(null),
    [reversal, setReversal] = useState<FinanceRow | null>(null);
  const scopeKey = [principal, company, activity, actions.join(",")].join(":");
  const currentScope = useRef(scopeKey),
    live = useRef(true);
  useEffect(() => {
    live.current = true;
    currentScope.current = scopeKey;
    return () => {
      live.current = false;
    };
  }, [scopeKey]);
  const fetchScoped = useScopedFetch(scopeKey);
  const params = new URLSearchParams({
    ...query,
    page: String(page),
    company,
    ...(activity ? { activity } : {}),
  }).toString();
  const key = [scopeKey, revision, refresh, params].join(":");
  const currentReport = useRef(key);
  useEffect(() => {
    currentReport.current = key;
  }, [key]);
  useEffect(() => {
    let active = true;
    void fetchScoped(`/api/cloud/workspace/finance/reports/view?${params}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok)
          throw Error(result.error ?? "FINANCE_REPORT_REJECTED");
        if (active) {
          setLoaded({ key, data: result });
          setError("");
        }
      })
      .catch((e) => {
        if (active) {
          setLoaded(null);
          setPreview(null);
          setReversal(null);
          setError(e instanceof Error ? e.message : "FINANCE_REPORT_REJECTED");
        }
      });
    return () => {
      active = false;
    };
  }, [key, params, fetchScoped]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const data = loaded?.key === key ? loaded.data : null;
  const change = (next: Record<string, string>) => {
    setQuery({ ...query, ...next });
    setPage(0);
    setReversal(null);
    setPreview(null);
    setRefresh((n) => n + 1);
  };
  const download = async (format: string) => {
    const requestedScope = scopeKey;
    const requestedReport = key;
    setBusy(true);
    setError("");
    try {
      const response = await fetchScoped(
        `/api/cloud/workspace/finance/reports/download?${params}&format=${format}`,
        { cache: "no-store" },
      );
      if (!response.ok) {
        const e = await response.json();
        if (
          live.current &&
          currentScope.current === requestedScope &&
          currentReport.current === requestedReport &&
          [401, 403].includes(response.status) &&
          e.error !== "STEP_UP_REQUIRED"
        ) {
          setLoaded(null);
          setReversal(null);
        }
        throw Error(e.error ?? "EXPORT_REJECTED");
      }
      const blob = await response.blob();
      if (
        !live.current ||
        currentScope.current !== requestedScope ||
        currentReport.current !== requestedReport
      )
        return;
      const url = URL.createObjectURL(blob);
      if (format === "pdf") setPreview(url);
      const a = document.createElement("a");
      a.href = url;
      a.download = `PUSULA-${query.party}-${query.report}.${format}`;
      a.click();
      if (format !== "pdf") URL.revokeObjectURL(url);
    } catch (e) {
      if (
        !live.current ||
        currentScope.current !== requestedScope ||
        currentReport.current !== requestedReport
      )
        return;
      setPreview(null);
      setError(e instanceof Error ? e.message : "EXPORT_REJECTED");
    } finally {
      if (live.current && currentScope.current === requestedScope)
        setBusy(false);
    }
  };
  const compose = (id?: string) =>
    open({
      view: query.party === "CUSTOMER" ? "collect" : "pay",
      compose: true,
      partyId: id ?? query.partyId,
    });
  return (
    <section className="finance-report-panel" aria-label="Cari finans raporu">
      <nav className="finance-navigation" aria-label="Cari finans görünümleri">
        {[
          ["obligations", "Açık borç / alacaklar"],
          ["history", "İşlem geçmişi"],
          ["card", "Cari hesap kartı"],
          ["statement", "Hesap ekstresi"],
        ].map(([report, label]) => (
          <Button
            key={report}
            variant={query.report === report ? "default" : "outline"}
            onClick={() => change({ report })}
          >
            {label}
          </Button>
        ))}
      </nav>
      <form
        className="finance-form"
        aria-label="Cari finans filtreleri"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const next = Object.fromEntries(
            [...form].map(([k, v]) => [k, String(v)]),
          );
          if (next.party !== query.party) {
            next.account = "";
            next.partyId = "";
          }
          change(next);
        }}
      >
        <label>
          Cari türü
          <select name="party" defaultValue={query.party}>
            <option value="CUSTOMER">Müşteri</option>
            <option
              value="SUPPLIER"
              disabled={!actions.includes("finance.payables")}
            >
              Tedarikçi
            </option>
          </select>
        </label>
        <label>
          Cari hesap
          <select
            name="account"
            defaultValue={query.account ?? ""}
            key={query.account ?? "all"}
          >
            <option value="">Hesap seçin / tümü</option>
            {data?.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </select>
        </label>
        <label>
          Başlangıç
          <input name="from" type="date" defaultValue={query.from} required />
        </label>
        <label>
          Bitiş / hesaplama tarihi
          <input
            name="through"
            type="date"
            defaultValue={query.through}
            required
          />
        </label>
        <label>
          Ad, cari no veya belge
          <input
            name="search"
            defaultValue={query.search ?? ""}
            maxLength={200}
          />
        </label>
        <label>
          Segment
          <input
            name="segment"
            defaultValue={query.segment ?? ""}
            list="finance-segments"
          />
          <datalist id="finance-segments">
            <option>Resmî kurum</option>
            <option>Reklamcı</option>
            <option>Mağaza-İşyeri</option>
          </datalist>
        </label>
        <label>
          İl
          <input name="city" defaultValue={query.city ?? ""} />
        </label>
        <label>
          İlçe
          <input name="district" defaultValue={query.district ?? ""} />
        </label>
        <label>
          Vade başlangıcı
          <input name="dueFrom" type="date" />
        </label>
        <label>
          Vade bitişi
          <input name="dueThrough" type="date" />
        </label>
        <label>
          Durum
          <select name="status" defaultValue="ALL">
            <option value="ALL">Tümü</option>
            <option value="OPEN">Açık</option>
            <option value="CLOSED">Kapalı</option>
            <option value="OVERDUE">Vadesi geçmiş</option>
            <option value="REVERSED">Ters kayıt</option>
          </select>
        </label>
        <label>
          Para birimi
          <select name="currency">
            <option value="">Tümü</option>
            <option>TRY</option>
            <option>USD</option>
            <option>EUR</option>
          </select>
        </label>
        <label>
          Kaynak
          <select name="source">
            <option value="">Tümü</option>
            <option value="SALE">Onaylı satış</option>
            <option value="DEBT">Borç belgesi</option>
            <option value="EXPENSE">Gider</option>
          </select>
        </label>
        <label>
          Yöntem
          <select name="method">
            <option value="">Tümü</option>
            <option value="CASH">Nakit</option>
            <option value="BANK">Havale / EFT</option>
            <option value="CARD">Kart / mevcut POS</option>
          </select>
        </label>
        <label>
          İşlem türü
          <select name="kind">
            <option value="">Tümü</option>
            <option value="SALE">Onaylı satış</option>
            <option value="DEBT">Borç belgesi</option>
            <option value="EXPENSE">Gider kaynağı</option>
            <option value="COLLECT">Tahsilat</option>
            <option value="PAY">Ödeme</option>
            <option value="REVERSE">Ters kayıt</option>
            <option value="OPENING">Açılış</option>
          </select>
        </label>
        <label>
          Fon
          <select name="fund">
            <option value="">Tümü</option>
            {data?.fundOptions?.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          En az tutar
          <input name="minimum" inputMode="decimal" />
        </label>
        <label>
          En çok tutar
          <input name="maximum" inputMode="decimal" />
        </label>
        <Button type="submit" disabled={busy}>
          Filtreleri uygula
        </Button>
      </form>
      <p>
        Ekstre ve cari kart için tek hesap seçin. Cari no, mevcut müşteri kayıt
        numarasıdır; tedarikçide kalıcı kayıt kimliği kullanılır. USD/EUR
        ekonomik işlemleri, mail order, çek/senet ve avanslar henüz
        desteklenmiyor.
      </p>
      {query.party === "SUPPLIER" &&
        actions.includes("finance.approve") &&
        actions.includes("finance.payables") && (
          <Button
            variant="outline"
            onClick={() => open({ view: "payables", compose: true })}
          >
            Borç belgesi kaydet
          </Button>
        )}
      {error && (
        <p role="alert">
          {(
            {
              STEP_UP_REQUIRED:
                "Dosya/işlem için parola ve TOTP doğrulamasını yenileyin.",
              FORBIDDEN: "Bu rapor veya işlem için yetkiniz yok.",
              FINANCE_REPORT_COMPLETE_SCOPE_REQUIRED:
                "Seçilen kapsamın tamamı için yetki gerekiyor; eksik toplam gösterilmedi.",
              PERSONNEL_FINANCE_SCOPE_REQUIRED:
                "Bu kapsamın hassas personel hareketleri için yetkiniz yeterli değil; eksik toplam gösterilmedi.",
              PERSONNEL_FINANCE_REVIEW_REQUIRED:
                "Personel içeren bu kapsam genel cari raporda güvenle sunulamıyor.",
              ACCOUNT_REQUIRED: "Ekstre için tek cari hesap seçin.",
              ACCOUNT_NOT_FOUND: "Seçilen cari hesap bu kapsamda bulunamadı.",
              ACCOUNTING_CLOUD_REVIEW_REQUIRED:
                "Bu ortamda finans henüz kullanıma açılmadı.",
              RESULT_LIMIT_SELECT_ACCOUNT:
                "Rapor güvenli okuma sınırını aşıyor. Tek cari hesap veya daha erken hesaplama tarihi seçin.",
              RESULT_LIMIT_NARROW_FILTER:
                "Daha dar bir cari hesap kapsamı seçin.",
              REPORT_EXPORT_LIMIT_NARROW_FILTER:
                "Dosya sınırı 2.000 satırdır; filtrelerle kapsamı daraltın.",
              XLSX_PRECISION_LIMIT:
                "Tutar Excel'in sayısal hassasiyet sınırını aşıyor. CSV veya PDF kullanın.",
              PDF_ROW_TOO_LARGE:
                "Uzun bir alan A4 tablosuna sığmıyor. Daha dar rapor veya CSV kullanın.",
              INVALID_INPUT: "Tarih, tutar ve filtre değerlerini kontrol edin.",
            } as Record<string, string>
          )[error] ??
            "Rapor hazırlanamadı. Filtreleri ve erişim yetkinizi kontrol edin."}
        </p>
      )}
      {!data && !error && <p role="status">Cari rapor yükleniyor…</p>}
      {data?.needsAccount && (
        <p role="status">
          Ekstre için yukarıdan cari hesap seçip filtreleri uygulayın. Henüz
          hesap bakiyesi hesaplanmadı.
        </p>
      )}
      {data && !data.needsAccount && (
        <>
          <h4>{data.document.title}</h4>
          <p className="finance-report-company">{data.document.company}</p>
          <p>{data.document.notice}</p>
          <p>
            Filtrelenmiş: {data.total} kayıt · Genel tarih/kapsam:{" "}
            {data.generalCount} kayıt · Sayfa {page + 1}
          </p>
          {query.report === "statement" ? (
            <p>
              Açılış: {data.opening} · Sayfaya taşınan bakiye: {data.carried} ·
              Dönem borç: {data.debit} · Dönem alacak: {data.credit} · Kapanış:{" "}
              {data.closing}
            </p>
          ) : (
            <div className="finance-summary">
              {data.filteredTotals.map((t) => (
                <div key={t.currency}>
                  <strong>{t.currency}</strong>
                  <p>
                    Geçerli ilk tutar: {t.gross} · Kapanan: {t.settled} · Açık:{" "}
                    {t.outstanding} · Gecikmiş: {t.overdue} · Ters kaynak:{" "}
                    {t.canceled} · İşlem tutarı: {t.amount}
                  </p>
                  <p>
                    Genel açık:{" "}
                    {data.generalTotals.find((g) => g.currency === t.currency)
                      ?.outstanding ?? "0.00"}
                  </p>
                </div>
              ))}
            </div>
          )}
          {query.report === "card" && (
            <>
              <p>
                Son satış / borç: {data.card.lastSource ?? "Yok"} · Son tahsilat
                / ödeme: {data.card.lastSettlement ?? "Yok"}
              </p>
              <nav
                className="finance-navigation"
                aria-label="Cari kart sekmeleri"
              >
                <Button
                  onClick={() =>
                    change({ report: "obligations", status: "OPEN" })
                  }
                >
                  {query.party === "CUSTOMER"
                    ? "Açık alacaklar"
                    : "Açık borçlar"}
                </Button>
                <Button
                  onClick={() =>
                    change({ report: "obligations", status: "ALL" })
                  }
                >
                  {query.party === "CUSTOMER"
                    ? "Satış kaynakları"
                    : "Borç kaynakları"}
                </Button>
                <Button
                  onClick={() => change({ report: "history", status: "ALL" })}
                >
                  {query.party === "CUSTOMER" ? "Tahsilatlar" : "Ödemeler"}
                </Button>
                <Button
                  onClick={() => change({ report: "statement", status: "ALL" })}
                >
                  Cari ekstre
                </Button>
              </nav>
              <details>
                <summary>
                  İlgili belgeler · bu sayfadaki kaynak referansları
                </summary>
                <ul>
                  {data.rows.map((r) => (
                    <li key={r.id ?? ""}>
                      {r.bookedOn}: {r.reference}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          )}
          <div className="table-scroll" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  {data.columns.map((c) => (
                    <th key={c.key}>{c.label}</th>
                  ))}
                  <th>İşlemler</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.id ?? ""}>
                    {data.columns.map((c) => (
                      <td key={c.key}>{row[c.key] ?? "—"}</td>
                    ))}
                    <td>
                      {row.accountId && (
                        <>
                          <Button
                            variant="outline"
                            onClick={() =>
                              change({
                                account: row.accountId!,
                                report: "card",
                              })
                            }
                          >
                            Cari kart
                          </Button>
                          <Button
                            variant="outline"
                            onClick={() =>
                              change({
                                account: row.accountId!,
                                report: "statement",
                              })
                            }
                          >
                            Ekstre aç
                          </Button>
                        </>
                      )}
                      {row.partyId &&
                        actions.includes(
                          query.party === "CUSTOMER"
                            ? "finance.collect"
                            : "finance.pay",
                        ) && (
                          <Button onClick={() => compose(row.partyId!)}>
                            {query.party === "CUSTOMER"
                              ? "Tahsilat al"
                              : "Ödeme yap"}
                          </Button>
                        )}
                      {query.report === "history" &&
                        !row.reversesId &&
                        !row.reversalId &&
                        actions.includes("finance.approve") && (
                          <Button
                            variant="outline"
                            onClick={() => setReversal(row)}
                          >
                            Ters kayıt incele
                          </Button>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.rows.length && <p>Bu filtrelerle kayıt bulunamadı.</p>}
          <Button
            variant="outline"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            Önceki sayfa
          </Button>
          <Button
            variant="outline"
            disabled={!data.hasMore}
            onClick={() => setPage(page + 1)}
          >
            Sonraki sayfa
          </Button>
          {actions.includes(
            query.party === "CUSTOMER" ? "finance.collect" : "finance.pay",
          ) && (
            <Button onClick={() => compose()}>
              {query.party === "CUSTOMER" ? "Tahsilat al" : "Ödeme yap"}
            </Button>
          )}
          {actions.includes("reports.export") && (
            <>
              <StepUpVerification
                onVerified={() => setError("")}
                returnLabel="Cari rapora dön"
              />
              {["pdf", "xlsx", "csv"].map((f) => (
                <Button
                  key={f}
                  disabled={busy}
                  onClick={() => void download(f)}
                >
                  {f.toUpperCase()} indir
                </Button>
              ))}
            </>
          )}
        </>
      )}
      {reversal && (
        <form
          className="finance-form"
          aria-label="Cari ters kayıt onayı"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            setBusy(true);
            void fetchScoped(
              `/api/cloud/workspace/finance/reversals?company=${company}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  legalEntityId: company,
                  activityId: activity || null,
                  journalId: reversal.id,
                  idempotencyKey: crypto.randomUUID(),
                  bookedOn: f.get("bookedOn"),
                  reason: f.get("reason"),
                }),
              },
            )
              .then(async (response) => {
                if (!response.ok) throw Error((await response.json()).error);
                setReversal(null);
                setRefresh((n) => n + 1);
              })
              .catch((e) => setError(e.message))
              .finally(() => setBusy(false));
          }}
        >
          <p>
            {reversal.reference} tutarındaki hareket ters çevrilir; önceki kayıt
            silinmez.
          </p>
          <label>
            Ters kayıt tarihi
            <input
              name="bookedOn"
              type="date"
              defaultValue={financeToday()}
              required
            />
          </label>
          <label>
            Ters kayıt açıklaması
            <input name="reason" minLength={3} maxLength={500} required />
          </label>
          <Button disabled={busy}>Onayla ve ters kayıt oluştur</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setReversal(null)}
          >
            Vazgeç
          </Button>
        </form>
      )}
      {preview && (
        <iframe
          className="personnel-pdf-preview"
          title="Cari PDF önizleme"
          src={preview}
        />
      )}
    </section>
  );
}
