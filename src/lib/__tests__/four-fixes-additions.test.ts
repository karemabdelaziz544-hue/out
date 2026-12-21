import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { canRoleAccessRoute } from "../../config/route-access";
import { handleAuthCallback } from "../auth/callback-handler";
import {
  updateAccountProfileAction,
  changeAccountPasswordAction,
  requestEmailChangeAction,
} from "../profile/actions";
import {
  createTeamMemberAction,
  changeTeamMemberRoleAction,
  toggleTeamMemberActiveAction,
  deleteTeamMemberAction,
} from "../team/actions";
import { deleteCustomerDocumentAction } from "../documents/actions";
import {
  createManualTaskAction,
  updateManualTaskStatusAction,
} from "../tasks/actions";
import { buildShipmentPrintModel } from "../../components/shipments/shipment-print-sheet";
import type { CurrentUser, Shipment, ShipmentPricing, ShipmentDutyEstimate } from "../../types";
import type { ShipmentFinancialSummary } from "../../types/financial";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), "utf8");
}

function makeUser(overrides: Partial<CurrentUser> = {}): CurrentUser {
  return {
    id: "user-1",
    email: "customer@example.com",
    fullName: "عميل تجريبي",
    phone: "+201001112222",
    role: "customer",
    isActive: true,
    ...overrides,
  };
}

// ─── Item 1: Customer Account Settings ────────────────────────────────────────

