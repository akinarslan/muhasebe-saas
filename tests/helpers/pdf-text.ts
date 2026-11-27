import {
  PDFDocument,
  PDFDict,
  PDFName,
  PDFRawStream,
  PDFArray,
  decodePDFRawStream,
} from "pdf-lib";
export async function pdfText(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  let result = "";
  for (const page of pdf.getPages()) {
    const resources = page.node.Resources(),
      fonts = resources?.lookup(PDFName.of("Font"), PDFDict);
    const maps: Record<string, Map<string, string>> = {};
    for (const [key, ref] of fonts?.entries() ?? []) {
      const dict = pdf.context.lookup(ref, PDFDict),
        stream = dict.lookup(PDFName.of("ToUnicode"));
      if (!(stream instanceof PDFRawStream)) continue;
      const cmap = new TextDecoder().decode(
        decodePDFRawStream(stream).decode(),
      );
      const map = new Map<string, string>();
      for (const section of cmap.matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
        for (const pair of section[1].matchAll(
          /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g,
        )) {
          const units = pair[2].match(/.{4}/g) ?? [];
          map.set(
            pair[1].toUpperCase(),
            units.map((x) => String.fromCharCode(parseInt(x, 16))).join(""),
          );
        }
      maps[key.asString().slice(1)] = map;
    }
    const contents = page.node.Contents(),
      streams =
        contents instanceof PDFArray
          ? contents.asArray().map((r) => pdf.context.lookup(r))
          : [contents];
    let font = "";
    for (const stream of streams) {
      if (!(stream instanceof PDFRawStream)) continue;
      const ops = new TextDecoder().decode(decodePDFRawStream(stream).decode());
      for (const match of ops.matchAll(
        /\/([^\s]+)\s+[\d.]+\s+Tf|<([0-9A-Fa-f]+)>\s*Tj/g,
      )) {
        if (match[1]) font = match[1];
        else
          result += (match[2].match(/.{4}/g) ?? [])
            .map((code) => maps[font]?.get(code.toUpperCase()) ?? "?")
            .join("");
      }
    }
    result += "\n";
  }
  return {
    text: result,
    pages: pdf.getPageCount(),
    sizes: pdf.getPages().map((p) => p.getSize()),
  };
}
