"use client";
import { useEffect, useRef, useState } from "react";
import {
  FileText,
  Download,
  Printer,
  X,
  LockKeyhole,
  Share2,
  Save,
} from "lucide-react";
import type {
  DocumentBase,
  DocumentParty,
  InternalCost,
  PrintableDocument,
} from "@/lib/document-types";
import { documentHtml } from "@/lib/document-html";
import { Button } from "./ui/button";
export type DocumentSource =
  | { demo: DocumentBase; internal?: InternalCost }
  | {
      cloud: {
        kind: "quotes" | "sales";
        id: string;
        company: string;
        activity: string;
      };
    };
export function DocumentActions({
  source,
  customers = [],
  onArchive,
  autoOpen = false,
}: {
  source: DocumentSource;
  customers?: DocumentParty[];
  onArchive?: (d: DocumentBase) => void;
  autoOpen?: boolean;
}) {
  const [open, setOpen] = useState(autoOpen);
  return (
    <>
      {!autoOpen && (
        <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
          <FileText size={16} />
          Form önizleme / PDF
        </Button>
      )}
      {open && (
        <div
          className="document-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Belge atölyesi"
        >
          <DocumentStudio
            source={source}
            customers={customers}
            onArchive={onArchive}
            close={() => setOpen(false)}
          />
        </div>
      )}
    </>
  );
}
function DocumentStudio({
  source,
  customers,
  onArchive,
  close,
}: {
  source: DocumentSource;
  customers: DocumentParty[];
  onArchive?: (d: DocumentBase) => void;
  close: () => void;
}) {
  const [draft, setDraft] = useState("demo" in source ? source.demo : null),
    [doc, setDoc] = useState<PrintableDocument | null>(null),
    [audience, setAudience] = useState<"customer" | "internal">("customer"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const frame = useRef<HTMLIFrameElement>(null),
    controller = useRef(new AbortController()),
    root = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLButtonElement>("button")?.focus();
    controller.current = new AbortController();
    const abort = controller.current;
    return () => {
      abort.abort();
      before?.focus();
    };
  }, []);
  async function request(format: "json" | "pdf") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const endpoint =
        "cloud" in source
          ? `/api/cloud/print/${source.cloud.kind}/${source.cloud.id}?company=${encodeURIComponent(source.cloud.company)}&activity=${encodeURIComponent(source.cloud.activity)}&audience=${audience}&format=${format}`
          : `/api/documents/demo?format=${format}`;
      const r = await fetch(endpoint, {
        cache: "no-store",
        signal: controller.current.signal,
        ...("demo" in source
          ? {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                document: draft,
                internal: audience === "internal" ? source.internal : undefined,
                audience,
              }),
            }
          : {}),
      });
      if (!r.ok) {
        const body = await r.json();
        throw Error(
          body.error === "FORBIDDEN"
            ? "Bu belge veya iç maliyet için yetkiniz yok."
            : (body.error ?? "Belge üretilemedi."),
        );
      }
      if (format === "json") {
        const result: PrintableDocument = await r.json();
        if (!controller.current.signal.aborted) setDoc(result);
      } else {
        const blob = await r.blob(),
          url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download =
          r.headers
            .get("Content-Disposition")
            ?.match(/filename="([^"]+)"/)?.[1] ?? "Pusula-TASLAK.pdf";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (e) {
      if (!controller.current.signal.aborted) {
        setDoc(null);
        setError(e instanceof Error ? e.message : "Belge üretilemedi.");
      }
    } finally {
      if (!controller.current.signal.aborted) setBusy(false);
    }
  }
  function patch(p: Partial<DocumentBase>) {
    if (draft) {
      setDraft({ ...draft, ...p });
      setDoc(null);
    }
  }
  return (
    <section
      ref={root}
      className="document-studio"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
        if (e.key === "Tab") {
          const nodes = Array.from(
            root.current?.querySelectorAll<HTMLElement>(
              "button:not(:disabled),input,select,textarea,a[href],iframe",
            ) ?? [],
          ).filter((n) => n.offsetParent !== null);
          if (e.shiftKey && document.activeElement === nodes[0]) {
            e.preventDefault();
            nodes.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
            e.preventDefault();
            nodes[0]?.focus();
          }
        }
      }}
    >
      <header className="document-toolbar">
        <div>
          <span className="eyebrow">DİJİTAL BELGELER</span>
          <h2>Teklif ve sipariş formu</h2>
          <p>
            Yasal fatura değildir · {draft ? "Demo / taslak" : "Yetkili kayıt"}
          </p>
        </div>
        <Button variant="ghost" aria-label="Belgeyi kapat" onClick={close}>
          <X />
        </Button>
      </header>
      <div className="document-actions">
        <Button
          variant={audience === "customer" ? "default" : "outline"}
          onClick={() => {
            setAudience("customer");
            setDoc(null);
          }}
        >
          Müşteri formu
        </Button>
        <Button
          variant={audience === "internal" ? "default" : "outline"}
          disabled={"demo" in source && !source.internal}
          onClick={() => {
            setAudience("internal");
            setDoc(null);
          }}
        >
          <LockKeyhole size={16} />
          Kurum içi maliyet formu
        </Button>
        <Button disabled={busy} onClick={() => void request("json")}>
          <FileText size={16} />
          Önizleme oluştur
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void request("pdf")}
        >
          <Download size={16} />
          PDF indir
        </Button>
        <Button
          variant="outline"
          disabled={!doc || busy}
          onClick={() => frame.current?.contentWindow?.print()}
        >
          <Printer size={16} />
          A4 yazdır
        </Button>
      </div>
      {draft && (
        <details className="document-editor" open={!doc}>
          <summary>Müşteri ve belge bilgileri</summary>
          <div className="document-editor-grid">
            <label>
              Müşteri seç
              <select
                onChange={(e) => {
                  const c = customers[Number(e.target.value)];
                  if (c) patch({ customer: { ...c } });
                }}
                defaultValue=""
              >
                <option value="">Seçiniz</option>
                {customers.map((c, i) => (
                  <option key={i} value={i}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Müşteri adı
              <input
                value={draft.customer.name}
                onChange={(e) =>
                  patch({
                    customer: { ...draft.customer, name: e.target.value },
                  })
                }
              />
            </label>
            <label>
              İlgili kişi
              <input
                value={draft.customer.contact ?? ""}
                onChange={(e) =>
                  patch({
                    customer: { ...draft.customer, contact: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Adres
              <input
                value={draft.customer.address ?? ""}
                onChange={(e) =>
                  patch({
                    customer: { ...draft.customer, address: e.target.value },
                  })
                }
              />
            </label>
            <label>
              Telefon
              <input
                value={draft.customer.phone ?? ""}
                onChange={(e) =>
                  patch({
                    customer: { ...draft.customer, phone: e.target.value },
                  })
                }
              />
            </label>
            <label>
              E-posta
              <input
                value={draft.customer.email ?? ""}
                onChange={(e) =>
                  patch({
                    customer: { ...draft.customer, email: e.target.value },
                  })
                }
              />
            </label>
            <label>
              İşin açıklaması
              <input
                value={draft.lines[0]?.description ?? ""}
                onChange={(e) =>
                  patch({
                    lines: draft.lines.map((l, i) =>
                      i === 0 ? { ...l, description: e.target.value } : l,
                    ),
                  })
                }
              />
            </label>
            <label>
              Ödeme koşulları
              <input
                value={draft.paymentTerms}
                onChange={(e) => patch({ paymentTerms: e.target.value })}
              />
            </label>
            <label>
              Notlar
              <textarea
                value={draft.notes}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </label>
            <label>
              Teklif geçerlilik tarihi
              <input
                type="date"
                value={draft.validUntil}
                onChange={(e) => patch({ validUntil: e.target.value })}
              />
            </label>
            <label>
              Tahmini teslim
              <input
                type="date"
                value={draft.deliveryOn}
                onChange={(e) => patch({ deliveryOn: e.target.value })}
              />
            </label>
          </div>
          {onArchive && (
            <Button
              variant="outline"
              onClick={() => {
                onArchive(draft);
                setNotice(
                  "Belge başlığı mevcut demo teklif kaydına saklandı. Yeni satış veya finansal kayıt oluşturulmadı.",
                );
              }}
            >
              <Save size={16} />
              Başlığı mevcut demo teklife kaydet
            </Button>
          )}
        </details>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">Belge hazırlanıyor…</p>}
      {doc ? (
        <>
          <iframe
            ref={frame}
            className="document-preview"
            title={
              doc.audience === "customer"
                ? "Müşteri belge önizlemesi"
                : "İç maliyet belge önizlemesi"
            }
            sandbox="allow-same-origin allow-modals"
            srcDoc={documentHtml(doc)}
          />
          {doc.audience === "customer" && (
            <div className="document-share">
              <Share2 size={16} />
              <a
                href={`mailto:${encodeURIComponent(doc.customer.email ?? "")}?subject=${encodeURIComponent("Teklif · " + doc.reference)}&body=${encodeURIComponent("Teklifimiz ekte paylaşılacaktır. PDF dosyasını ayrıca ekleyiniz.")}`}
              >
                E-posta taslağı aç
              </a>
              <a
                target="_blank"
                rel="noopener noreferrer"
                href={`https://wa.me/${(doc.customer.phone ?? "").replace(/\D/g, "")}?text=${encodeURIComponent("Teklifimiz: " + doc.reference + ". İndirdiğiniz PDF dosyasını ayrıca ekleyiniz.")}`}
              >
                WhatsApp taslağı aç
              </a>
              <span>
                Otomatik gönderim veya kamuya açık belge bağlantısı
                oluşturulmaz.
              </span>
            </div>
          )}
        </>
      ) : (
        <div className="document-placeholder">
          <FileText size={36} />
          <h3>Belgenizi hazırlayın</h3>
          <p>
            Önizleme ve PDF yalnız istediğinizde sunucuda üretilir. Müşteri
            formunda iç maliyet alanları bulunmaz.
          </p>
        </div>
      )}
    </section>
  );
}
