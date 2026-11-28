"use client";
import { useEffect, useState } from "react";
import Decimal from "decimal.js";
import { Button } from "./ui/button";
import { financeToday } from "@/lib/cloud/finance-ui";
import {
  planningRange,
  projection,
  type PlanningReport,
} from "@/lib/finance-planning";

type Props = {
  mode: "calendar" | "cashflow";
  scopeKey: string;
  revision: number;
  call: <T>(path: string) => Promise<T>;
};
const amount = (value: string, currency: string) =>
  `${new Decimal(value).toFixed(2)} ${currency}`;
export function FinancePlanningPanel({
  mode,
  scopeKey,
  revision,
  call,
}: Props) {
  const [asOf, setAsOf] = useState(financeToday);
  const [day, setDay] = useState(financeToday);
  const [period, setPeriod] = useState<"DAY" | "WEEK" | "MONTH">("MONTH");
  const [direction, setDirection] = useState("ALL");
  const [status, setStatus] = useState("ALL");
  const [after, setAfter] = useState("");
  const [pages, setPages] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<{
    key: string;
    report: PlanningReport;
  } | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(
    null,
  );
  const { from, through } = planningRange(day, period);
  const key = [
    scopeKey,
    revision,
    mode,
    asOf,
    from,
    through,
    direction,
    status,
    after,
  ].join(":");
  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      asOf,
      from,
      through,
      direction,
      status,
      ...(after ? { after } : {}),
    });
    void call<PlanningReport>(`finance/planning?${query}`)
      .then((report) => {
        if (active) {
          setLoaded({ key, report });
          setError(null);
        }
      })
      .catch((e) => {
        if (active) {
          setLoaded(null);
          setError({
            key,
            message: e instanceof Error ? e.message : "FINANCE_REJECTED",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [key, call, asOf, from, through, direction, status, after]);
  const report = loaded?.key === key ? loaded.report : null;
  const reset = () => {
    setAfter("");
    setPages([]);
  };
  return (
    <section aria-label={mode === "calendar" ? "Vade takvimi" : "Nakit akışı"}>
      <p>
        Onaylı müşteri alacakları ve tedarikçi borçları. Personel vadeleri,
        çek/senet, taksit ve taslak belgeler bu planın kapsamında değildir.
        Beklenen tutarlar kesin banka bakiyesi değildir.
      </p>
      <div className="finance-filters">
        <label>
          Bakiye tarihi
          <input
            type="date"
            value={asOf}
            onChange={(e) => {
              setAsOf(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          Takvim tarihi
          <input
            type="date"
            value={day}
            onChange={(e) => {
              if (e.target.value) setDay(e.target.value);
              reset();
            }}
          />
        </label>
        <label>
          Görünüm
          <select
            value={period}
            onChange={(e) => {
              setPeriod(e.target.value as typeof period);
              reset();
            }}
          >
            <option value="DAY">Günlük</option>
            <option value="WEEK">Haftalık</option>
            <option value="MONTH">Aylık</option>
          </select>
        </label>
        <label>
          Yön
          <select
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value);
              reset();
            }}
          >
            <option value="ALL">Tümü</option>
            <option value="IN">Tahsilat</option>
            <option value="OUT">Ödeme</option>
          </select>
        </label>
        <label>
          Vade
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              reset();
            }}
          >
            <option value="ALL">Dönem sonuna kadar tüm açıklar</option>
            <option value="DATED">Seçilen dönemde</option>
            <option value="OVERDUE">Vadesi geçmiş</option>
            <option value="UNDATED">Vadesiz</option>
          </select>
        </label>
      </div>
      <p>
        {from} – {through} · Europe/Istanbul
      </p>
      {error?.key === key && (
        <p role="alert">Finans verisi okunamadı: {error.message}</p>
      )}
      {!report && error?.key !== key && (
        <p role="status">Finans verileri yükleniyor…</p>
      )}
      {report && (
        <>
          {mode === "cashflow" && (
            <>
              <h4>Gerçekleşmiş kasa ve banka</h4>
              <div className="finance-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Fon</th>
                      <th>Açılış</th>
                      <th>Giriş</th>
                      <th>Çıkış</th>
                      <th>Bakiye tarihi kapanışı</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.funds.map((f) => (
                      <tr key={f.id}>
                        <td>{f.label}</td>
                        {[f.opening, f.cashIn, f.cashOut, f.closing].map(
                          (v, i) => (
                            <td key={i}>{amount(v, f.currency)}</td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Açılış, seçilen dönem başı ile bakiye tarihinin erken olanından
                öncedir. Giriş/çıkış açılış ve fonlar arası hareketleri de
                içerir; gelir/gider olarak yorumlanmaz. POS nakde dahil
                değildir.
              </p>
            </>
          )}
          <h4>Beklenen ticari akış ve vade uyarıları</h4>
          <p>
            Toplamlar tüm açık kaynaklardan sunucuda hesaplanır; satır
            filtreleri ve sayfalama toplamları değiştirmez. Gecikmiş ve vadesiz
            tutarlar tahmine eklenmez; ayrıca gösterilir.
          </p>
          <div className="finance-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Para birimi</th>
                  <th>Beklenen tahsilat</th>
                  <th>Beklenen ödeme</th>
                  <th>Gecikmiş alacak</th>
                  <th>Gecikmiş borç</th>
                  <th>Vadesiz alacak / borç</th>
                  {mode === "cashflow" && <th>Ticari senaryo kapanışı</th>}
                </tr>
              </thead>
              <tbody>
                {report.totals.map((t) => (
                  <tr key={t.currency}>
                    <td>{t.currency}</td>
                    {[t.incoming, t.outgoing, t.overdueIn, t.overdueOut].map(
                      (v, i) => (
                        <td key={i}>{amount(v, t.currency)}</td>
                      ),
                    )}
                    <td>
                      {amount(t.undatedIn, t.currency)} /{" "}
                      {amount(t.undatedOut, t.currency)}
                    </td>
                    {mode === "cashflow" && (
                      <td>
                        {amount(
                          projection(
                            report.funds
                              .filter((f) => f.currency === t.currency)
                              .reduce(
                                (sum, f) => sum.plus(f.closing),
                                new Decimal(0),
                              )
                              .toFixed(2),
                            t.incoming,
                            t.outgoing,
                          ),
                          t.currency,
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            Ticari senaryo yalnız yukarıdaki alacak ve borçları içerir; şirketin
            bütün gelecek yükümlülüklerini kapsamaz.
          </p>
          <div className="finance-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Cari / referans</th>
                  <th>İşlem / vade</th>
                  <th>Yön</th>
                  <th>İlk tutar</th>
                  <th>Kapanan</th>
                  <th>Kalan</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.party}
                      <br />
                      {item.reference}
                    </td>
                    <td>
                      {item.bookedOn}
                      <br />
                      {item.dueOn ?? "Vade yok"}
                    </td>
                    <td>{item.direction === "IN" ? "Tahsilat" : "Ödeme"}</td>
                    {[item.gross, item.settled, item.outstanding].map(
                      (v, i) => (
                        <td key={i}>{amount(v, item.currency)}</td>
                      ),
                    )}
                    <td>
                      {!item.dueOn
                        ? "Vadesiz"
                        : item.dueOn < asOf
                          ? "Vadesi geçti"
                          : item.dueOn === asOf
                            ? "Bugün"
                            : "Bekleniyor"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!report.items.length && <p>Açık kayıt bulunamadı.</p>}
          <Button
            variant="outline"
            disabled={!pages.length}
            onClick={() => {
              setAfter(pages.at(-1) ?? "");
              setPages(pages.slice(0, -1));
            }}
          >
            Önceki sayfa
          </Button>
          <Button
            variant="outline"
            disabled={!report.next}
            onClick={() => {
              setPages([...pages, after]);
              setAfter(report.next ?? "");
            }}
          >
            Sonraki sayfa
          </Button>
        </>
      )}
    </section>
  );
}
