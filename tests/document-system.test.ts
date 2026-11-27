// @vitest-environment node
import { expect, it } from "vitest";
import {
  customerDocument,
  internalDocument,
} from "../src/server/documents/dto";
import { renderDocumentPdf } from "../src/server/documents/pdf";
import { documentHtml } from "../src/lib/document-html";
import { sampleDocument } from "./helpers/test-document";
import { pdfText } from "./helpers/pdf-text";
import { POST } from "../src/app/api/documents/demo/route";
it("selects customer fields positively, dropping internal data at every boundary", () => {
  const s = sampleDocument();
  const p = customerDocument({
    ...s.document,
    internal: s.internal,
    costUsd: "SECRET",
    profit: "SECRET",
    customer: { ...s.customer, cost: "SECRET" },
    lines: s.document.lines.map((l) => ({
      ...l,
      internal: s.internal,
      cost: "SECRET",
    })),
  });
  expect(JSON.stringify(p)).not.toContain("SECRET");
  expect("internal" in p).toBe(false);
  expect(p.totals.total).toBe(s.document.totals.total);
});
it("escapes customer content and only emits internal cost HTML for the internal DTO", () => {
  const s = sampleDocument(),
    p = customerDocument({ ...s.document, notes: "<script>alert(1)</script>" });
  expect(documentHtml(p)).toContain("&lt;script&gt;");
  expect(documentHtml(p)).not.toContain("<script>");
  expect(documentHtml(p)).not.toContain("SECRET-COST");
  expect(documentHtml(internalDocument(s.document, s.internal))).toContain(
    "SECRET-COST",
  );
});
it("produces selectable Turkish A4 PDFs and excludes confidential costs from the actual customer PDF", async () => {
  const s = sampleDocument();
  const a = await pdfText(
      await renderDocumentPdf(customerDocument(s.document)),
    ),
    b = await pdfText(
      await renderDocumentPdf(internalDocument(s.document, s.internal)),
    );
  expect(a.text).toContain("Şeffaf folyo");
  expect(a.text).toContain("İğne, çığ, ölçü, ürün");
  expect(a.text).not.toContain("SECRET-COST");
  expect(b.text).toContain("SECRET-COST");
  expect(b.text).toContain("TAHMİNİ MALİYET");
  expect(a.sizes[0].width).toBeCloseTo(595.28);
  expect(a.sizes[0].height).toBeCloseTo(841.89);
}, 20000);
it("repeats table headers for multipage PDF instead of truncating long product lists", async () => {
  const s = sampleDocument();
  s.document.lines = Array.from({ length: 100 }, (_, i) => ({
    ...s.document.lines[0],
    description: `Sentetik satır ${i + 1} · Türkçe açıklama ve üretim bilgisi`,
  }));
  const result = await pdfText(
    await renderDocumentPdf(customerDocument(s.document)),
  );
  expect(result.pages).toBeGreaterThan(2);
  expect(result.text).toContain("Sentetik satır 100");
  expect(result.text.match(/Sıra \/ Ürün/g)?.length).toBeGreaterThan(1);
}, 20000);
it("forces demo/draft marking and never allows input to impersonate a finalized document", async () => {
  const s = sampleDocument();
  const r = await POST(
    new Request("http://local/api/documents/demo", {
      method: "POST",
      headers: { origin: "http://local" },
      body: JSON.stringify({
        document: {
          ...s.document,
          demo: false,
          draft: false,
          number: "TKL-2026-000001",
        },
        audience: "customer",
        internal: s.internal,
      }),
    }),
  );
  const p = await r.json();
  expect(r.status).toBe(200);
  expect(p.demo).toBe(true);
  expect(p.draft).toBe(true);
  expect(p.number).toBe("TASLAK");
  expect(JSON.stringify(p)).not.toContain("SECRET-COST");
});
it("rejects cross-origin demo document posts and oversized input", async () => {
  const r = await POST(
    new Request("http://local/api/documents/demo", {
      method: "POST",
      headers: { origin: "https://else.invalid" },
      body: "{}",
    }),
  );
  expect(r.status).toBe(403);
  const large = await POST(
    new Request("http://local/api/documents/demo", {
      method: "POST",
      headers: { origin: "http://local" },
      body: "x".repeat(250001),
    }),
  );
  expect(large.status).toBe(413);
});
import Decimal from "decimal.js";
import { saleDocument } from "../src/lib/document-adapters";
import { lineAmounts, saleAmounts } from "../src/lib/finance";
import type { SaleLine } from "../src/lib/types";
it("preserves existing dimensions, quantity, discount and VAT math in the sale document adapter", () => {
  const line: SaleLine = {
    id: "line",
    productId: "product",
    description: "Baskı",
    quantity: 2,
    width: 100,
    height: 200,
    price: 100,
    discount: 10,
    vat: 20,
    print: true,
  };
  const d = saleDocument(
    [line],
    { name: "Firma" },
    { name: "Müşteri" },
    "2026-11-26",
    "TRY",
  );
  const a = lineAmounts(line);
  expect(d.totals).toMatchObject({
    net: "360.00",
    vat: "72.00",
    total: "432.00",
    discount: "40.00",
    paid: null,
    remaining: null,
  });
  expect(d.lines[0]).toMatchObject({
    quantity: "2",
    unit: "adet",
    unitPrice: "180.000000",
  });
  expect(Number(d.lines[0].total)).toBe(a.total);
  expect(
    saleAmounts({ lines: [line], payments: [], currency: "TRY" }, []).total,
  ).toBe(Number(d.totals.total));
});
it("does not recalculate archived prices from a changed rate or catalog", () => {
  const s = sampleDocument();
  const saved = customerDocument(s.document),
    before = JSON.stringify(saved);
  s.snapshot.rate.value = 999;
  s.snapshot.materials[0].unitCostUsd = 999;
  expect(JSON.stringify(saved)).toBe(before);
  expect(new Decimal(saved.totals.total).gt(0)).toBe(true);
});
it("uses the actual Host for same-origin demo requests when Next has an internal loopback URL", async () => {
  const s = sampleDocument();
  const r = await POST(
    new Request("http://localhost:3000/api/documents/demo", {
      method: "POST",
      headers: { origin: "http://127.0.0.1:3220", host: "127.0.0.1:3220" },
      body: JSON.stringify({ document: s.document, audience: "customer" }),
    }),
  );
  expect(r.status).toBe(200);
});
