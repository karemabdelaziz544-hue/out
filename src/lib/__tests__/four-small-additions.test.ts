import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { DocumentExpiryBadge } from "@/components/documents/document-expiry-badge";
import { deleteCustomerDocumentAction } from "@/lib/documents/actions";
import { deleteTeamMemberAction } from "@/lib/team/actions";
import { getTeamMembers } from "@/lib/team/queries";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number],
): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssTokenMap(css: string, selector: string): Record<string, string> {
  const idx = css.indexOf(selector);
  assert.ok(idx !== -1, `Missing CSS block: ${selector}`);
  const open = css.indexOf("{", idx);
  let depth = 0;
  let close = -1;
  for (let i = open; i < css.length; i++) {
    if (css[i] === "{") depth += 1;
    else if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        close = i;
        break;
      }
    }
  }
  const body = css.slice(open + 1, close);
  const tokens: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    tokens[match[1]] = match[2].trim();
  }
  return tokens;
}

function resolveHex(val: string, tokens: Record<string, string>, seen = new Set<string>()): string {
  const trimmed = val.trim();
  const m = trimmed.match(/^var\((--[a-z0-9-]+)\)$/i);
  if (m && !seen.has(m[1]) && tokens[m[1]]) {
    seen.add(m[1]);
    return resolveHex(tokens[m[1]], tokens, seen);
  }
  return trimmed;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

type Row = Record<string, unknown>;

function createMockAdmin(seed: {
  documents?: Row[];
  document_deletions?: Row[];
  profiles?: Row[];
  team_activity_logs?: Row[];
  shipment_customs_stages?: Row[];
}) {
  const tables: Record<string, Row[]> = {
    documents: [...(seed.documents ?? [])],
    document_deletions: [...(seed.document_deletions ?? [])],
    profiles: [...(seed.profiles ?? [])],
    team_activity_logs: [...(seed.team_activity_logs ?? [])],
    shipment_customs_stages: [...(seed.shipment_customs_stages ?? [])],
  };
  const removedStoragePaths: string[] = [];
  const deletedAuthUsers: string[] = [];

  function makeQuery(table: string) {
    const rows = tables[table];
    if (!rows) throw new Error(`Unknown table: ${table}`);
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          const copy: Row = {
            id: raw.id || crypto.randomUUID(),
            created_at: raw.created_at || new Date().toISOString(),
            ...raw,
          };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: inserted, error: null };
      }
      if (op === "update") {
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        for (const r of matched) Object.assign(r, payload as Row);
        return { data: matched, error: null };
      }
      if (op === "delete") {
        const kept: Row[] = [];
        const removed: Row[] = [];
        for (const r of rows) {
          if (filters.every((fn) => fn(r))) removed.push(r);
          else kept.push(r);
        }
        tables[table] = kept;
        return { data: removed, error: null };
      }
      return { data: rows.filter((r) => filters.every((fn) => fn(r))), error: null };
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
      delete() {
        op = "delete";
        return builder;
      },
      eq(col: string, val: unknown) {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq(col: string, val: unknown) {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      async maybeSingle() {
        const res = await execute();
        return { data: (res.data as Row[])[0] ?? null, error: res.error };
      },
      then(resolve: (v: unknown) => unknown, reject?: (e: unknown) => unknown) {
        return execute().then(resolve, reject);
      },
    };
    return builder;
  }

  return {
    tables,
    removedStoragePaths,
    deletedAuthUsers,
    from: (table: string) => makeQuery(table),
    storage: {
      from() {
        return {
          async remove(paths: string[]) {
            removedStoragePaths.push(...paths);
            return { data: paths, error: null };
          },
        };
      },
    },
    auth: {
      admin: {
        async deleteUser(userId: string) {
          deletedAuthUsers.push(userId);
          tables.profiles = tables.profiles.filter((p) => p.id !== userId);
          return { data: { user: null }, error: null };
        },
      },
    },
  };
}

