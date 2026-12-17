import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  inspectServiceRoleKey,
  appendNotificationWarning,
  finalizeNotificationDispatch,
  type NotificationDispatchResult,
} from "../notifications/queries";
import {
  validateShipmentDocumentFile,
  resolveAllowedMimeType,
  isPdfDocument,
  isImageDocument,
} from "../shipments/document-validation";
import { createOrSaveShipmentAction } from "../shipments/actions";
import type { CurrentUser } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeFakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.signature`;
}

function makeCurrentUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: overrides.id ?? "user-1",
    email: overrides.email ?? "user@example.com",
    fullName: overrides.fullName ?? "Test User",
    phone: overrides.phone ?? "01000000000",
    role: overrides.role ?? "admin",
    companyId: overrides.companyId ?? null,
    isActive: true,
  };
}

describe("Walkthrough Part 1 Blockers", () => {
  describe("A. Notifications service-role key validation & dispatch warnings", () => {
    it("accepts modern Supabase sb_secret_ keys and legacy service_role JWTs", () => {
      const secretRes = inspectServiceRoleKey("sb_secret_1234567890abcdef1234567890");
      assert.deepEqual(secretRes, { valid: true, role: "service_role" });

      const jwtRes = inspectServiceRoleKey(makeFakeJwt({ role: "service_role" }));
      assert.deepEqual(jwtRes, { valid: true, role: "service_role" });
    });

    it("rejects publishable keys, anon JWTs, and malformed secret strings", () => {
      assert.equal(inspectServiceRoleKey("sb_publishable_1234567890").valid, false);
      assert.equal(inspectServiceRoleKey(makeFakeJwt({ role: "anon" })).valid, false);
      assert.equal(inspectServiceRoleKey("sb_secret_short").valid, false);
      assert.equal(inspectServiceRoleKey("").valid, false);
    });

    it("distinguishes persisted notification + live push failure from total insert failure", () => {
      const pushOnlyFail: NotificationDispatchResult = {
        ok: false,
        sentCount: 1,
        persisted: true,
        livePushFailed: true,
        error: "realtime_push_failed",
      };
      const pushText = appendNotificationWarning("تم الحفظ.", pushOnlyFail);
      assert.match(pushText, /تم حفظ الإشعار في سجل الإشعارات/);
      assert.doesNotMatch(pushText, /تعذر إرسال الإشعار الفوري، يرجى إبلاغ الطرف الآخر يدويًا/);

      const totalFail: NotificationDispatchResult = {
        ok: false,
        sentCount: 0,
        persisted: false,
        error: "db_insert_failed",
      };
      const finalized = finalizeNotificationDispatch({
        action: "testAction",
        shipmentId: "ship-1",
        baseMessage: "تم الحفظ.",
        result: totalFail,
      });
      assert.match(finalized.message, /تعذر إرسال الإشعار الفوري، يرجى إبلاغ الطرف الآخر يدويًا/);
      assert.ok(finalized.notificationWarning);
    });

    it("wires customer notifications into Stage 04 Form 46 and Stage 09 settlement completions", () => {
      const journeyActions = readRepoFile("src/lib/shipments/journey-actions.ts");
      assert.match(journeyActions, /stageKey === "stage_4_form_46"/);
      assert.match(journeyActions, /تم استخراج وتأكيد رقم 46/);
      assert.match(journeyActions, /اكتمال التسوية المالية للشحنة/);
    });
  });

  describe("B. Document upload MIME normalization & slot isolation", () => {
    it("accepts real PDFs with application/pdf, application/octet-stream, or empty MIME type", () => {
      const stdPdf = validateShipmentDocumentFile({
        name: "invoice.pdf",
        type: "application/pdf",
        size: 1024,
      });
      assert.equal(stdPdf.valid, true);
      if (stdPdf.valid) assert.equal(stdPdf.mimeType, "application/pdf");

      const octetPdf = validateShipmentDocumentFile({
        name: "BL-SCAN.PDF",
        type: "application/octet-stream",
        size: 2048,
      });
      assert.equal(octetPdf.valid, true);
      if (octetPdf.valid) assert.equal(octetPdf.mimeType, "application/pdf");

      const emptyMimePdf = validateShipmentDocumentFile({
        name: "packing_list.pdf",
        type: "",
        size: 512,
      });
      assert.equal(emptyMimePdf.valid, true);
      if (emptyMimePdf.valid) assert.equal(emptyMimePdf.mimeType, "application/pdf");
    });

    it("rejects empty, oversized, and unsupported files with clear Arabic messages", () => {
      const empty = validateShipmentDocumentFile({
        name: "empty.pdf",
        type: "application/pdf",
        size: 0,
      });
      assert.equal(empty.valid, false);

      const huge = validateShipmentDocumentFile({
        name: "huge.pdf",
        type: "application/pdf",
        size: 21 * 1024 * 1024,
      });
      assert.equal(huge.valid, false);

      const badExt = resolveAllowedMimeType({ name: "script.exe", type: "application/octet-stream" });
      assert.equal(badExt, null);
    });

    it("uses per-slot file inputs in customer upload views instead of one shared mutable slot ref", () => {
      const customerModal = readRepoFile("src/components/shipments/customer-stage-detail-modal.tsx");
      const customerView = readRepoFile("src/components/shipments/shipment-details-view.tsx");
      const nextConfig = readRepoFile("next.config.ts");

      assert.doesNotMatch(customerModal, /const docFileInputRef = useRef/);
      assert.match(customerModal, /docFileInputRefs/);
      assert.doesNotMatch(customerView, /const docFileInputRef = useRef/);
      assert.match(customerView, /docFileInputRefs/);
      assert.match(nextConfig, /bodySizeLimit:\s*"20mb"/);
    });
  });

  describe("C & D. Click stability, Stage 10 save, final approval statuses, and same-origin PDF viewer", () => {
    it("allows customer final price approval across intermediate post-invoice stages", () => {
      const pricingActions = readRepoFile("src/lib/shipments/pricing-actions.ts");
      for (const st of [
        "invoice_approved",
        "acid_processing",
        "awaiting_shipment_documents",
        "customs_cleared",
      ]) {
        assert.match(pricingActions, new RegExp(`"${st}"`));
      }
    });

    it("stabilizes modal keys and Stage 10 reference_number overwrite without blocking confirm dialogs", () => {
      const customerModal = readRepoFile("src/components/shipments/customer-stage-detail-modal.tsx");
      const adminModal = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");
      const adminDocsSection = readRepoFile("src/components/shipments/admin-final-documents-section.tsx");

      assert.doesNotMatch(customerModal, /pricing\?\.updated_at/);
      assert.doesNotMatch(adminModal, /dbStageRecord\?\.updated_at \|\| ""\}_/);
      assert.match(adminModal, /fd\.set\("reference_number", trimmedPermit\)/);
      assert.doesNotMatch(adminDocsSection, /window\.confirm/);
    });

    it("detects PDFs even when signed URLs carry query strings and removes raw iframes from all 5 modals", () => {
      assert.equal(
        isPdfDocument({
          fileType: "application/octet-stream",
          fileName: "cert.PDF",
          fileUrl: "https://example.supabase.co/storage/v1/object/sign/documents/a/b/cert.pdf?token=xyz",
        }),
        true,
      );
      assert.equal(
        isImageDocument({
          fileType: "image/jpeg",
          fileName: "photo.jpg",
          fileUrl: "https://example.supabase.co/storage/v1/object/sign/documents/photo.jpg?token=xyz",
        }),
        true,
      );

      for (const rel of [
        "src/components/documents/document-preview-modal.tsx",
        "src/components/documents/admin-document-modal.tsx",
        "src/components/documents/customer-document-modal.tsx",
        "src/components/company/company-document-preview-modal.tsx",
        "src/components/company-documents/admin-company-document-modal.tsx",
      ]) {
        const src = readRepoFile(rel);
        assert.doesNotMatch(src, /<iframe/, `${rel} must not render an external PDF iframe`);
        assert.match(src, /PdfInlineViewer/, `${rel} must render PdfInlineViewer`);
      }
    });
  });

  describe("E. Admin / data_entry shipment creation for existing companies", () => {
    it("rejects staff creation without company_id", async () => {
      const fd = new FormData();
      fd.set("action_type", "draft");

      const res = await createOrSaveShipmentAction(fd, {
        requireAuth: async () =>
          makeCurrentUser({ id: "admin-1", role: "admin", companyId: null }),
        getCustomerCompany: async () => {
          throw new Error("Should not look up staff user's own company");
        },
        createClient: async () => {
          throw new Error("Should not use customer-scoped client when company_id is missing");
        },
      });

      assert.equal(res.success, false);
      assert.match(res.error || "", /الشركة/);
    });

    it("creates a shipment for the selected company's customer as admin_managed and notifies customer", async () => {
      let insertedPayload: Record<string, unknown> | null = null;
      let notifiedUser: { userId: string; link?: string } | null = null;

      const mockAdminClient = {
        from(table: string) {
          if (table === "companies") {
            return {
              select() {
                return {
                  eq() {
                    return {
                      async maybeSingle() {
                        return { data: { id: "comp-1", name: "شركة النيل" }, error: null };
                      },
                    };
                  },
                };
              },
            };
          }
          if (table === "profiles") {
            return {
              select() {
                return {
                  eq() {
                    return {
                      eq() {
                        return {
                          order() {
                            return {
                              order() {
                                return {
                                  async limit() {
                                    return {
                                      data: [{ id: "cust-42", is_active: true, created_at: "2026-01-01" }],
                                      error: null,
                                    };
                                  },
                                };
                              },
                            };
                          },
                        };
                      },
                    };
                  },
                };
              },
            };
          }
          if (table === "shipments") {
            return {
              insert(payload: Record<string, unknown>) {
                insertedPayload = payload;
                return {
                  select() {
                    return {
                      async single() {
                        return {
                          data: {
                            id: "ship-99",
                            reference_number: "OUT-2026-000099",
                            status: "awaiting_pricing",
                          },
                          error: null,
                        };
                      },
                    };
                  },
                };
              },
            };
          }
          throw new Error(`Unexpected table: ${table}`);
        },
      };

      const fd = new FormData();
      fd.set("action_type", "submit");
      fd.set("company_id", "comp-1");
      fd.set("goods_category", "industrial");
      fd.set("goods_description", "معدات تعبئة");
      fd.set("supplier_name", "Global Co");
      fd.set("country_of_origin", "China");
      fd.set("port_of_arrival", "ميناء الإسكندرية");
      fd.set(
        "preliminary_invoice",
        new File([Buffer.from("%PDF-1.4\n%test\n")], "invoice.pdf", { type: "application/pdf" }),
      );

      const storageUploads: Array<{ path: string; contentType?: string }> = [];
      let insertedDoc: Record<string, unknown> | null = null;
      const adminWithStorage = {
        ...mockAdminClient,
        from(table: string) {
          if (table === "documents") {
            return {
              async insert(payload: Record<string, unknown>) {
                insertedDoc = payload;
                return { error: null };
              },
            };
          }
          return mockAdminClient.from(table);
        },
        storage: {
          from() {
            return {
              async upload(filePath: string, _buf: Buffer, opts: { contentType?: string }) {
                storageUploads.push({ path: filePath, contentType: opts.contentType });
                return { error: null };
              },
            };
          },
        },
      };

      const res = await createOrSaveShipmentAction(fd, {
        requireAuth: async () =>
          makeCurrentUser({ id: "data-entry-7", role: "data_entry", companyId: null }),
        createAdminClient: () => adminWithStorage,
        revalidatePath: () => {},
        createNotification: async (input) => {
          notifiedUser = { userId: input.userId, link: input.link ?? undefined };
          return { ok: true, sentCount: 1, persisted: true };
        },
      });

      assert.equal(res.success, true);
      assert.equal(res.shipmentId, "ship-99");
      assert.ok(insertedPayload);
      assert.equal(insertedPayload["company_id"], "comp-1");
      assert.equal(insertedPayload["customer_id"], "cust-42");
      assert.equal(insertedPayload["created_by"], "data-entry-7");
      assert.equal(insertedPayload["management_mode"], "admin_managed");
      assert.ok(insertedDoc);
      assert.equal(insertedDoc["customer_id"], "cust-42");
      assert.equal(insertedDoc["company_id"], "comp-1");
      assert.match(storageUploads[0]?.path || "", /^cust-42\//);
      assert.deepEqual(notifiedUser, {
        userId: "cust-42",
        link: "/my-shipments/ship-99",
      });
    });
  });

  describe("F. Team assignment guard on scouting & inspection stages", () => {
    it("enforces server-side and client-side team assignment checks before stage completion", () => {
      const journeyActions = readRepoFile("src/lib/shipments/journey-actions.ts");
      const adminModal = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");

      assert.match(journeyActions, /لا يمكن إتمام مرحلة الكشف الميداني قبل تعيين كشاف/);
      assert.match(journeyActions, /لا يمكن إتمام مرحلة المعاينة قبل تعيين معاين/);
      assert.match(journeyActions, /\/team/);

      assert.match(adminModal, /لا يوجد كشاف في الفريق بعد/);
      assert.match(adminModal, /لا يوجد معاين في الفريق بعد/);
      assert.match(adminModal, /href="\/team"/);
    });
  });
});
