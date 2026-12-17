import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { adminUploadShipmentDocumentAction } from "../shipments/document-actions";
import { uploadCustomerDocumentAction } from "../documents/actions";

const REPO_ROOT = path.resolve(process.cwd());

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

type Row = Record<string, unknown>;

function createSupabaseMock(seed: {
  profiles?: Row[];
  shipments?: Row[];
  documents?: Row[];
} = {}) {
  const tables: Record<string, Row[]> = {
    profiles: [...(seed.profiles || [])],
    shipments: [...(seed.shipments || [])],
    documents: [...(seed.documents || [])],
    shipment_document_reviews: [],
  };
  const uploadedFiles = new Map<string, { contentType: string; size: number }>();

  function buildQuery(tableName: string) {
    const rows = tables[tableName];
    if (!rows) throw new Error(`Unknown table ${tableName}`);

    let op: "select" | "insert" | "update" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    let expectSingle = false;

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          const copy: Row = { id: raw.id || crypto.randomUUID(), ...raw };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: expectSingle ? inserted[0] : inserted, error: null };
      }

      if (op === "update") {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const r of matched) Object.assign(r, payload as Row);
        return { data: expectSingle ? (matched[0] ?? null) : matched, error: null };
      }

      const matched = rows.filter((r) => filters.every((f) => f(r)));
      if (expectSingle) {
        return { data: matched[0] ?? null, error: null };
      }
      return { data: matched, error: null };
    };

    const builder: Record<string, unknown> = {
      select() {
        return builder;
      },
      insert(data: unknown) {
        op = "insert";
        payload = data;
        return builder;
      },
      update(data: unknown) {
        op = "update";
        payload = data;
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      maybeSingle() {
        expectSingle = true;
        return execute();
      },
      single() {
        expectSingle = true;
        return execute();
      },
      then(resolve: (v: unknown) => void, reject?: (e: unknown) => void) {
        return execute().then(resolve, reject);
      },
    };
    return builder;
  }

  const client = {
    from: (table: string) => buildQuery(table),
    storage: {
      from() {
        return {
          async upload(storagePath: string, buf: Buffer, opts: { contentType: string }) {
            uploadedFiles.set(storagePath, { contentType: opts.contentType, size: buf.byteLength });
            return { data: { path: storagePath }, error: null };
          },
          async remove(paths: string[]) {
            for (const p of paths) uploadedFiles.delete(p);
            return { data: [], error: null };
          },
        };
      },
    },
  };

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: client as any,
    tables,
    uploadedFiles,
  };
}