describe("Four Small Additions", () => {
  it("Item 1: renders expired, near-expiry, valid, and empty expiry badges and wires them across tables and modals", () => {
    const expiredHtml = renderToStaticMarkup(
      React.createElement(DocumentExpiryBadge, {
        expiresAt: "2026-06-10",
        todayIso: "2026-06-15",
      }),
    );
    assert.match(expiredHtml, /--color-danger-bg/);
    assert.match(expiredHtml, /2026-06-10/);
    assert.match(expiredHtml, /منتهي منذ 5 يوم/);

    const expiringHtml = renderToStaticMarkup(
      React.createElement(DocumentExpiryBadge, {
        expiresAt: "2026-06-25",
        todayIso: "2026-06-15",
      }),
    );
    assert.match(expiringHtml, /--color-warning-bg/);
    assert.match(expiringHtml, /2026-06-25/);
    assert.match(expiringHtml, /باقي 10 يوم/);

    const validHtml = renderToStaticMarkup(
      React.createElement(DocumentExpiryBadge, {
        expiresAt: "2027-01-01",
        todayIso: "2026-06-15",
      }),
    );
    assert.match(validHtml, /2027-01-01/);
    assert.doesNotMatch(validHtml, /--color-danger-bg/);
    assert.doesNotMatch(validHtml, /--color-warning-bg/);

    const emptyHtml = renderToStaticMarkup(
      React.createElement(DocumentExpiryBadge, {
        expiresAt: null,
        showEmptyLabel: true,
      }),
    );
    assert.match(emptyHtml, /غير محدد/);

    for (const file of [
      "src/components/documents/documents-table.tsx",
      "src/components/documents/my-documents-table.tsx",
      "src/components/documents/customer-documents-section.tsx",
      "src/components/documents/admin-document-modal.tsx",
      "src/components/documents/customer-document-modal.tsx",
    ]) {
      const src = readRepoFile(file);
      assert.match(src, /DocumentExpiryBadge/, `${file} must render DocumentExpiryBadge`);
      assert.match(src, /تاريخ الانتهاء/, `${file} must label تاريخ الانتهاء`);
    }
  });

  it("Item 2: enforces document deletion authorization, deletes stored file, and writes document_deletions audit row", async () => {
    const mig = readRepoFile("supabase/migrations/0040_document_deletions_and_team_delete_audit.sql");
    assert.match(mig, /ADD COLUMN IF NOT EXISTS uploaded_by uuid/);
    assert.match(mig, /CREATE TABLE IF NOT EXISTS public\.document_deletions/);

    const adminId = crypto.randomUUID();
    const custId = crypto.randomUUID();
    const otherCustId = crypto.randomUUID();

    const adminDoc = {
      id: "doc-admin-uploaded",
      title: "[TEST] admin uploaded",
      file_name: "admin.pdf",
      file_path: `${custId}/doc-admin-uploaded/admin.pdf`,
      document_type: "مستند عام",
      status: "pending",
      customer_id: custId,
      company_id: "comp-1",
      shipment_id: null,
      expires_at: "2026-07-01",
      uploaded_by: adminId,
    };
    const selfDoc = {
      id: "doc-self",
      title: "[TEST] expiry field check",
      file_name: "expiry.pdf",
      file_path: `${custId}/doc-self/expiry.pdf`,
      document_type: "مستند عام",
      status: "pending",
      customer_id: custId,
      company_id: "comp-1",
      shipment_id: null,
      expires_at: "2026-07-15",
      uploaded_by: custId,
    };
    const approvedDoc = {
      id: "doc-approved",
      title: "معتمد رسميًا",
      file_name: "approved.pdf",
      file_path: `${custId}/doc-approved/approved.pdf`,
      document_type: "فاتورة تجارية",
      status: "approved",
      customer_id: custId,
      company_id: "comp-1",
      shipment_id: "ship-1",
      expires_at: null,
      uploaded_by: custId,
    };

    const mock = createMockAdmin({
      documents: [adminDoc, selfDoc, approvedDoc],
    });

    // Manager cannot delete
    const managerRes = await deleteCustomerDocumentAction(selfDoc.id, {
      requireAuth: async () => ({
        id: "mgr-1",
        email: "mgr@out.eg",
        role: "manager",
        fullName: "Manager",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(managerRes.success, false);

    // Other customer cannot delete
    const otherCustRes = await deleteCustomerDocumentAction(selfDoc.id, {
      requireAuth: async () => ({
        id: otherCustId,
        email: "other@example.com",
        role: "customer",
        fullName: "Other",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(otherCustRes.success, false);

    // Customer cannot delete a doc uploaded by admin
    const adminUploadedDeny = await deleteCustomerDocumentAction(adminDoc.id, {
      requireAuth: async () => ({
        id: custId,
        email: "cust@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(adminUploadedDeny.success, false);
    assert.match(adminUploadedDeny.error || "", /بنفسك فقط/);

    // Customer cannot delete approved doc
    const approvedDeny = await deleteCustomerDocumentAction(approvedDoc.id, {
      requireAuth: async () => ({
        id: custId,
        email: "cust@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(approvedDeny.success, false);

    // Customer CAN delete own pending upload
    const selfRes = await deleteCustomerDocumentAction(selfDoc.id, {
      requireAuth: async () => ({
        id: custId,
        email: "cust@example.com",
        role: "customer",
        fullName: "Customer",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(selfRes.success, true);
    assert.ok(mock.removedStoragePaths.includes(selfDoc.file_path));
    assert.equal(mock.tables.document_deletions.length, 1);
    assert.equal(mock.tables.document_deletions[0].document_id, selfDoc.id);
    assert.equal(mock.tables.document_deletions[0].deleted_by, custId);

    // Admin CAN delete approved document as well
    const adminRes = await deleteCustomerDocumentAction(approvedDoc.id, {
      requireAuth: async () => ({
        id: adminId,
        email: "admin@out.eg",
        role: "admin",
        fullName: "Admin",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      createAdminClient: () => mock as any,
      revalidatePath: () => {},
    });
    assert.equal(adminRes.success, true);
    assert.ok(mock.removedStoragePaths.includes(approvedDoc.file_path));
    assert.equal(mock.tables.document_deletions.length, 2);
    assert.equal(mock.tables.document_deletions[1].document_id, approvedDoc.id);
    assert.equal(mock.tables.document_deletions[1].deleted_by_role, "admin");
  });

  it("Item 3: blocks self/last-admin delete, deletes disabled staff member, clears stage assignments, and writes member_deleted audit row", async () => {
    const mig = readRepoFile("supabase/migrations/0040_document_deletions_and_team_delete_audit.sql");
    assert.match(mig, /'member_deleted'/);

    const adminId = "admin-1";
    const tempManagerId = "mgr-temp";
    const mock = createMockAdmin({
      profiles: [
        { id: adminId, full_name: "OUT Admin", email: "admin@out.eg", role: "admin", is_active: true, created_at: "2026-01-01T00:00:00Z" },
        { id: tempManagerId, full_name: "Temp Verify Manager", email: "temp.mgr@out.eg", role: "manager", is_active: false, created_at: "2026-02-01T00:00:00Z" },
      ],
      shipment_customs_stages: [
        { id: "st-1", assigned_to: tempManagerId },
      ],
    });

    const asAdmin = async () => ({
      id: adminId,
      email: "admin@out.eg",
      role: "admin" as const,
      fullName: "OUT Admin",
      phone: null,
      avatarUrl: null,
      isActive: true,
    });

    // Self-delete blocked
    const selfRes = await deleteTeamMemberAction(adminId, {
      requireRole: asAdmin,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      admin: mock as any,
      revalidatePath: () => {},
    });
    assert.equal(selfRes.success, false);
    assert.match(selfRes.error || "", /حسابك الخاص/);

    // Last remaining admin blocked even if invoked by another admin id
    const lastAdminRes = await deleteTeamMemberAction(adminId, {
      requireRole: async () => ({
        id: "other-actor",
        email: "other@out.eg",
        role: "admin" as const,
        fullName: "Other",
        phone: null,
        avatarUrl: null,
        isActive: true,
      }),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      admin: mock as any,
      revalidatePath: () => {},
    });
    assert.equal(lastAdminRes.success, false);
    assert.match(lastAdminRes.error || "", /آخر مدير/);

    // Deleting Temp Verify Manager succeeds, clears stage assignment, and logs member_deleted
    const okRes = await deleteTeamMemberAction(tempManagerId, {
      requireRole: asAdmin,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      admin: mock as any,
      revalidatePath: () => {},
    });
    assert.equal(okRes.success, true);
    assert.deepEqual(mock.deletedAuthUsers, [tempManagerId]);
    assert.equal(mock.tables.shipment_customs_stages[0].assigned_to, null);
    assert.equal(mock.tables.team_activity_logs.length, 1);
    assert.equal(mock.tables.team_activity_logs[0].action, "member_deleted");

    // Activity log still shows the deleted member's name via details fallback
    const payload = await getTeamMembers({
      requireRole: asAdmin,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      admin: mock as any,
    });
    assert.equal(payload.activityLogs[0].target_name, "Temp Verify Manager");
  });

  it("Item 4: raises .landing-station--upcoming contrast to >= 4.5:1 in both themes without touching .landing-station--current", () => {
    const css = readRepoFile("src/styles/globals.css");
    assert.match(
      css,
      /\.landing-station--upcoming\s*\{[^}]*color:\s*var\(--color-text-secondary\);/,
    );
    assert.match(
      css,
      /\.landing-station--upcoming\s+\.landing-station__number\s*\{[^}]*color:\s*var\(--color-text-secondary\);/,
    );
    // Current station rules remain intact
    assert.match(
      css,
      /\.landing-station--current\s+\.landing-station__number\s*\{[^}]*color:\s*var\(--color-accent-ink\);[^}]*background-color:\s*var\(--color-accent\);/,
    );

    const light = extractCssTokenMap(css, ":root {");
    const dark = { ...light, ...extractCssTokenMap(css, 'html[data-theme="dark"] {') };

    const lightRatio = contrastRatio(
      hexToRgb(resolveHex(light["--color-text-secondary"], light)),
      hexToRgb(resolveHex(light["--color-surface"], light)),
    );
    const darkRatio = contrastRatio(
      hexToRgb(resolveHex(dark["--color-text-secondary"], dark)),
      hexToRgb(resolveHex(dark["--color-surface"], dark)),
    );
    assert.ok(lightRatio >= 4.5, `Light upcoming contrast must be >= 4.5, got ${lightRatio.toFixed(2)}`);
    assert.ok(darkRatio >= 4.5, `Dark upcoming contrast must be >= 4.5, got ${darkRatio.toFixed(2)}`);
  });
});
