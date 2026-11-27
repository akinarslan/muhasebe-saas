"use client";
import type { DocumentParty } from "@/lib/document-types";
export function DocumentSettings({ company }: { company: DocumentParty }) {
  return (
    <section className="appearance-panel" style={{ marginTop: "1.5rem" }}>
      <header>
        <h2>Belge ve Form Ayarları</h2>
        <p>
          Firma profili: {company.name}. Platform belge işareti kullanılır;
          bütün firmalar ZY Reklam olarak sabitlenmez.
        </p>
      </header>
      <p>
        Logo, adres, telefon, e-posta, web sitesi, başlık, geçerlilik,
        ödeme/teslimat koşulları ve imza şablonunun kalıcı yönetimi DOC09 model
        ve yetki kabulünü bekliyor.
      </p>
      <p>
        Demo teklif belgesinde müşteri/koşul başlığı mevcut demo teklif kaydına
        saklanabilir. R2 backup deposu kullanılmaz.
      </p>
      <button className="btn" disabled>
        Kalıcı şablon düzenleme henüz desteklenmiyor
      </button>
    </section>
  );
}
