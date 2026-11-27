"use client";
import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Plus,
  Receipt,
  Building2,
  Coffee,
  Users,
  House,
  Car,
  Monitor,
  Folder,
  ChevronLeft,
  ChartNoAxesCombined,
  Settings2,
  FileText,
  CalendarDays,
} from "lucide-react";
import { expenseGroups } from "@/lib/expense-categories";
import { Button } from "./ui/button";
const icons = [Receipt, Building2, Coffee, Users, House, Car, Monitor, Folder];
const summaryNames = [
  "Toplam gider",
  "Ödenen gider",
  "Kalan borç",
  "Vadesi geçmiş gider",
];
export function ExpensePlanning({
  demo = false,
  section = "expenses",
  onExpense,
  onPersonnel,
}: {
  demo?: boolean;
  section?: string;
  onExpense?: () => void;
  onPersonnel?: () => void;
}) {
  const [group, setGroup] = useState<string | null>(
    section === "invoices"
      ? "Faturalar"
      : section === "personnel"
        ? "Personel giderleri"
        : null,
  );
  const [year, setYear] = useState(new Date().getFullYear()),
    [month, setMonth] = useState("Tüm yıl"),
    [mode, setMode] = useState("Kaydedilen giderler");
  const [page, setPage] = useState<"categories" | "analysis" | "manage">(
      "categories",
    ),
    [name, setName] = useState("");
  const general = ["overview", "daily"].includes(section);
  const title = general
    ? section === "daily"
      ? "Günlük Finans Takibi"
      : "Finansal Genel Bakış"
    : (group ?? "Kurum İçi Giderler");
  const unsupported =
    !general &&
    !["expenses", "planning", "invoices", "personnel"].includes(section);
  return (
    <section
      className="internal-finance"
      aria-label="Kurum içi finans çalışma alanı"
    >
      <header className="internal-heading">
        <div>
          <span className="eyebrow">
            KURUM İÇİ FİNANS {demo ? "· DEMO" : ""}
          </span>
          <h1>{title}</h1>
          <p>
            {demo
              ? "Demo çalışma alanı · Gerçek finansal kayıt oluşturulmaz."
              : "Firma ve faaliyet kapsamındaki finans çalışma alanı."}
          </p>
        </div>
        <div className="internal-filter">
          <CalendarDays size={18} />
          <label>
            Yıl
            <input
              type="number"
              min="2000"
              max="2100"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
            />
          </label>
          <label>
            Ay
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              {[
                "Tüm yıl",
                ...Array.from({ length: 12 }, (_, i) =>
                  new Date(2026, i, 1).toLocaleDateString("tr-TR", {
                    month: "long",
                  }),
                ),
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <div className="internal-scope">
        <Building2 size={16} />
        {demo ? "Demo firma · Reklam faaliyeti" : "Seçili firma ve faaliyet"}
        <span className="badge neutral">
          {demo ? "Örnek çalışma alanı" : "Bulut kabulü gerekli"}
        </span>
      </div>
      <div className="internal-actions">
        {general ? (
          <>
            <a className="btn internal-collect" href="/app">
              <ArrowDownLeft size={18} />
              Tahsilat Al · Bulutta
            </a>
            <a className="btn internal-pay" href="/app">
              <ArrowUpRight size={18} />
              Ödeme Yap · Bulutta
            </a>
          </>
        ) : null}
        {onExpense ? (
          <Button onClick={onExpense} className="internal-expense">
            <Plus size={18} />
            Yeni gider
          </Button>
        ) : (
          <a className="btn internal-expense" href="/app">
            <Plus size={18} />
            Gider Ekle · Bulutta
          </a>
        )}
        {!general && (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setPage("manage");
                setGroup(null);
              }}
            >
              <Settings2 size={17} />
              Kategori yönetimi
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setPage("analysis");
                setGroup(null);
              }}
            >
              <ChartNoAxesCombined size={17} />
              Aylık gider analizi
            </Button>
          </>
        )}
      </div>
      {unsupported ? (
        <div className="panel internal-empty">
          <FileText size={30} />
          <h2>
            {section === "calendar"
              ? "Ödeme ve Vade Takvimi"
              : section === "cashflow"
                ? "Nakit Akışı"
                : section === "collect"
                  ? "Tahsilatlar"
                  : section === "pay"
                    ? "Ödemeler"
                    : "Finans kayıtları"}
          </h2>
          <p>
            Bu demo ekranında gerçek kayıt servisi yok. Yetkili bulut ekranı ve
            ilgili kabul gereklidir.
          </p>
          <a className="btn" href="/app">
            Bulut çalışma alanını aç
          </a>
          <p>Cari ekstre ve çek/senet planı roadmap kapsamında korunur.</p>
        </div>
      ) : (
        <>
          <div className="internal-metrics">
            {(general
              ? [
                  "Bugünkü tahsilatlar",
                  "Bugünkü ödemeler",
                  "Toplam açık alacak",
                  "Toplam açık borç",
                  "Kasa bakiyesi",
                  "Banka bakiyesi",
                  "Beklenen ödemeler",
                  "Gecikmiş ödemeler",
                ]
              : summaryNames
            ).map((s, i) => (
              <article className="panel internal-metric" key={s}>
                <span>{s}</span>
                <strong>—</strong>
                <small>
                  {general && i === 6
                    ? "Henüz desteklenmiyor"
                    : "Veri yok · Yetkili sunucu toplamı gerekli"}
                </small>
              </article>
            ))}
          </div>
          {general ? (
            <div className="panel internal-empty">
              <Receipt size={30} />
              <h2>Giderlerinize tek yerden ulaşın</h2>
              <p>
                Faturalar, büro ve mutfak giderleri ile aylık takip ayrı
                ekranlarda. Genel yetki personel maaşı erişimi vermez.
              </p>
              <Button
                onClick={() => {
                  setPage("categories");
                  setGroup("Faturalar");
                }}
              >
                Faturaları incele
              </Button>
              {group && (
                <div className="internal-subtypes">
                  {expenseGroups.Faturalar.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
              )}
            </div>
          ) : page === "analysis" ? (
            <section className="panel internal-analysis">
              <h2>Aylık gider analizi</h2>
              <div className="internal-filter">
                <label>
                  Görünüm
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                  >
                    {[
                      "Kaydedilen giderler",
                      "Gerçekleşen ödemeler",
                      "Kalan borçlar",
                      "Gecikmiş ödemeler",
                    ].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Kategori
                  <select>
                    <option>Tüm kategoriler</option>
                    {Object.keys(expenseGroups).map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p>
                {year} / {year - 1}: sunucu dönem aggregate servisi henüz yok.
                Hizmet dönemi, muhasebeleştirme ve ödeme tarihi farklıdır.
              </p>
              <div className="internal-chart-empty">
                <ChartNoAxesCombined size={36} />
                <b>Grafik için doğrulanmış veri bulunmuyor</b>
                <span>Boş hücreler sıfır değildir.</span>
              </div>
              <div
                className="table-scroll"
                tabIndex={0}
                aria-label="Aylık kategori tablosu"
              >
                <table>
                  <thead>
                    <tr>
                      <th>Gider</th>
                      {Array.from({ length: 12 }, (_, i) => (
                        <th key={i}>{i + 1}. ay</th>
                      ))}
                      <th>Yıllık toplam</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.keys(expenseGroups).map((s) => (
                      <tr key={s}>
                        <th>{s}</th>
                        {Array.from({ length: 13 }, (_, i) => (
                          <td key={i}>Veri yok</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : page === "manage" ? (
            <section className="panel internal-management">
              <h2>Kategori yönetimi</h2>
              <p>
                Kaydedilmeyen tasarım önizlemesi. FINANCE01-C kategori modeli ve
                yetkilerinin kabulü bekleniyor.
              </p>
              <label>
                Ana kategori
                <select
                  value={group ?? "Faturalar"}
                  onChange={(e) => setGroup(e.target.value)}
                >
                  {Object.keys(expenseGroups).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Kategori adı
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <p>
                {name
                  ? `${group ?? "Faturalar"} → ${name}`
                  : "Yeni kategori taslağı"}
              </p>
              <Button disabled>
                Kalıcı kaydetme migration ve yetki kabulü bekliyor
              </Button>
            </section>
          ) : group ? (
            <section className="panel internal-detail">
              <Button variant="ghost" onClick={() => setGroup(null)}>
                <ChevronLeft size={17} />
                Gider kategorileri
              </Button>
              <h2>{group}</h2>
              <div className="internal-subtypes">
                {expenseGroups[group as keyof typeof expenseGroups].map((s) => (
                  <button className="subtype-chip" key={s} disabled>
                    {s} — kalıcı kayıt etkin değil
                  </button>
                ))}
              </div>
              {group === "Personel giderleri" && (
                <div><p role="alert">
                  Özel payroll yetkisi bekleniyor. Avans normal gider değildir.
                </p>{onPersonnel && <Button variant="outline" onClick={onPersonnel}>Personel Yönetimi</Button>}</div>
              )}
              <div className="table-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Tür",
                        "Fatura dönemi",
                        "Fatura tarihi",
                        "Vade",
                        "Toplam",
                        "Ödenen",
                        "Kalan",
                        "Ödeme tarihi/yöntemi",
                        "Durum",
                        "Belge referansı",
                      ].map((s) => (
                        <th key={s}>{s}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td colSpan={10}>
                        Kalıcı kategori/dönem verisi henüz desteklenmiyor. Yeni
                        kayıt oluşturulmadı.
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <p className="help">
                Mevcut RENT ve ELECTRICITY işlemleri, desteklenen bulut gider
                formunda korunur.
              </p>
            </section>
          ) : (
            <>
              <div className="internal-section-title">
                <h2>Gider kategorileri</h2>
                <p>İlgili çalışma ekranını açmak için bir kategori seçin.</p>
              </div>
              <div className="expense-category-grid">
                {Object.entries(expenseGroups).map(([s, items], i) => {
                  const Icon = icons[i];
                  return (
                    <button
                      className="panel expense-category-card"
                      aria-label={s}
                      key={s}
                      onClick={() => setGroup(s)}
                    >
                      <span className="icon-tile">
                        <Icon size={23} />
                      </span>
                      <h3>{s}</h3>
                      <p>{items.slice(0, 4).join(", ")} ve diğer giderler</p>
                      <span className="category-amount">Veri yok</span>
                      <span className="category-link">Kategoriye git →</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
