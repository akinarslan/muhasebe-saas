import { readPrintable } from "@/server/documents/read";
import { renderDocumentPdf, documentFilename } from "@/server/documents/pdf";
import { AccessError } from "@/server/authorization/context";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(
  request: Request,
  { params }: { params: Promise<{ kind: string; id: string }> },
) {
  try {
    const { kind, id } = await params;
    const query = new URL(request.url).searchParams;
    const doc = await readPrintable(request.headers, kind, id, query);
    const headers = {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (query.get("format") !== "pdf") return Response.json(doc, { headers });
    return new Response(new Uint8Array(await renderDocumentPdf(doc)), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${documentFilename(doc)}"`,
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof AccessError ? e.reason : "DOCUMENT_UNAVAILABLE" },
      {
        status: e instanceof AccessError ? e.status : 422,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