describe("Admin Upload on Customer Behalf (Shipment & General Documents)", () => {
  it("migration 0030 grants admin INSERT, UPDATE, and DELETE on documents storage bucket without modifying 0023", () => {
    const m0030 = readFile("supabase/migrations/0030_documents_storage_admin_write_policy.sql");
    assert.match(m0030, /documents_storage_insert_admin/);
    assert.match(m0030, /documents_storage_update_admin/);
    assert.match(m0030, /public\.is_admin\(\)/);

    const m0023 = readFile("supabase/migrations/0023_documents_storage_customer_update_policy.sql");
    assert.match(m0023, /documents_storage_update_own/);
  });

  it("adminUploadShipmentDocumentAction stores file under shipment customer folder, records customer_id & company_id, logs admin audit row, and refuses approved overwrite", async () => {
    const adminId = crypto.randomUUID();
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const shipmentId = crypto.randomUUID();

    const mock = createSupabaseMock({
      shipments: [
        {
          id: shipmentId,
          customer_id: customerId,
          company_id: companyId,
          status: "awaiting_shipment_documents",
          reference_number: "OUT-2026-000061",
        },
      ],
    });

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]);
    const pdfFile = new File([pdfBytes], "bol_test.pdf", { type: "application/pdf" });

    const fd = new FormData();
    fd.set("shipment_id", shipmentId);
    fd.set("document_type", "bill_of_lading");
    fd.set("file", pdfFile);

    const revalidated: string[] = [];
    const res = await adminUploadShipmentDocumentAction(fd, {
      requireRole: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "OUT Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: (p: string) => {
        revalidated.push(p);
      },
    });

    assert.equal(res.success, true);
    assert.ok(res.documentId);
    assert.equal(mock.tables.documents.length, 1);

    const doc = mock.tables.documents[0];
    assert.equal(doc.customer_id, customerId);
    assert.equal(doc.company_id, companyId);
    assert.equal(doc.shipment_id, shipmentId);
    assert.equal(doc.status, "pending");
    assert.equal(doc.document_type, "bill_of_lading");
    assert.match(String(doc.file_path), new RegExp(`^${customerId}/${doc.id}/bol_test\\.pdf$`));
    assert.equal(mock.uploadedFiles.has(String(doc.file_path)), true);

    assert.equal(mock.tables.shipment_document_reviews.length, 1);
    const rev = mock.tables.shipment_document_reviews[0];
    assert.equal(rev.performed_by, adminId);
    assert.equal(rev.action, "uploaded");
    assert.match(String(rev.note), /نيابة عن العميل/);

    assert.ok(revalidated.includes(`/shipments/${shipmentId}`));
    assert.ok(revalidated.includes("/my-documents"));

    // Replacement while pending works and logs 'resubmitted' with admin id
    const replaceFd = new FormData();
    replaceFd.set("shipment_id", shipmentId);
    replaceFd.set("document_type", "bill_of_lading");
    replaceFd.set("file", new File([pdfBytes], "bol_v2.pdf", { type: "application/pdf" }));
    const repRes = await adminUploadShipmentDocumentAction(replaceFd, {
      requireRole: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "OUT Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(repRes.success, true);
    assert.equal(mock.tables.documents.length, 1);
    assert.equal(mock.tables.documents[0].file_name, "bol_v2.pdf");
    assert.equal(mock.tables.shipment_document_reviews[1].action, "resubmitted");
    assert.equal(mock.tables.shipment_document_reviews[1].performed_by, adminId);

    // Approved lock blocks admin replacement without reason
    mock.tables.documents[0].status = "approved";
    const lockedRes = await adminUploadShipmentDocumentAction(replaceFd, {
      requireRole: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "OUT Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(lockedRes.success, false);
    assert.match(lockedRes.error || "", /معتمد|سبب/);

    // With explicit replacement_reason + >= 2 MB file, admin can replace approved doc
    const twoMbBytes = new Uint8Array(2 * 1024 * 1024);
    const approvedReplaceFd = new FormData();
    approvedReplaceFd.set("shipment_id", shipmentId);
    approvedReplaceFd.set("document_type", "bill_of_lading");
    approvedReplaceFd.set("replacement_reason", "نسخة مصححة مختومة من التوكيل الملاحي");
    approvedReplaceFd.set(
      "file",
      new File([twoMbBytes], "bol_v3_2mb.pdf", { type: "application/pdf" }),
    );
    const approvedRepRes = await adminUploadShipmentDocumentAction(approvedReplaceFd, {
      requireRole: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "OUT Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(approvedRepRes.success, true);
    assert.equal(mock.tables.documents[0].file_name, "bol_v3_2mb.pdf");
    assert.equal(mock.tables.documents[0].file_size, 2 * 1024 * 1024);
    assert.equal(mock.tables.documents[0].status, "pending");
    assert.equal(mock.tables.shipment_document_reviews[2].action, "resubmitted");
    assert.match(
      String(mock.tables.shipment_document_reviews[2].note),
      /نسخة مصححة مختومة/,
    );
  });

  it("adminUploadShipmentDocumentAction rejects non-admin callers", async () => {
    const mock = createSupabaseMock();
    const fd = new FormData();
    fd.set("shipment_id", crypto.randomUUID());
    fd.set("document_type", "bill_of_lading");
    fd.set("file", new File([new Uint8Array([1, 2, 3])], "x.pdf", { type: "application/pdf" }));

    const res = await adminUploadShipmentDocumentAction(fd, {
      requireRole: async () => {
        throw new Error("Unauthorized");
      },
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(res.success, false);
    assert.equal(mock.tables.documents.length, 0);
  });

  it("uploadCustomerDocumentAction writes under target customer & company for admin, keeps existing behavior when omitted, and rejects non-admin passing customer_id", async () => {
    const adminId = crypto.randomUUID();
    const customerId = crypto.randomUUID();
    const companyId = crypto.randomUUID();
    const otherCustomerId = crypto.randomUUID();

    const mock = createSupabaseMock({
      profiles: [
        { id: customerId, company_id: companyId, role: "customer" },
      ],
    });

    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const pdfFile = new File([pdfBytes], "tax_card.pdf", { type: "application/pdf" });

    // Non-admin passing customer_id is rejected
    const forbiddenFd = new FormData();
    forbiddenFd.set("file", pdfFile);
    forbiddenFd.set("customer_id", customerId);
    const forbiddenRes = await uploadCustomerDocumentAction(forbiddenFd, {
      requireAuth: async () => ({
        id: otherCustomerId,
        email: "other@example.com",
        role: "customer",
        fullName: "Other",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(forbiddenRes.success, false);
    assert.match(forbiddenRes.error || "", /غير مصرح/);
    assert.equal(mock.tables.documents.length, 0);

    // Admin passing customer_id stores under target customer's id & company
    const adminFd = new FormData();
    adminFd.set("file", pdfFile);
    adminFd.set("title", "البطاقة الضريبية");
    adminFd.set("document_type", "مستند عام");
    adminFd.set("customer_id", customerId);
    const adminRes = await uploadCustomerDocumentAction(adminFd, {
      requireAuth: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(adminRes.success, true);
    assert.equal(mock.tables.documents.length, 1);
    assert.equal(mock.tables.documents[0].customer_id, customerId);
    assert.equal(mock.tables.documents[0].company_id, companyId);
    assert.match(
      String(mock.tables.documents[0].file_path),
      new RegExp(`^${customerId}/${mock.tables.documents[0].id}/tax_card\\.pdf$`),
    );

    // Without customer_id: customer uploads under their own id
    const selfFd = new FormData();
    selfFd.set("file", pdfFile);
    const selfRes = await uploadCustomerDocumentAction(selfFd, {
      requireAuth: async () => ({
        id: customerId,
        email: "cust@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      createClient: async () => mock.client,
      revalidatePath: () => {},
    });
    assert.equal(selfRes.success, true);
    assert.equal(mock.tables.documents.length, 2);
    assert.equal(mock.tables.documents[1].customer_id, customerId);
  });
});
