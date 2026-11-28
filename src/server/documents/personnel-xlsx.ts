import { deflateRawSync } from "node:zlib";
import Decimal from "decimal.js";
import type {
  PersonnelReportDocument,
  ReportCellType,
} from "@/lib/employee-finance-report";

const xml = (text: string) =>
  text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
const col = (value: number): string =>
  value < 26
    ? String.fromCharCode(65 + value)
    : col(Math.floor(value / 26) - 1) + col(value % 26);
const namespace = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++)
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
// Bounded, static member names. Plain deflate ZIP; no macros, links, formula parts or ZIP64.
export function reportZip(files: Record<string, string>) {
  const bodies: Buffer[] = [],
    directory: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    if (!/^[a-zA-Z0-9_./\[\]-]+$/.test(name) || name.includes(".."))
      throw Error("INVALID_REPORT_MEMBER");
    const filename = Buffer.from(name),
      raw = Buffer.from(content, "utf8"),
      compressed = deflateRawSync(raw),
      crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(33, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    bodies.push(local, filename, compressed);
    directory.push(central, filename);
    offset += local.length + filename.length + compressed.length;
  }
  const dir = Buffer.concat(directory),
    end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, dir, end]);
}
function cell(
  reference: string,
  value: string | null,
  type: ReportCellType,
  header = false,
) {
  if (value === null) return `<c r="${reference}"/>`;
  if (type === "money") {
    const n = new Decimal(value);
    if (!n.isFinite() || n.toSignificantDigits(15).toFixed(2) !== n.toFixed(2))
      throw Error("XLSX_PRECISION_LIMIT");
    return `<c r="${reference}" s="1" t="n"><v>${n.toFixed(2)}</v></c>`;
  }
  if (type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(value))
    return `<c r="${reference}" s="2" t="n"><v>${(Date.parse(value + "T00:00:00Z") - Date.UTC(1899, 11, 30)) / 86400000}</v></c>`;
  // inlineStr is text even when it begins with =, +, -, @; never emit <f>.
  return `<c r="${reference}" s="${header ? 3 : 0}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}
export function renderPersonnelXlsx(document: PersonnelReportDocument) {
  if (
    document.sheets.length > 10 ||
    document.sheets.some((s) => s.rows.length > 5000 || s.columns.length > 40)
  )
    throw Error("REPORT_EXPORT_LIMIT");
  const files: Record<string, string> = {};
  files["[Content_Types].xml"] =
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${document.sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
  files["_rels/.rels"] =
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  files["xl/workbook.xml"] =
    `<workbook xmlns="${namespace}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${document.sheets.map((s, i) => `<sheet name="${xml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  files["xl/_rels/workbook.xml.rels"] =
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${document.sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="styles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  files["xl/styles.xml"] =
    `<styleSheet xmlns="${namespace}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00;[Red]-#,##0.00"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFF5CC65"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF101B2D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  document.sheets.forEach((sheet, index) => {
    const header = [
      document.title + " — " + document.company,
      document.from + " / " + document.through,
      document.generatedAt + " — " + document.scope,
      document.notice,
    ];
    const metadata = header
      .map(
        (text, i) =>
          `<row r="${i + 1}">${cell("A" + (i + 1), text, "text")}</row>`,
      )
      .join("");
    const headings = `<row r="5">${sheet.columns.map((c, i) => cell(col(i) + "5", c.label, "text", true)).join("")}</row>`;
    const rows = sheet.rows
      .map(
        (row, r) =>
          `<row r="${r + 6}">${sheet.columns.map((column, c) => cell(col(c) + (r + 6), row[column.key] ?? null, column.type)).join("")}</row>`,
      )
      .join("");
    files[`xl/worksheets/sheet${index + 1}.xml`] =
      `<worksheet xmlns="${namespace}"><dimension ref="A1:${col(sheet.columns.length - 1)}${sheet.rows.length + 5}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="5" topLeftCell="A6" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${sheet.columns.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? (c.type === "money" ? 21 : 28)}" customWidth="1"/>`).join("")}</cols><sheetData>${metadata}${headings}${rows}</sheetData><autoFilter ref="A5:${col(sheet.columns.length - 1)}${sheet.rows.length + 5}"/><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>`;
  });
  return reportZip(files);
}

export function renderPersonnelCsv(document: PersonnelReportDocument) {
  const quote = (v: string | null, type: ReportCellType) =>
    '"' +
    (type === "text" && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r\n])/.test(v ?? "")
      ? "'" + (v ?? "")
      : (v ?? "")
    ).replaceAll('"', '""') +
    '"';
  return (
    "\uFEFF" +
    [
      quote(document.title + " — " + document.company, "text"),
      quote(
        document.from + " / " + document.through + " — " + document.scope,
        "text",
      ),
      ...(document.includeNoticeInCsv ? [quote(document.notice,"text")] : []),
      ...document.sheets.flatMap((sheet) => [
        quote(sheet.name, "text"),
        sheet.columns.map((c) => quote(c.label, "text")).join(";"),
        ...sheet.rows.map((row) =>
          sheet.columns.map((c) => quote(row[c.key] ?? null, c.type)).join(";"),
        ),
        "",
      ]),
    ].join("\r\n")
  );
}
