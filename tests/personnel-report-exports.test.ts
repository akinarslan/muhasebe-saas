import { it, expect } from "vitest";
import { inflateRawSync, crc32 } from "node:zlib";

import {
  renderPersonnelXlsx,
  renderPersonnelCsv,
} from "@/server/documents/personnel-xlsx";

import { pdfDocument } from "./helpers/personnel-report";

export function unzipReport(bytes: Buffer) {
  const members: Record<string, string> = {};
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18),
      plain = bytes.readUInt32LE(offset + 22),
      nameLength = bytes.readUInt16LE(offset + 26),
      extra = bytes.readUInt16LE(offset + 28),
      name = bytes
        .subarray(offset + 30, offset + 30 + nameLength)
        .toString("utf8"),
      start = offset + 30 + nameLength + extra;
    const raw = inflateRawSync(bytes.subarray(start, start + size));
    expect(raw.length).toBe(plain);
    expect(crc32(raw)).toBe(bytes.readUInt32LE(offset + 14));
    members[name] = raw.toString("utf8");
    offset = start + size;
  }
  expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
  return members;
}
it("creates actual OOXML with relationships, typed amounts/dates, frozen header and safe literal text", () => {
  const bytes = renderPersonnelXlsx(pdfDocument());
  expect(bytes.subarray(0, 2).toString()).toBe("PK");
  const files = unzipReport(bytes);
  expect(files["[Content_Types].xml"]).toContain(
    "spreadsheetml.sheet.main+xml",
  );
  expect(files["xl/workbook.xml"]).toContain('name="Özet"');
  expect(files["xl/_rels/workbook.xml.rels"]).toContain(
    "worksheets/sheet2.xml",
  );
  for (const text of Object.values(files)) {
    const xml = new DOMParser().parseFromString(text, "application/xml");
    expect(xml.querySelector("parsererror")).toBeNull();
    expect(xml.getElementsByTagName("f").length).toBe(0);
  }
  const sheet = new DOMParser().parseFromString(
    files["xl/worksheets/sheet1.xml"],
    "application/xml",
  );
  expect(sheet.querySelector('c[r="C6"]')?.getAttribute("t")).toBe("n");
  expect(sheet.querySelector('c[r="C6"] v')?.textContent).toBe("40000.00");
  expect(sheet.querySelector('c[r="B6"]')?.getAttribute("s")).toBe("2");
  expect(sheet.querySelector("pane")?.getAttribute("ySplit")).toBe("5");
  expect(sheet.querySelector("autoFilter")?.getAttribute("ref")).toBe("A5:C7");
  expect(files["xl/worksheets/sheet2.xml"]).toContain("=HYPERLINK");
  expect(files["xl/worksheets/sheet2.xml"]).toContain("<v>-50.25</v>");
});
it("rejects a monetary value Excel cannot preserve at its fifteen-significant-digit precision", () => {
  const document = pdfDocument();
  document.sheets[0].rows[0].amount = "99999999999999.99";
  expect(() => renderPersonnelXlsx(document)).toThrow("XLSX_PRECISION_LIMIT");
});
it("protects CSV text formula prefixes while retaining genuine numeric negatives", () => {
  const csv = renderPersonnelCsv(pdfDocument());
  expect(csv).toContain("\"'=HYPERLINK");
  expect(csv).toContain('"\'+Komut"');
  expect(csv).toContain('"-50.25"');
  const document=pdfDocument();document.sheets[0].rows[0].name='  =HYPERLINK("x")';
  expect(renderPersonnelCsv(document)).toContain('"\'  =HYPERLINK');
});
