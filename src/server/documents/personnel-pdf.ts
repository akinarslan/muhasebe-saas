import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { PersonnelReportDocument } from "@/lib/employee-finance-report";
import { financeMoney } from "@/lib/cloud/finance-ui";

// Same pdf-lib/fontkit and OFL Turkish font asset used by DOC; no new dependency/logo.
export async function renderPersonnelPdf(document: PersonnelReportDocument) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(
    await readFile(
      path.join(process.cwd(), "public/fonts/geist-pdf-regular.ttf"),
    ),
    { subset: true },
  );
  const supported = new Set(font.getCharacterSet());
  const clean = (text: string) =>
    Array.from(text.replace(/[\u0000-\u001f]/g, " "))
      .map((c) => (supported.has(c.codePointAt(0)!) ? c : "?"))
      .join("");
  const wrap = (text: string, width: number, size: number) => {
    const result: string[] = [];
    let line = "";
    for (const c of Array.from(clean(text))) {
      if (line && font.widthOfTextAtSize(line + c, size) > width) {
        result.push(line);
        line = c;
      } else line += c;
    }
    result.push(line);
    return result;
  };
  // Wide financial reports use column bands, retaining identifiers on each band.
  // This keeps monetary values readable on A4 instead of shrinking eighteen columns.
  const printableSheets = document.sheets.flatMap((sheet) => {
    if (sheet.columns.length <= 9) return [sheet];
    const identifiers = sheet.columns[1]?.type === "text" ? 2 : 1;
    const fixed = document.repeatColumns
        ? sheet.columns
            .filter((c) => document.repeatColumns!.includes(c.key))
            .slice(0, 3)
        : sheet.columns.slice(0, identifiers),
      remaining = sheet.columns.filter((c) => !fixed.includes(c)),
      capacity = 9 - fixed.length;
    return Array.from(
      { length: Math.ceil(remaining.length / capacity) },
      (_, index) => ({
        ...sheet,
        name: `${sheet.name} (${index + 1}/${Math.ceil(remaining.length / capacity)})`,
        columns: [
          ...fixed,
          ...remaining.slice(index * capacity, (index + 1) * capacity),
        ],
      }),
    );
  });
  for (const sheet of printableSheets) {
    const landscape = sheet.columns.length > 5,
      w = landscape ? 841.89 : 595.28,
      h = landscape ? 595.28 : 841.89;
    const left = 30,
      usable = w - left * 2,
      weight = sheet.columns.reduce((n, c) => n + (c.width ?? 20), 0);
    const widths = sheet.columns.map(
      (c) => ((c.width ?? 20) * usable) / weight,
    );
    const size = sheet.columns.length > 10 ? 7 : 9,
      lineHeight = size + 3;
    let page = pdf.addPage([w, h]),
      y = h - 30;
    const text = (value: string, x: number, yy: number, s = size) =>
      page.drawText(clean(value), {
        x,
        y: yy,
        size: s,
        font,
        color: rgb(0.06, 0.11, 0.18),
      });
    const header = () => {
      y = h - 30;
      for (const line of wrap("PUSULA · " + document.company, usable, 12)) {
        text(line, left, y, 12);
        y -= 16;
      }
      y -= 4;
      for (const line of wrap(
        document.title + " — " + sheet.name,
        usable,
        11,
      )) {
        text(line, left, y, 11);
        y -= 14;
      }
      y -= 3;
      for (const line of wrap(
        document.from +
          " / " +
          document.through +
          " · " +
          (document.currencyLabel ?? "TRY") +
          " · " +
          document.scope,
        usable,
        8,
      )) {
        text(line, left, y, 8);
        y -= 11;
      }
      y -= 3;
      text("Oluşturulma: " + document.generatedAt, left, y, 8);
      y -= 14;
      for (const line of wrap(document.notice, usable, 7)) {
        text(line, left, y, 7);
        y -= 10;
      }
      y -= 8;
      const lines = sheet.columns.map((c, i) =>
        wrap(c.label, widths[i] - 8, size),
      );
      const height = Math.max(...lines.map((x) => x.length)) * lineHeight + 12;
      page.drawRectangle({
        x: left,
        y: y - height + 4,
        width: usable,
        height,
        color: rgb(0.9, 0.94, 0.96),
      });
      let x = left;
      lines.forEach((cell, i) => {
        cell.forEach((line, r) => text(line, x + 4, y - r * lineHeight - 5));
        x += widths[i];
      });
      y -= height + 5;
    };
    header();
    for (const row of sheet.rows) {
      const lines = sheet.columns.map((c, i) =>
        wrap(
          c.type === "money" && row[c.key] !== null && row[c.key] !== undefined
            ? financeMoney(row[c.key]!).replace(/ TL$/, "")
            : (row[c.key] ?? "—"),
          widths[i] - 8,
          size,
        ),
      );
      const height = Math.max(...lines.map((x) => x.length)) * lineHeight + 12;
      if (height > h - 190) throw Error("PDF_ROW_TOO_LARGE");
      if (y - height < 40) {
        page = pdf.addPage([w, h]);
        header();
        if (y - height < 40) throw Error("PDF_ROW_TOO_LARGE");
      }
      let x = left;
      lines.forEach((cell, i) => {
        cell.forEach((line, r) => text(line, x + 4, y - r * lineHeight - 5));
        x += widths[i];
      });
      y -= height;
      page.drawLine({
        start: { x: left, y: y + 5 },
        end: { x: w - left, y: y + 5 },
        thickness: 0.35,
        color: rgb(0.7, 0.76, 0.8),
      });
    }
  }
  pdf.getPages().forEach((page, index) =>
    page.drawText(`Sayfa ${index + 1} / ${pdf.getPageCount()}`, {
      x: 30,
      y: 20,
      size: 8,
      font,
    }),
  );
  pdf.setTitle(document.title);
  pdf.setAuthor("PUSULA");
  return pdf.save();
}