describe("Item 1 — Customer account settings (/profile/settings)", () => {
  it("keeps /settings restricted to admin/manager while allowing customer on /profile/settings", () => {
    assert.equal(canRoleAccessRoute("customer", "/settings"), false);
    assert.equal(canRoleAccessRoute("customer", "/profile"), true);
    assert.equal(canRoleAccessRoute("customer", "/profile/settings"), true);

    const profilePage = readRepoFile("src/app/(dashboard)/profile/page.tsx");
    assert.match(profilePage, /routes\.profileSettings/);
    assert.doesNotMatch(profilePage, /href="\/settings"[\s\S]*?إعدادات الحساب/);
  });

  it("validates and updates display name and phone on own profile", async () => {
    const user = makeUser();
    let updatedPayload: Record<string, unknown> | null = null;
    let updatedId: string | null = null;

    const deps = {
      requireAuth: async () => user,
      createClient: async () => ({
        from: () => ({
          update: (values: Record<string, unknown>) => ({
            eq: async (_col: string, val: string) => {
              updatedPayload = values;
              updatedId = val;
              return { error: null };
            },
          }),
        }),
        auth: {
          signInWithPassword: async () => ({ error: null }),
          updateUser: async () => ({ error: null }),
        },
      }),
      revalidatePath: () => undefined,
    };

    const badName = await updateAccountProfileAction({ fullName: "أ" }, deps);
    assert.equal(badName.success, false);

    const badPhone = await updateAccountProfileAction(
      { fullName: "أحمد علي", phone: "abc" },
      deps,
    );
    assert.equal(badPhone.success, false);

    const ok = await updateAccountProfileAction(
      { fullName: "  أحمد علي  ", phone: " +201001234567 " },
      deps,
    );
    assert.equal(ok.success, true);
    assert.equal(updatedId, user.id);
    assert.equal(updatedPayload?.["full_name"], "أحمد علي");
    assert.equal(updatedPayload?.["phone"], "+201001234567");
    assert.deepEqual(ok.profile, { fullName: "أحمد علي", phone: "+201001234567" });
  });

  it("requires valid current password and matching confirmation when changing password", async () => {
    const user = makeUser();
    let updatedPassword: string | null = null;
    let signInValid = false;

    const deps = {
      requireAuth: async () => user,
      createClient: async () => ({
        from: () => ({
          update: () => ({ eq: async () => ({ error: null }) }),
        }),
        auth: {
          signInWithPassword: async () => ({
            error: signInValid ? null : { message: "Invalid login credentials" },
          }),
          updateUser: async (attrs: { password?: string }) => {
            updatedPassword = attrs.password ?? null;
            return { error: null };
          },
        },
      }),
      revalidatePath: () => undefined,
    };

    const shortPwd = await changeAccountPasswordAction(
      { currentPassword: "oldPassword1", newPassword: "123", confirmPassword: "123" },
      deps,
    );
    assert.equal(shortPwd.success, false);

    const mismatch = await changeAccountPasswordAction(
      { currentPassword: "oldPassword1", newPassword: "newPassword1", confirmPassword: "otherPassword1" },
      deps,
    );
    assert.equal(mismatch.success, false);

    const wrongCurrent = await changeAccountPasswordAction(
      { currentPassword: "wrongPassword", newPassword: "newPassword1", confirmPassword: "newPassword1" },
      deps,
    );
    assert.equal(wrongCurrent.success, false);
    assert.match(wrongCurrent.error || "", /الحالية غير صحيحة/);
    assert.equal(updatedPassword, null);

    signInValid = true;
    const ok = await changeAccountPasswordAction(
      { currentPassword: "oldPassword1", newPassword: "newPassword1", confirmPassword: "newPassword1" },
      deps,
    );
    assert.equal(ok.success, true);
    assert.equal(updatedPassword, "newPassword1");
  });

  it("sends email-change confirmation link without mutating profiles.email directly", async () => {
    const user = makeUser({ email: "old@example.com" });
    let profileUpdated = false;
    let requestedEmail: string | null = null;
    let redirectTo: string | null = null;
    let duplicateFound = false;

    const deps = {
      requireAuth: async () => user,
      resolveSiteOrigin: () => "https://out-pi-sable.vercel.app",
      createAdminClient: () => ({
        from: () => ({
          select: () => ({
            ilike: () => ({
              neq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({
                    data: duplicateFound ? { id: "other-user" } : null,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        }),
      }),
      createClient: async () => ({
        from: () => ({
          update: () => ({
            eq: async () => {
              profileUpdated = true;
              return { error: null };
            },
          }),
        }),
        auth: {
          signInWithPassword: async () => ({ error: null }),
          updateUser: async (
            attrs: { email?: string },
            options?: { emailRedirectTo?: string },
          ) => {
            requestedEmail = attrs.email ?? null;
            redirectTo = options?.emailRedirectTo ?? null;
            return {
              data: { user: { email: user.email, new_email: attrs.email } },
              error: null,
            };
          },
        },
      }),
      revalidatePath: () => undefined,
    };

    const same = await requestEmailChangeAction({ newEmail: "OLD@example.com" }, deps);
    assert.equal(same.success, false);

    duplicateFound = true;
    const dup = await requestEmailChangeAction({ newEmail: "taken@example.com" }, deps);
    assert.equal(dup.success, false);

    duplicateFound = false;
    const ok = await requestEmailChangeAction({ newEmail: "new@example.com" }, deps);
    assert.equal(ok.success, true);
    assert.equal(ok.pendingEmail, "new@example.com");
    assert.equal(requestedEmail, "new@example.com");
    assert.match(redirectTo || "", /\/auth\/callback\?next=/);
    assert.equal(profileUpdated, false);
  });

  it("handles email_change OTP callback cleanly", async () => {
    let calledType: string | null = null;
    const req = new Request(
      "https://out-pi-sable.vercel.app/auth/callback?token_hash=abc123&type=email_change",
    );
    const res = await handleAuthCallback(req, async () => ({
      auth: {
        exchangeCodeForSession: async () => ({ error: null }),
        verifyOtp: async ({ type }) => {
          calledType = type;
          return { error: null };
        },
      },
    }));
    assert.equal(calledType, "email_change");
    assert.equal(res.status, 307);
    assert.equal(
      res.headers.get("location"),
      "https://out-pi-sable.vercel.app/profile/settings?email_confirmed=1",
    );
  });

  it("uses shared PasswordInput and zero hardcoded hex/rgba colors in account-settings-view", () => {
    const src = readRepoFile("src/components/profile/account-settings-view.tsx");
    assert.match(src, /PasswordInput/);
    assert.doesNotMatch(src, /#[0-9a-fA-F]{3,8}\b/);
    assert.doesNotMatch(src, /rgba?\(/);
  });
});

// ─── Item 2: Immediate List State Updates Without Reload ──────────────────────

describe("Item 2 — Immediate list state updates (Team & Documents)", () => {
  it("returns updatedMember, deletedMemberId, and createdMember from team actions", async () => {
    const adminUser = makeUser({ id: "admin-1", role: "admin", fullName: "مدير النظام" });
    const rows = [
      { id: "admin-1", full_name: "مدير النظام", email: "admin@out.eg", role: "admin", is_active: true },
      { id: "staff-1", full_name: "سالم", email: "salem@out.eg", role: "scout", is_active: true },
    ];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockAdmin: any = {
      from: (table: string) => {
        if (table === "profiles") {
          return {
            select: () => ({
              eq: (_c: string, v: string) => ({
                maybeSingle: async () => ({
                  data: rows.find((r) => r.id === v) ?? null,
                  error: null,
                }),
                eq: () => Promise.resolve({ data: rows.filter((r) => r.role === "admin" && r.is_active) }),
              }),
              ilike: () => ({
                limit: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              }),
            }),
            upsert: async () => ({ error: null }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        return {
          insert: async () => ({ error: null }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      },
      auth: {
        admin: {
          createUser: async () => ({ data: { user: { id: "new-staff" } }, error: null }),
          deleteUser: async () => ({ error: null }),
        },
      },
    };

    const deps = {
      requireRole: async () => adminUser,
      admin: mockAdmin,
      revalidatePath: () => undefined,
    };

    const created = await createTeamMemberAction(
      { full_name: "منى علي", email: "mona@out.eg", role: "inspector" },
      deps,
    );
    assert.equal(created.success, true);
    assert.equal(created.createdMember?.id, "new-staff");
    assert.equal(created.createdMember?.role, "inspector");

    const roleChanged = await changeTeamMemberRoleAction("staff-1", "data_entry", deps);
    assert.equal(roleChanged.success, true);
    assert.deepEqual(roleChanged.updatedMember, { id: "staff-1", role: "data_entry" });

    const toggled = await toggleTeamMemberActiveAction("staff-1", false, deps);
    assert.equal(toggled.success, true);
    assert.deepEqual(toggled.updatedMember, { id: "staff-1", is_active: false });

    const deleted = await deleteTeamMemberAction("staff-1", deps);
    assert.equal(deleted.success, true);
    assert.equal(deleted.deletedMemberId, "staff-1");
  });

  it("returns deletedDocumentId from deleteCustomerDocumentAction", async () => {
    const adminUser = makeUser({ id: "admin-1", role: "admin" });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockClient: any = {
      from: (table: string) => {
        if (table === "documents") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "doc-123",
                    customer_id: "cust-1",
                    company_id: "comp-1",
                    shipment_id: null,
                    title: "سجل تجاري",
                    file_name: "cr.pdf",
                    file_path: "cust-1/cr.pdf",
                    document_type: "السجل التجاري",
                    status: "pending",
                    uploaded_by: "cust-1",
                  },
                  error: null,
                }),
              }),
            }),
            delete: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        return { insert: async () => ({ error: null }) };
      },
      storage: {
        from: () => ({ remove: async () => ({ error: null }) }),
      },
    };

    const res = await deleteCustomerDocumentAction("doc-123", {
      requireAuth: async () => adminUser,
      createClient: async () => mockClient,
      createAdminClient: () => mockClient,
      revalidatePath: () => {},
    });

    assert.equal(res.success, true);
    assert.equal(res.deletedDocumentId, "doc-123");
  });

  it("updates team and document UI lists locally using render-time prop sync (no useEffect setState)", () => {
    const teamSrc = readRepoFile("src/components/team/team-management-view.tsx");
    assert.match(teamSrc, /setMemberList/);
    assert.match(teamSrc, /res\.updatedMember/);
    assert.match(teamSrc, /res\.deletedMemberId/);
    assert.doesNotMatch(teamSrc, /useEffect/);

    for (const rel of [
      "src/components/documents/documents-table.tsx",
      "src/components/documents/my-documents-table.tsx",
      "src/components/documents/customer-documents-section.tsx",
    ]) {
      const src = readRepoFile(rel);
      assert.match(src, /setDocumentList/, `${rel} must maintain local documentList`);
      assert.match(src, /removeDocumentLocally/, `${rel} must remove deleted docs immediately`);
      assert.doesNotMatch(src, /useEffect/, `${rel} must not use useEffect for prop sync`);
    }
  });
});

// ─── Item 3: Shipment Print ───────────────────────────────────────────────────

describe("Item 3 — Shipment print (Admin & Customer)", () => {
  const sampleShipment: Shipment = {
    id: "ship-1",
    company_id: "comp-1",
    customer_id: "cust-1",
    reference_number: "OUT-TEST-2026-0001",
    status: "customs_in_progress",
    supplier_name: "ACME Export Co.",
    country_of_origin: "الصين",
    port_of_arrival: "ميناء الإسكندرية",
    goods_description: "معدات صناعية قطع غيار",
    packages_count: 120,
    package_type: "كرتونة",
    gross_weight: 2450,
    notes: "ملاحظة داخلية سرية لا يجب أن تظهر للعميل",
    classification_notes: "ملاحظة تصنيف داخلية",
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-10T10:00:00.000Z",
  };

  const samplePricing: ShipmentPricing = {
    id: "pr-1",
    shipment_id: "ship-1",
    estimated_min_price: 10000,
    estimated_max_price: 12000,
    final_price: 11500,
    currency: "EGP",
    status: "customer_approved",
    customer_approved_at: "2026-12-03T10:00:00.000Z",
    approval_type: "final_fixed",
    created_at: "2026-12-02T10:00:00.000Z",
    updated_at: "2026-12-03T10:00:00.000Z",
  };

  const sampleFinancialSummary: ShipmentFinancialSummary = {
    shipment_id: "ship-1",
    currency: "EGP",
    assessed_customs_obligation: 40000,
    out_customs_disbursements: 40000,
    other_out_disbursements: 0,
    total_out_disbursements: 40000,
    billable_out_disbursements: 40000,
    non_billable_out_disbursements: 0,
    verified_direct_customs_payments: 0,
    pending_direct_customs_payments: 0,
    total_customs_covered: 40000,
    remaining_customs_obligation: 0,
    has_confirmed_final_price: true,
    confirmed_out_service_fee: 11500,
    other_approved_customer_charges: 0,
    approved_credits: 0,
    total_customer_receivable_to_out: 51500,
    total_received_by_out: 30000,
    outstanding_balance_to_out: 21500,
    is_customs_coverage_complete: true,
    is_financial_settlement_complete: false,
  };

  const sampleDutyEstimate: ShipmentDutyEstimate = {
    id: "est-1",
    shipment_id: "ship-1",
    company_id: "comp-1",
    created_by: "admin-1",
    hs_code: "84/71/30/00/00",
    hs_description_ar: "حاسبات آلية",
    tariff_line_id: "tl-1",
    tariff_import_id: "imp-1",
    classification_status: "confirmed",
    goods_value: 25000,
    goods_currency: "USD",
    fx_rate: 50,
    fx_rate_date: "2026-12-01",
    freight_amount: 1000,
    insurance_amount: 200,
    cif_egp: 1310000,
    net_weight_kg: 2200,
    duty_rate_text: "0%",
    duty_amount: 0,
    schedule_tax_rate_text: null,
    schedule_tax_amount: 0,
    vat_rate_pct: 14,
    vat_amount: 183400,
    chamber_fee_amount: 0,
    health_insurance_amount: 0,
    withholding_1pct_amount: 0,
    service_fees_min: 10000,
    service_fees_max: 12000,
    total_estimated_cash_at_release: 183400,
    total_estimated_cost: 1493400,
    origin_country: "الصين",
    origin_country_code: "CN",
    notes: "ملاحظة تقدير داخلية",
    is_current: true,
    superseded_by: null,
    created_at: "2026-12-01T12:00:00.000Z",
  };

  it("builds admin and customer print models matching screen figures and excluding internal fields", () => {
    const adminModel = buildShipmentPrintModel({
      audience: "admin",
      shipment: sampleShipment,
      customerName: "شركة النور",
      companyName: "النور للاستيراد",
      currentStageLabel: "06 — المعاينة والفحص",
      categoryLabel: "صناعي",
      acidNumber: "1234567890123456789",
      pricing: samplePricing,
      financialSummary: sampleFinancialSummary,
      dutyEstimate: sampleDutyEstimate,
      printedAtIso: "2026-12-21T10:00:00.000Z",
    });

    assert.equal(adminModel.referenceNumber, "OUT-TEST-2026-0001");
    assert.equal(adminModel.originPort, "الصين");
    assert.equal(adminModel.destinationPort, "ميناء الإسكندرية");
    assert.equal(adminModel.goodsDescription, "معدات صناعية قطع غيار");
    assert.match(adminModel.weightLabel, /كجم/);
    assert.match(adminModel.packagesLabel, /كرتونة/);
    assert.ok(adminModel.customsValueFields.some((f) => f.label.includes("CIF")));
    assert.match(adminModel.financialSummary.serviceFeeLabel, /EGP/);
    assert.match(adminModel.financialSummary.totalReceivableLabel, /EGP/);
    assert.match(adminModel.financialSummary.collectedLabel, /EGP/);
    assert.match(adminModel.financialSummary.outstandingLabel, /EGP/);

    const customerModel = buildShipmentPrintModel({
      audience: "customer",
      shipment: sampleShipment,
      customerName: "شركة النور",
      currentStageLabel: "04 — الفحص والمعاينة",
      categoryLabel: "صناعي",
      pricing: samplePricing,
      financialSummary: sampleFinancialSummary,
      dutyEstimate: sampleDutyEstimate,
      printedAtIso: "2026-12-21T10:00:00.000Z",
    });

    assert.equal(customerModel.internalNotesIncluded, false);
    assert.equal(customerModel.teamAssignmentsIncluded, false);
    assert.equal(customerModel.internalChecklistsIncluded, false);
    const serialized = JSON.stringify(customerModel);
    assert.ok(!serialized.includes("ملاحظة داخلية سرية"));
    assert.ok(!serialized.includes("ملاحظة تسعير داخلية"));
    assert.ok(!serialized.includes("ملاحظة تقدير داخلية"));
    assert.ok(!serialized.includes("ملاحظة تصنيف داخلية"));
  });

  it("includes @media print rules hiding sidebar/chrome and showing .ship-print-sheet", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(css, /@media print/);
    assert.match(css, /\.ship-print-sheet\s*\{\s*display:\s*none;/);
    assert.match(css, /\.ship-screen-only/);
    assert.match(css, /\.app-sidebar/);
    assert.match(css, /\.app-header/);
  });
});

// ─── Item 4: Manual Task Creation & Completion ────────────────────────────────

describe("Item 4 — Manual tasks alongside derived stage tasks", () => {
  it("allows admin and manager to create manual tasks, and denies staff/customers", async () => {
    const touchedTables: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const makeClient = (): any => ({
      from: (table: string) => {
        touchedTables.push(table);
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { id: "scout-1", full_name: "كشاف 1", role: "scout", is_active: true },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "shipments") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    id: "ship-1",
                    reference_number: "OUT-TEST-2026-0001",
                    companies: { name: "النور" },
                    profiles: { full_name: "أحمد" },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "manual_tasks") {
          return {
            insert: (row: Record<string, unknown>) => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: "mt-1",
                    ...row,
                    notes: null,
                    completed_by: null,
                    completed_at: null,
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {};
      },
    });

    // Manager allowed
    const managerRes = await createManualTaskAction(
      {
        title: "مراجعة مستند إضافي",
        description: "طلب توضيح من العميل",
        shipmentId: "ship-1",
        assignedTo: "scout-1",
        priority: "high",
        dueDate: "2026-12-25",
      },
      {
        requireRole: async () => makeUser({ id: "mgr-1", role: "manager", fullName: "المدير" }),
        createClient: async () => makeClient(),
        revalidatePath: () => {},
        notify: async () => ({ ok: true, persisted: true, sentCount: 1 }),
      },
    );
    assert.equal(managerRes.success, true);
    assert.equal(managerRes.task?.taskKind, "manual");
    assert.equal(managerRes.task?.assignedToName, "كشاف 1");
    assert.ok(!touchedTables.includes("shipment_customs_stages"));

    // Scout denied
    const scoutRes = await createManualTaskAction(
      { title: "محاولة غير مصرحة", assignedRole: "scout", priority: "low" },
      {
        requireRole: async () => makeUser({ id: "scout-1", role: "scout" }),
        createClient: async () => makeClient(),
        revalidatePath: () => {},
      },
    );
    assert.equal(scoutRes.success, false);

    // Requires role or member
    const missingAssignee = await createManualTaskAction(
      { title: "بدون مسؤول", priority: "medium" },
      {
        requireRole: async () => makeUser({ id: "admin-1", role: "admin" }),
        createClient: async () => makeClient(),
        revalidatePath: () => {},
      },
    );
    assert.equal(missingAssignee.success, false);
  });

  it("lets assignee complete manual task without touching shipment_customs_stages and blocks unrelated staff", async () => {
    const touchedTables: string[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mockClient: any = {
      from: (table: string) => {
        touchedTables.push(table);
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: "mt-1",
                  assigned_to: "scout-1",
                  assigned_role: "scout",
                  status: "pending",
                  notes: null,
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: async () => ({ error: null }),
          }),
        };
      },
    };

    const unrelated = await updateManualTaskStatusAction(
      { taskId: "mt-1", status: "completed" },
      {
        requireRole: async () => makeUser({ id: "inspector-9", role: "inspector" }),
        createClient: async () => mockClient,
        revalidatePath: () => {},
      },
    );
    assert.equal(unrelated.success, false);

    const assigneeRes = await updateManualTaskStatusAction(
      { taskId: "mt-1", status: "completed", notes: "تمت المتابعة بنجاح" },
      {
        requireRole: async () => makeUser({ id: "scout-1", role: "scout", fullName: "كشاف 1" }),
        createClient: async () => mockClient,
        revalidatePath: () => {},
      },
    );
    assert.equal(assigneeRes.success, true);
    assert.equal(assigneeRes.updatedTask?.status, "completed");
    assert.ok(!touchedTables.includes("shipment_customs_stages"));
    assert.ok(!touchedTables.includes("shipments"));
  });

  it("displays «مهمة يدوية» badge in tasks table and mobile list", () => {
    const tableSrc = readRepoFile("src/components/tasks/tasks-table.tsx");
    const mobileSrc = readRepoFile("src/components/tasks/tasks-mobile-list.tsx");
    assert.match(tableSrc, /مهمة يدوية/);
    assert.match(mobileSrc, /مهمة يدوية/);
  });
});
