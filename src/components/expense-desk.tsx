"use client";
import { useEffect, useState, type ReactNode } from "react";
import Decimal from "decimal.js";
import { Button } from "./ui/button";
import { StepUpVerification } from "./step-up-verification";
import { turkishMoney } from "@/lib/cloud/treasury-contracts";
import {
  financeMoney as money,
  financeToday,
  expenseStatus,
} from "@/lib/cloud/finance-ui";
import { financeError } from "./finance-desk";

type Expense = {
  id: string;
  category: string;
  description: string;
  documentRef: string;
  bookedOn: string;
  dueOn: string | null;
  net: string;
  vat: string;
  gross: string;
  status: string;
  outstanding: string | null;
  journalId: string;
  accountId: string;
  payment: string;
};
const officeSupported = { RENT: "Kira", ELECTRICITY: "Elektrik" };
const otherSupported = {
  TRANSPORT: "Nakliye",
  MAINTENANCE: "Makine bakım",
  CONSUMABLES: "Mürekkep ve sarf giderleri",
  INSTALLATION: "Montaj",
  OTHER: "Diğer / sınıflandırılmamış",
};
const labels: Record<string, string> = {
  collections: "Tahsil edilen (POS dahil)",
  payments: "Ödenen (peşin gider dahil)",
  expensesGross: "Kaydedilen giderler (brüt)",
  cashIn: "Kasa + banka para girişi",
  cashOut: "Kasa + banka para çıkışı",
  cashMovement: "Net nakit hareketi",
  cash: "Kasa bakiyesi",
  bank: "Banka bakiyesi",
  pos: "POS bekleyen",
  receivables: "Açık alacaklar",
  payables: "Açık borçlar",
  overdue: "Gecikmiş alacaklar",
};
export function ExpenseDesk({
  mode,
  dates,
  datesUI,
  call,
  record,
  run,
  busy,
  pending,
  actions,
  suppliers,
  funds,
  refresh,
}: {
  mode: "expenses" | "other" | "summary";
  dates: { from: string; through: string };
  datesUI: ReactNode;
  call: <T>(path: string, method?: string, body?: object) => Promise<T>;
  record: (kind: string, path: string, body: object) => Promise<void>;
  run: (fn: () => Promise<void>) => Promise<void>;
  busy: boolean;
  pending: boolean;
  actions: string[];
  suppliers: { id: string; name: string }[];
  funds: { id: string; kind: string; label: string }[];
  refresh: () => void;
}) {
  const [result, setResult] = useState<{
      key: string;
      expenses?: Expense[];
      summary?: Record<string, string>;
    } | null>(null),
    [error, setError] = useState("");
  const [categoryOptions, setCategoryOptions] = useState<
    { id: string; name: string; parentId: string | null }[]
  >([]);
  const [categoryOptionsReady, setCategoryOptionsReady] = useState(false);
  const [payment, setPayment] = useState("CASH"),
    [net, setNet] = useState(""),
    [vat, setVat] = useState("0,00");
  const key = `${mode}:${dates.from}:${dates.through}`;
  const canReport = [
    "reports.finance",
    "finance.accounts",
    "finance.approve",
    "finance.payables",
    "finance.cash",
    "finance.bank",
    "sales.view",
    "materials.costView",
  ].every((p) => actions.includes(p));
  const canRead =
    actions.includes("finance.payables") &&
    (mode !== "summary" || canReport);
  const canReadCategories =
    mode === "other" && actions.includes("expenseCategories.view");
  useEffect(() => {
    let live = true;
    if (!canRead) return;
    const load = async () => {
      if (mode !== "summary") {
        const [expenses, categories] = await Promise.all([
          call<Expense[]>(
            `finance/${mode === "expenses" ? "office-expenses" : "other-expenses"}?from=${dates.from}&through=${dates.through}`,
          ),
          canReadCategories
            ? call<
                { id: string; name: string; parentId: string | null }[]
              >("finance/expense-categories")
            : Promise.resolve([]),
        ]);
        if (live) {
          setResult({ key, expenses });
          setCategoryOptions(categories);
          setCategoryOptionsReady(true);
          setError("");
        }
      } else {
        const summary = await call<Record<string, string>>(
          `finance/daily-summary?from=${dates.from}&through=${dates.through}`,
        );
        if (live) {
          setResult({ key, summary });
          setError("");
        }
      }
    };
    void load().catch((e) => {
      if (live) {
        setResult(null);
        setCategoryOptions([]);
        setCategoryOptionsReady(true);
        setError(financeError(e));
      }
    });
    return () => {
      live = false;
    };
  }, [call, mode, dates.from, dates.through, key, canRead, canReadCategories]);
  const current = result?.key === key ? result : null;
  let gross: string | null = null;
  try {
    gross = new Decimal(turkishMoney(net)).plus(turkishMoney(vat)).toFixed(2);
  } catch {
    /* Incomplete input is not a financial value. */
  }
  if (!canRead)
    return (
      <p role="alert">
        Bu görünüm için gerekli finans/rapor yetkileri yok. Veri okunmadı; sıfır
        bakiye gösterilmiyor.
      </p>
    );
  return (
    <section
      aria-label={
        mode === "expenses"
          ? "Kurum içi büro giderleri"
          : mode === "other"
            ? "Diğer işletme giderleri"
            : "Günlük finans özeti"
      }
    >
      {datesUI}
      {error && <p role="alert">{error}</p>}
      {!error && !current && <p role="status">Finans verileri yükleniyor…</p>}
      {mode === "summary" ? (
        <>
          <p>
            Hareketler seçilen aralığa; bakiyeler bitiş tarihine aittir.
            Europe/Istanbul. Açılışlar nakit hareketi/satış sayılmaz.
          </p>
          {current?.summary && (
            <dl className="finance-summary">
              {Object.entries(labels).map(([field, label]) => (
                <div key={field}>
                  <dt>{label}</dt>
                  <dd>
                    {current.summary?.[field] === undefined
                      ? "Veri sağlanmadı"
                      : money(current.summary[field])}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <p>
            Tahsilat/ödemeyi giderle tekrar toplamayın. POS tahsilatı banka
            girişi değildir; kasa+banka giriş/çıkışı posting yönünden okunur. Bu
            metrikler gelir/gider değildir.
          </p>
          <p>
            Planlanan ödeme, beklenen tahsilat, gecikmiş borç ve nakit tahmini
            bu serviste sağlanmıyor; sıfır gösterilmiyor.
          </p>
        </>
      ) : (
        <>
          <h4>
            {mode === "other"
              ? "Diğer işletme gideri ekle"
              : "Büro gideri ekle"}
          </h4>
          {mode === "other" ? (
            <p>
              Yalnız Nakliye, Makine bakım, Mürekkep ve sarf, Montaj ve Diğer
              işletme giderleri desteklenir. Personel giderleri ayrı hassas
              kapsamda; stok alımı ve yatırım bu formun dışındadır.
            </p>
          ) : (
            <>
              <p>
                Yalnız Kira ve Elektrik kalıcı kategoriyle desteklenir. Stok
                alımı ve yatırım bu formun kapsamı değildir. Gider
                dönemi/personel alanı kaydedilmiyor.
              </p>
              <details>
                <summary>Henüz desteklenmeyen büro alt kategorileri</summary>
                <div className="finance-category-options">
                  {[
                    "Su",
                    "Doğalgaz",
                    "Telefon",
                    "İnternet",
                    "Kırtasiye",
                    "Temizlik",
                    "Büro ekipmanları",
                    "Bakım ve onarım",
                    "Diğer",
                  ].map((s) => (
                    <Button disabled key={s}>
                      {s} · FINANCE01-C
                    </Button>
                  ))}
                </div>
                <p>Bu seçenekler OTHER altında gizlice kaydedilmez.</p>
              </details>
            </>
          )}
          {actions.includes("finance.approve") && (
            <>
              <StepUpVerification
                onVerified={() => setError("")}
                returnLabel="Gider formuna dön"
              />
              <form
                className="finance-form"
                aria-label="Gider kayıt formu"
                onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  void run(async () => {
                    await record(
                      "EXPENSE",
                      mode === "other" ? "other-expenses" : "office-expenses",
                      {
                        ...(mode === "other" &&
                        categoryOptions.length &&
                        categoryOptionsReady
                          ? { categoryId: String(f.get("categoryId")) }
                          : { category: String(f.get("category")) }),
                        description: String(f.get("description")),
                        documentRef: String(f.get("documentRef")),
                        bookedOn: String(f.get("date")),
                        dueOn:
                          payment === "CREDIT" ? String(f.get("due")) : null,
                        net: turkishMoney(net),
                        vat: turkishMoney(vat),
                        supplierId: String(f.get("supplier")) || null,
                        payment,
                        fundAccountId:
                          payment === "CREDIT" ? null : String(f.get("fund")),
                      },
                    );
                  });
                }}
              >
                <label>
                  Gider kategorisi
                  {mode === "other" &&
                  categoryOptions.length > 0 &&
                  categoryOptionsReady ? (
                    <select name="categoryId" required>
                      {categoryOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select name="category">
                      {Object.entries(
                        mode === "other" ? otherSupported : officeSupported,
                      ).map(([id, label]) => (
                        <option key={id} value={id}>
                          {label}
                        </option>
                      ))}
                    </select>
                  )}
                </label>
                <label>
                  İşlem tarihi
                  <input
                    name="date"
                    type="date"
                    required
                    defaultValue={financeToday()}
                  />
                </label>
                <label>
                  Net tutar (TL)
                  <input
                    value={net}
                    onChange={(e) => setNet(e.target.value)}
                    required
                    inputMode="decimal"
                  />
                </label>
                <label>
                  KDV tutarı (TL)
                  <input
                    value={vat}
                    onChange={(e) => setVat(e.target.value)}
                    required
                    inputMode="decimal"
                  />
                </label>
                <p>
                  Brüt tutar:{" "}
                  {gross === null ? "Geçerli net/KDV girin" : money(gross)}
                </p>
                <label>
                  Ödeme şekli
                  <select
                    value={payment}
                    onChange={(e) => setPayment(e.target.value)}
                  >
                    <option value="CASH">Peşin kasa</option>
                    <option value="BANK">Peşin banka</option>
                    <option value="CREDIT">Vadeli tedarikçi borcu</option>
                  </select>
                </label>
                <p>
                  {payment === "CREDIT"
                    ? "Gider ve açık borç oluşur; şimdi nakit çıkışı olmaz. Sonraki PAY bu borcu azaltır, gideri yeniden oluşturmaz."
                    : "Gider ve fon çıkışı aynı atomik sunucu işleminde oluşur; ayrıca ikinci ödeme girmeyin."}
                </p>
                <label>
                  Tedarikçi
                  <select name="supplier" required={payment === "CREDIT"}>
                    <option value="">Seçilmedi</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {payment === "CREDIT" ? (
                  <label>
                    Vade tarihi
                    <input
                      type="date"
                      name="due"
                      required
                    />
                  </label>
                ) : (
                  <label>
                    Ödeme hesabı
                    <select name="fund" required>
                      <option value="">Hesap seçin</option>
                      {funds
                        .filter((f) => f.kind === payment)
                        .map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.label}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label>
                  Açıklama
                  <input
                    name="description"
                    required
                    minLength={3}
                    maxLength={500}
                  />
                </label>
                <label>
                  Belge / dekont referansı
                  <input
                    name="documentRef"
                    required
                    minLength={3}
                    maxLength={200}
                  />
                </label>
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    pending ||
                    gross === null ||
                    (mode === "other" &&
                      canReadCategories &&
                      !categoryOptionsReady)
                  }
                >
                  Gideri kaydet
                </Button>
              </form>
            </>
          )}
          <h4>
            {mode === "other"
              ? "Gerçekleşen diğer işletme giderleri"
              : "Gerçekleşen büro giderleri"}
          </h4>
          <p>
            {mode === "other"
              ? "Seçili tarih aralığında yalnız desteklenen personel dışı işletme kategorileri, en fazla 200 kayıt. Bu liste işletmenin tüm gider toplamı değildir."
              : "Seçili tarih aralığı, yalnız Kira/Elektrik, en fazla 200 kayıt. Bu liste işletmenin tüm gider toplamı değildir."}
          </p>
          {current?.expenses && (
            <>
              <div className="table-scroll" tabIndex={0}>
                <table>
                  <thead>
                    <tr>
                      <th>Tarih / belge</th>
                      <th>Kategori / açıklama</th>
                      <th>Net / KDV / brüt</th>
                      <th>Ödeme / açık</th>
                      <th>İşlem</th>
                    </tr>
                  </thead>
                  <tbody>
                    {current.expenses.map((x) => (
                      <tr key={x.id}>
                        <td>
                          {x.bookedOn}
                          <br />
                          {x.documentRef}
                        </td>
                        <td>
                          {x.payment === "PERSONNEL"
                            ? x.category
                            : (mode === "other"
                                ? otherSupported[
                                    x.category as keyof typeof otherSupported
                                  ]
                                : officeSupported[
                                    x.category as keyof typeof officeSupported
                                  ]) ?? "Desteklenmeyen kategori"}
                          <br />
                          {x.description}
                        </td>
                        <td>
                          {money(x.net)} / {money(x.vat)} / {money(x.gross)}
                        </td>
                        <td>
                          {x.payment === "PERSONNEL" ? (x.status === "REVERSED" ? "Ters kayıt" : "Ödeme personel kartında izlenir") : x.outstanding === null ? "Bilinmiyor" : expenseStatus({...x,outstanding:x.outstanding}, dates.through)}
                          <br />
                          {x.outstanding === null ? "Dönem/kaynak bazında" : money(x.outstanding)}
                        </td>
                        <td>
                          {actions.includes("finance.approve") &&
                            x.payment !== "PERSONNEL" &&
                            x.status !== "REVERSED" && (
                              <Button
                                disabled={busy || pending}
                                onClick={() =>
                                  void run(async () => {
                                    const reason = window.prompt(
                                      "Ters kayıt gerekçesi (en az 3 karakter)",
                                    );
                                    if (!reason || reason.trim().length < 3)
                                      return;
                                    await call("finance/reversals", "POST", {
                                      journalId: x.journalId,
                                      idempotencyKey: crypto.randomUUID(),
                                      bookedOn: financeToday(),
                                      reason,
                                    });
                                    refresh();
                                  })
                                }
                              >
                                Gider ters kaydı
                              </Button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!current.expenses.length && (
                <p>
                  {mode === "other"
                    ? "Seçili aralıkta desteklenen diğer işletme gideri yok."
                    : "Seçili aralıkta desteklenen büro gideri yok."}
                </p>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
