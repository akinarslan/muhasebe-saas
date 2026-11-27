import { customerDocument, internalDocument } from "@/server/documents/dto";
import { renderDocumentPdf, documentFilename } from "@/server/documents/pdf";
export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    const url = new URL(request.url),
      origin = new URL(request.headers.get("origin") ?? "about:blank");
    const host = request.headers.get("host") ?? url.host;
    if (origin.host !== host || origin.protocol !== url.protocol)
      return Response.json({ error: "ORIGIN_REJECTED" }, { status: 403 });
    const raw = await request.text();
    if (raw.length > 250000)
      return Response.json({ error: "BODY_TOO_LARGE" }, { status: 413 });
    const input = JSON.parse(raw);
    const base = customerDocument({
      ...input.document,
      demo: true,
      draft: true,
      number: "TASLAK",
      status: "Demo belge taslağı",
    });
    const doc =
      input.audience === "internal"
        ? internalDocument(base, input.internal)
        : base;
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (new URL(request.url).searchParams.get("format") !== "pdf")
      return Response.json(doc, { headers });
    return new Response(new Uint8Array(await renderDocumentPdf(doc)), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${documentFilename(doc)}"`,
      },
    });
  } catch {
    return Response.json(
      { error: "DOCUMENT_INVALID" },
      { status: 422, headers: { "Cache-Control": "no-store" } },
    );
  }
}
