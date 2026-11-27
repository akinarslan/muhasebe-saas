// @vitest-environment node
import { it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { renderPersonnelPdf } from "@/server/documents/personnel-pdf";
import { pdfDocument } from "./helpers/personnel-report";
import { pdfText } from "./helpers/pdf-text";
it("renders real multipage Turkish A4 PDF with repeated headers, page numbers and exact amounts", async () => {
  const bytes = await renderPersonnelPdf(pdfDocument(80));
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBeGreaterThan(2);
  const text = (await pdfText(bytes)).text.replace(/\s/g, "");
  expect(text).toContain("ÇağrıIşık");
  expect(text).toContain("40.000,00");
  expect(text).toContain("ÇığŞirketi");
  expect(text.match(/Personel/g)?.length).toBeGreaterThan(2);
  expect(text).toContain("Sayfa1/");
  expect(Math.round(pdf.getPage(0).getWidth())).toBe(595);
});
