import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveAllowedMimeType } from "@/lib/shipments/document-validation";

type DocumentSource = "shipment" | "company";

interface DocumentMetadataRow {
  id: string;
  file_path: string | null;
  file_name: string | null;
  mime_type: string | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildContentDisposition(fileName: string | null): string {
  const safeFallback =
    (fileName || "document.pdf").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") ||
    "document.pdf";
  const encoded = encodeURIComponent(fileName || "document.pdf");
  return `inline; filename="${safeFallback}"; filename*=UTF-8''${encoded}`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!id || !UUID_REGEX.test(id)) {
    return NextResponse.json(
      { error: "معرف المستند غير صالح." },
      { status: 400 },
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول لعرض هذا المستند." },
      { status: 401 },
    );
  }

  const sourceParam = request.nextUrl.searchParams.get("source");
  const requestedSource: DocumentSource | null =
    sourceParam === "company"
      ? "company"
      : sourceParam === "shipment"
        ? "shipment"
        : null;

  let row: DocumentMetadataRow | null = null;
  let bucket: "documents" | "company-documents" = "documents";

  if (requestedSource === "shipment" || requestedSource === null) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from("documents") as any)
      .select("id, file_path, file_name, mime_type")
      .eq("id", id)
      .maybeSingle();

    if (!error && data) {
      row = data as DocumentMetadataRow;
      bucket = "documents";
    }
  }

  if (!row && (requestedSource === "company" || requestedSource === null)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from("company_documents") as any)
      .select("id, file_path, file_name, mime_type")
      .eq("id", id)
      .maybeSingle();

    if (!error && data) {
      row = data as DocumentMetadataRow;
      bucket = "company-documents";
    }
  }

  if (!row || !row.file_path) {
    return NextResponse.json(
      { error: "المستند غير موجود أو غير مصرح بالوصول إليه." },
      { status: 404 },
    );
  }

  const admin = createAdminClient();
  const { data: blob, error: downloadError } = await admin.storage
    .from(bucket)
    .download(row.file_path);

  if (downloadError || !blob) {
    console.error("[api/documents/preview] Storage download failed:", {
      id,
      bucket,
      filePath: row.file_path,
      error: downloadError?.message,
    });
    return NextResponse.json(
      { error: "تعذر تحميل ملف المستند من التخزين." },
      { status: 404 },
    );
  }

  const resolvedMime =
    resolveAllowedMimeType({
      name: row.file_name || row.file_path,
      type: row.mime_type || "",
    }) ||
    (row.mime_type && row.mime_type !== "application/octet-stream"
      ? row.mime_type
      : "application/pdf");

  const arrayBuffer = await blob.arrayBuffer();

  return new NextResponse(arrayBuffer, {
    status: 200,
    headers: {
      "Content-Type": resolvedMime,
      "Content-Disposition": buildContentDisposition(row.file_name),
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
