"use client";
import { useState } from "react";
import { Calculator, Layers, FileCheck2, ShieldCheck } from "lucide-react";
import { CostCalculator } from "./cost-calculator";
import { CatalogManager } from "./catalog-manager";
import type {
  CostSnapshot,
  PricingCatalog,
  RateSnapshot,
} from "@/lib/pricing-types";
import { money } from "@/lib/finance";
import { DocumentActions } from "./document-actions";
import { snapshotDocument, snapshotCost } from "@/lib/document-adapters";
import type { DocumentBase, DocumentParty } from "@/lib/document-types";
export interface QuoteArchive {
  id: string;
  name: string;
  snapshot: CostSnapshot;
  document?: DocumentBase;
}
export function PricingWorkspace({
  catalog,
  onCatalogChange,
  rate,
  quotes,
  onSaveQuote,
  initialTab = "calculator",
  customers = [],
  company = { name: "Demo firma" },
  onArchiveDocument,
}: {
  catalog: PricingCatalog;
  onCatalogChange: (c: PricingCatalog) => void;
  rate: RateSnapshot | null;
  quotes: QuoteArchive[];
  onSaveQuote: (s: CostSnapshot, document?: DocumentBase) => void;
  initialTab?: string;
  customers?: DocumentParty[];
  company?: DocumentParty;
  onArchiveDocument?: (id:string, document:DocumentBase)=>void;
}) {
  const [tab, setTab] = useState(initialTab);
  const [archiveSearch,setArchiveSearch]=useState("");
  return (
    <>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ÜRETİMDEN KÂRA · USD TABANLI MALİYET</div>
          <h1>
            Maliyet atölyesi<span className="heading-dot">.</span>
          </h1>
          <p>Gerçek tüketimi görün. Fiyatınızı veriye dayanarak belirleyin.</p>
        </div>
        <span className="badge success">
          <ShieldCheck size={13} /> Tarihsel maliyet korunur
        </span>
      </div>
      <div
        className="pricing-tabs"
        role="group"
        aria-label="Maliyet atölyesi bölümleri"
      >
        {[
          { id: "calculator", name: "Maliyet hesaplayıcı", icon: Calculator },
          { id: "materials", name: "Malzemeler ve giderler", icon: Layers },
          { id: "quotes", name: "Teklif arşivi", icon: FileCheck2 },
        ].map(({ id, name, icon: Icon }) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            <Icon size={17} />
            {name}
            {id === "quotes" && <span>{quotes.length}</span>}
          </button>
        ))}
      </div>
      {tab === "calculator" ? (
        <CostCalculator
          catalog={catalog}
          onCatalogChange={onCatalogChange}
          rate={rate}
          onApply={(s) => {
            onSaveQuote(s);
            setTab("quotes");
          }}
        />
      ) : tab === "materials" ? (
        <section className="panel form-panel">
          <CatalogManager catalog={catalog} onChange={onCatalogChange} />
        </section>
      ) : (
        <section className="quote-archive">
          <label className="document-archive-search">Teklif arşivinde ara<input value={archiveSearch} onChange={e=>setArchiveSearch(e.target.value)} placeholder="Müşteri, referans veya teklif" /></label>
          {!quotes.length && (
            <div className="panel empty">
              <FileCheck2 size={32} />
              <b>Henüz maliyet teklifi yok</b>
              <p>
                Hesaplayıcıda fiyatı sabitlediğinizde bağımsız teklif kaydı
                oluşturulur.
              </p>
            </div>
          )}
          {quotes
            .filter(q=>`${q.name} ${q.id} ${q.document?.customer.name??''}`.toLocaleLowerCase('tr-TR').includes(archiveSearch.toLocaleLowerCase('tr-TR')))
            .slice()
            .reverse()
            .map((q) => (
              <article className="panel quote-card" key={q.id}>
                <DocumentActions customers={customers} source={{demo:q.document??snapshotDocument(q.snapshot,company,{name:"Müşteri seçiniz"},q.id),internal:snapshotCost(q.snapshot)}} onArchive={onArchiveDocument?(d)=>onArchiveDocument(q.id,d):undefined} />
                <button className="btn" onClick={()=>onSaveQuote(q.snapshot,q.document)}>Yeni demo teklif olarak kopyala</button>
                <div className="label-row">
                  <span className="icon-tile">
                    <FileCheck2 size={20} />
                  </span>
                  <h2>{q.name}</h2>
                  <span className="badge success">Snapshot</span>
                </div>
                <p className="help">
                  {new Date(q.snapshot.createdAt).toLocaleString("tr-TR")} ·{" "}
                  {q.snapshot.createdBy}
                </p>
                <div className="quote-summary">
                  <div>
                    <small>Toplam USD maliyeti</small>
                    <b>{money(q.snapshot.totalCostUsd, "USD")}</b>
                  </div>
                  <div>
                    <small>Kaydedilen USD/TRY</small>
                    <b>{q.snapshot.rate.value.toFixed(4)}</b>
                  </div>
                  <div>
                    <small>Net satış TL</small>
                    <b>
                      {money(q.snapshot.chosenNetUsd * q.snapshot.rate.value)}
                    </b>
                  </div>
                </div>
                <details>
                  <summary>Malzeme, gider ve kur detayları</summary>
                  <p>
                    {q.snapshot.rate.source === "tcmb"
                      ? "TCMB"
                      : "Yetkili manuel"}{" "}
                    · Yayın: {q.snapshot.rate.publishedAt} · Çekilme:{" "}
                    {new Date(q.snapshot.rate.fetchedAt).toLocaleString(
                      "tr-TR",
                    )}
                  </p>
                  {q.snapshot.materials.map((m) => (
                    <p key={m.use.id}>
                      {m.materialName} / {m.variantName}:{" "}
                      {m.consumedUnits.toFixed(4)} {m.unit} × {m.unitCostUsd}{" "}
                      USD = {money(m.costUsd, "USD")}
                    </p>
                  ))}
                  {q.snapshot.expenses.map((e) => (
                    <p key={e.id}>
                      {e.name}: {e.quantity} {e.unit} × {e.usdAmount} USD
                    </p>
                  ))}
                  <p>
                    KDV %{q.snapshot.input.vat} · Genel toplam{" "}
                    {money(
                      q.snapshot.chosenNetUsd *
                        q.snapshot.rate.value *
                        (1 + q.snapshot.input.vat / 100),
                    )}
                  </p>
                </details>
              </article>
            ))}
        </section>
      )}
    </>
  );
}
