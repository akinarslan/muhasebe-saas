import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import Decimal from "decimal.js";
import { PDFDocument } from "pdf-lib";
import { pdfText } from "../../tests/helpers/pdf-text";

export function xlsxMembers(bytes: Buffer) {
  const files: Record<string, string> = {};
  let offset = 0;
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    const size = bytes.readUInt32LE(offset + 18),
      nameLength = bytes.readUInt16LE(offset + 26),
      extra = bytes.readUInt16LE(offset + 28),
      start = offset + 30 + nameLength + extra;
    const name = bytes
      .subarray(offset + 30, offset + 30 + nameLength)
      .toString("utf8");
    files[name] = inflateRawSync(bytes.subarray(start, start + size)).toString(
      "utf8",
    );
    offset = start + size;
  }
  assert.equal(bytes.readUInt32LE(offset), 0x02014b50);
  return files;
}
function csvRows(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && c === ";") {
      row.push(value);
      value = "";
    } else if (!quoted && (c === "\r" || c === "\n")) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows;
}
export async function checkStatementExport(
  format: string,
  bytes: Buffer,
  expected: {
    opening: string;
    closing: string;
    debit: string;
    credit: string;
    total: number;
    party: string;
  },
) {
  const money = (v: string) => new Decimal(v).toFixed(2);
  if (format === "csv") {
    const rows = csvRows(bytes.toString("utf8").replace(/^\uFEFF/, ""));
    const summary = rows.findIndex((r) => r[0] === "Özet"),
      detail = rows.findIndex((r) => r[0] === "Detay");
    assert.ok(summary >= 0 && detail > summary);
    const summaryRow = rows[summary + 2];
    assert.deepEqual(
      summaryRow.slice(1, 5).map(money),
      [expected.opening, expected.debit, expected.credit, expected.closing].map(
        money,
      ),
    );
    const data = rows.slice(detail + 2).filter((r) => r.length > 1);
    assert.equal(data.length, expected.total);
    const columns = rows[detail + 1],
      debit = columns.indexOf("Borç"),
      credit = columns.indexOf("Alacak"),
      balance = columns.indexOf("Bakiye");
    let running = new Decimal(expected.opening);
    for (const r of data) {
      running = running.plus(
        new Decimal(r[debit])
          .minus(r[credit])
          .times(expected.party === "SUPPLIER" ? -1 : 1),
      );
      assert.equal(running.toFixed(2), money(r[balance]));
    }
    assert.equal(running.toFixed(2), money(expected.closing));
  } else if (format === "xlsx") {
    const files = xlsxMembers(bytes),
      summary = files["xl/worksheets/sheet1.xml"],
      detail = files["xl/worksheets/sheet2.xml"];
    assert.ok(files["[Content_Types].xml"]);
    assert.ok(!Object.values(files).some((xml) => /<f[ >]/.test(xml)));
    assert.match(detail, /pane ySplit="5"/);
    assert.match(detail, /<autoFilter/);
    const get = (xml: string, cell: string) => {
      const match = xml.match(
        new RegExp('<c r="' + cell + '"[^>]*t="n"[^>]*><v>([^<]+)</v>'),
      );
      assert.ok(match, `NUMERIC_CELL_${cell}`);
      return money(match[1]);
    };
    for (const [cell, value] of [
      ["B6", expected.opening],
      ["C6", expected.debit],
      ["D6", expected.credit],
      ["E6", expected.closing],
    ])
      assert.equal(get(summary, cell), money(value));
    assert.equal((detail.match(/<row r=/g) ?? []).length - 5, expected.total);
    assert.equal(
      get(detail, "H" + (expected.total + 5)),
      money(expected.closing),
    );
    assert.match(detail, /s="2" t="n"/);
  } else {
    const pdf = await PDFDocument.load(bytes);
    assert.ok(pdf.getPageCount() > 1);
    const { text } = await pdfText(bytes);
    const displayed = money(expected.closing)
      .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
      .replace(/\.(\d{2})$/, ",$1");
    assert.ok(text.includes("Cari hesap ekstresi"));
    assert.ok(text.includes(displayed));
    assert.ok(text.includes("Sayfa"));
    assert.ok(text.includes("Kapanış"));
    for (const p of pdf.getPages())
      assert.equal(Math.round(Math.min(p.getWidth(), p.getHeight())), 595);
  }
}
