import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { PrintableDocument } from "@/lib/document-types";
export function documentFilename(d: PrintableDocument) {
  const company =
    d.company.name
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9-]+/g, "-")
      .slice(0, 40) || "Firma";
  return `${company}-${d.audience === "internal" ? "Maliyet" : "Teklif"}-${d.date.slice(0, 4)}-${d.draft ? "TASLAK" : d.reference.slice(0, 12)}.pdf`;
}
export async function renderDocumentPdf(d: PrintableDocument) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const latinBytes = await readFile(
    path.join(process.cwd(), "public/fonts/geist-pdf-regular.ttf"),
  );
  const latin = await pdf.embedFont(latinBytes, { subset: true }),
    ext = latin;
  const chars = new Set(latin.getCharacterSet()),
    extended = new Set(ext.getCharacterSet());
  const fontFor = (c: string): PDFFont =>
    chars.has(c.codePointAt(0)!) ? latin : ext;
  const clean = (s: string) =>
    Array.from(s.replace(/[\u0000-\u0008\u000b-\u001f]/g, " "))
      .map((c) =>
        chars.has(c.codePointAt(0)!) || extended.has(c.codePointAt(0)!)
          ? c
          : "?",
      )
      .join("");
  const width = (s: string, size: number) =>
    Array.from(clean(s)).reduce(
      (n, c) => n + fontFor(c).widthOfTextAtSize(c, size),
      0,
    );
  let page: PDFPage,
    y = 0;
  function text(
    s: string,
    x: number,
    yy: number,
    size = 10,
    color = rgb(0.08, 0.14, 0.23),
  ) {
    let xx = x,
      run = "",
      font: PDFFont = latin;
    const flush = () => {
      if (run) {
        page.drawText(run, { x: xx, y: yy, size, font, color });
        xx += font.widthOfTextAtSize(run, size);
        run = "";
      }
    };
    for (const c of Array.from(clean(s))) {
      const next = fontFor(c);
      if (next !== font) {
        flush();
        font = next;
      }
      run += c;
    }
    flush();
  }
  function wrapped(s: string, max: number, size = 10) {
    const lines: string[] = [];
    for (const para of s.split("\n")) {
      let line = "";
      for (const c of Array.from(clean(para))) {
        if (width(line + c, size) > max && line) {
          lines.push(line);
          line = c;
        } else line += c;
      }
      lines.push(line);
    }
    return lines;
  }
  const columns = [
    { label: "Sıra / Ürün ve açıklama", x: 40, w: 205 },
    { label: "Ölçü / Adet", x: 250, w: 92 },
    { label: "Birim net/adet", x: 345, w: 67 },
    { label: "İnd. / KDV", x: 415, w: 57 },
    { label: "Toplam", x: 475, w: 80 },
  ];
  function tableHeader() {
    page.drawRectangle({
      x: 40,
      y: y - 6,
      width: 515,
      height: 25,
      color: rgb(0.94, 0.96, 0.98),
    });
    for (const c of columns) text(c.label, c.x + 3, y + 2, 8);
    y -= 28;
  }
  function newPage(table = false) {
    page = pdf.addPage([595.28, 841.89]);
    y = 796;
    page.drawRectangle({
      x: 40,
      y: 793,
      width: 28,
      height: 28,
      color: rgb(0.08, 0.14, 0.23),
    });
    page.drawCircle({
      x: 54,
      y: 807,
      size: 10,
      borderColor: rgb(0.05, 0.58, 0.54),
      borderWidth: 1,
    });
    page.drawSvgPath("M 10 0 L 5 12 L -7 17 L -2 5 Z", {
      x: 54,
      y: 814,
      scale: 0.7,
      color: rgb(0.05, 0.58, 0.54),
    });
    text(d.company.name, 78, 807, 13);
    text(
      `${d.demo ? "DEMO · " : ""}${d.draft ? "TASLAK · " : ""}${d.audience === "internal" ? "KURUM İÇİ MALİYET" : "TEKLİF VE SİPARİŞ FORMU"}`,
      40,
      775,
      10,
    );
    text("Yasal fatura değildir.", 40, 760, 9);
    y = 738;
    if (table) tableHeader();
  }
  function paragraph(s: string, size = 10) {
    for (const l of wrapped(s, 515, size)) {
      if (y < 65) newPage();
      text(l, 40, y, size);
      y -= size + 5;
    }
  }
  newPage();
  paragraph(
    `Belge: ${d.number} · Referans: ${d.reference} · Revizyon: ${d.revision}`,
  );
  paragraph(
    `Tarih: ${new Date(d.date.slice(0, 10) + "T12:00:00Z").toLocaleDateString("tr-TR")} · Durum: ${d.status}`,
  );
  paragraph(
    [
      d.company.activity,
      d.company.address,
      d.company.phone,
      d.company.email,
      d.company.website,
    ]
      .filter(Boolean)
      .join(" · "),
  );
  y -= 8;
  paragraph(
    `Müşteri: ${d.customer.name}${d.customer.contact ? " · " + d.customer.contact : ""}`,
    11,
  );
  paragraph(
    [d.customer.address, d.customer.phone, d.customer.email]
      .filter(Boolean)
      .join(" · "),
  );
  if (d.customer.taxId)
    paragraph(`Vergi: ${d.customer.taxOffice ?? ""} ${d.customer.taxId}`);
  y -= 12;
  paragraph(
    "Birim net fiyatlar ve ara toplam indirim sonrasıdır; satır yüzdesi uygulanmıştır.",
    8,
  );
  tableHeader();
  d.lines.forEach((l, i) => {
    const fields = [
      `${i + 1}. ${l.description}`,
      `${l.width} × ${l.height} cm\n${l.quantity} ${l.unit}`,
      l.unitPrice,
      `%${l.discount}\n${l.vat}`,
      l.total,
    ];
    const lists = fields.map((s, j) => wrapped(s, columns[j].w - 7, 9));
    for (let n = 0; n < Math.max(...lists.map((a) => a.length)); n++) {
      if (y < 75) newPage(true);
      for (let j = 0; j < columns.length; j++)
        if (lists[j][n]) text(lists[j][n], columns[j].x + 3, y, 9);
      y -= 13;
    }
    page.drawLine({
      start: { x: 40, y: y + 5 },
      end: { x: 555, y: y + 5 },
      thickness: 0.4,
      color: rgb(0.85, 0.88, 0.91),
    });
    y -= 9;
  });
  paragraph(
    `İndirim toplamı (uygulandı): ${d.totals.discount ?? "Tutar doğrulanamadı; satır yüzdesine bakın"} ${d.totals.currency}`,
  );
  paragraph(
    `Ara toplam (indirim sonrası): ${d.totals.net} ${d.totals.currency}`,
  );
  paragraph(`KDV: ${d.totals.vat} ${d.totals.currency}`);
  paragraph(`GENEL TOPLAM: ${d.totals.total} ${d.totals.currency}`, 12);
  paragraph(
    `Alınan ödeme: ${d.totals.paid ?? "Doğrulanamadı"} · Kalan: ${d.totals.remaining ?? "Doğrulanamadı"}`,
  );
  if (d.audience === "internal") {
    y -= 12;
    paragraph("GİZLİ · TAHMİNİ MALİYET VE İŞ KÂRI", 12);
    for (const r of d.internal.rows)
      paragraph(
        `${r.description}: ${r.quantity} × ${r.unitPrice} = ${r.cost} ${r.currency}`,
      );
    paragraph(
      `Toplam tahmini maliyet: ${d.internal.totalCost} USD · Satış net: ${d.internal.salesNet} USD`,
    );
    paragraph(
      `Tahmini iş kârı: ${d.internal.estimatedProfit} USD · Hedef oran: %${d.internal.targetPercent}`,
    );
    paragraph(
      `Snapshot USD/TRY: ${d.internal.rate} · Hesaplama: ${new Date(d.internal.calculatedAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}`,
    );
    paragraph(
      "Gerçekleşmiş üretim maliyeti veya kesin muhasebe kârı değildir.",
    );
  }
  for (const s of [
    `Notlar: ${d.notes || "—"}`,
    `Ödeme koşulları: ${d.paymentTerms || "Belirtilmedi"}`,
    `Geçerlilik: ${d.validUntil || "Belirtilmedi"} · Tahmini teslim: ${d.deliveryOn || "Belirtilmedi"}`,
    ...d.warnings,
  ])
    paragraph(s, 9);
  if (y < 130) newPage();
  y -= 20;
  paragraph("Teslim alan: ____________________   İmza: ____________________");
  paragraph("Teslim eden: ___________________   İmza: ____________________");
  const pages = pdf.getPages();
  for (let i = 0; i < pages.length; i++) {
    page = pages[i];
    text(
      `${d.demo ? "DEMO · " : ""}${d.audience === "internal" ? "İç kullanım · " : ""}${i + 1} / ${pages.length}`,
      40,
      30,
      8,
    );
  }
  pdf.setTitle(
    `${d.company.name} · ${d.audience === "internal" ? "Maliyet" : "Teklif"} · ${d.reference}`,
  );
  pdf.setAuthor(d.company.name);
  pdf.setSubject("Yasal fatura değildir");
  return pdf.save();
}
