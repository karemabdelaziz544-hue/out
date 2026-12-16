import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  changeTeamMemberRoleAction,
  createTeamMemberAction,
  toggleTeamMemberActiveAction,
} from "../team/actions";
import { assignShipmentStaffAction } from "../shipments/assignment-actions";
import { ROLE_NAVIGATION } from "../../config/navigation";
import { canRoleAccessRoute } from "../../config/route-access";
import { hasPermission } from "../../config/permissions";

const REPO_ROOT = path.resolve(process.cwd());

function readFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

type Row = Record<string, unknown>;

function createMockSupabase(seed: {
  profiles?: Row[];
  shipments?: Row[];
  shipment_customs_stages?: Row[];
} = {}) {
  const tables: Record<string, Row[]> = {
    profiles: [...(seed.profiles || [])],
    shipments: [...(seed.shipments || [])],
    shipment_customs_stages: [...(seed.shipment_customs_stages || [])],
    shipment_stage_history: [],
    team_activity_logs: [],
  };
  const authUsers: Array<{
    id: string;
    email: string;
    email_confirm?: boolean;
    password?: string;
  }> = [];

  function buildQuery(tableName: string) {
    const rows = tables[tableName];
    if (!rows) throw new Error(`Unknown table ${tableName}`);

    let op: "select" | "insert" | "update" | "upsert" = "select";
    let payload: unknown = null;
    const filters: Array<(r: Row) => boolean> = [];
    let limitCount: number | null = null;
    let expectSingle = false;

    const execute = async () => {
      if (op === "insert") {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Row[] = [];
        for (const raw of items as Row[]) {
          const copy: Row = {
            id: raw.id || crypto.randomUUID(),
            created_at: new Date().toISOString(),
            ...raw,
          };
          rows.push(copy);
          inserted.push(copy);
        }
        return { data: expectSingle ? inserted[0] : inserted, error: null };
      }

      if (op === "upsert") {
        const raw = payload as Row;
        const idx = rows.findIndex((r) => r.id === raw.id);
        const copy: Row = {
          created_at: idx >= 0 ? rows[idx].created_at : new Date().toISOString(),
          ...(idx >= 0 ? rows[idx] : {}),
          ...raw,
        };
        if (idx >= 0) rows[idx] = copy;
        else rows.push(copy);
        return { data: expectSingle ? copy : [copy], error: null };
      }

      if (op === "update") {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const r of matched) Object.assign(r, payload as Row);
        return { data: expectSingle ? (matched[0] ?? null) : matched, error: null };
      }

      let matched = rows.filter((r) => filters.every((f) => f(r)));
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      if (expectSingle) return { data: matched[0] ?? null, error: null };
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
      upsert(data: unknown) {
        op = "upsert";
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
      ilike(col: string, pattern: string) {
        const clean = pattern.replace(/%/g, "").toLowerCase();
        filters.push((r) => String(r[col] || "").toLowerCase() === clean);
        return builder;
      },
      limit(n: number) {
        limitCount = n;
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
    from: (t: string) => buildQuery(t),
    auth: {
      admin: {
        async createUser(params: {
          email: string;
          password?: string;
          email_confirm?: boolean;
        }) {
          if (authUsers.some((u) => u.email.toLowerCase() === params.email.toLowerCase())) {
            return {
              data: { user: null },
              error: { message: "User already registered" },
            };
          }
          const id = crypto.randomUUID();
          authUsers.push({
            id,
            email: params.email,
            password: params.password,
            email_confirm: params.email_confirm,
          });
          return { data: { user: { id, email: params.email } }, error: null };
        },
        async deleteUser(id: string) {
          const idx = authUsers.findIndex((u) => u.id === id);
          if (idx >= 0) authUsers.splice(idx, 1);
          return { data: {}, error: null };
        },
      },
    },
  };

  return {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    client: client as any,
    tables,
    authUsers,
  };
}

describe("Team Management, Role Permissions & Shipment Assignment", () => {
  it("createTeamMemberAction creates confirmed auth user + staff profile, rejects duplicate emails, sends no email, and logs team_activity_logs", async () => {
    const adminId = crypto.randomUUID();
    const mock = createMockSupabase({
      profiles: [
        {
          id: adminId,
          full_name: "المدير الرئيسي",
          email: "main.admin@out.eg",
          role: "admin",
          is_active: true,
        },
      ],
    });

    const actingAdmin = {
      id: adminId,
      email: "main.admin@out.eg",
      fullName: "المدير الرئيسي",
      phone: null,
      avatarUrl: null,
      role: "admin" as const,
      isActive: true,
    };

    const res = await createTeamMemberAction(
      {
        full_name: "محمود الكشاف",
        email: "Scout.One@OUT.EG",
        phone: "+201001112233",
        role: "scout",
      },
      {
        requireRole: async () => actingAdmin,
        admin: mock.client,
        revalidatePath: () => {},
      },
    );

    assert.equal(res.success, true);
    assert.ok(res.memberId);
    assert.match(res.message || "", /forgot-password/);
    assert.equal(mock.authUsers.length, 1);
    assert.equal(mock.authUsers[0].email_confirm, true);
    assert.equal(mock.authUsers[0].email, "scout.one@out.eg");

    const createdProfile = mock.tables.profiles.find((p) => p.id === res.memberId);
    assert.ok(createdProfile);
    assert.equal(createdProfile.role, "scout");
    assert.equal(createdProfile.is_active, true);
    assert.equal(createdProfile.full_name, "محمود الكشاف");

    assert.equal(mock.tables.team_activity_logs.length, 1);
    assert.equal(mock.tables.team_activity_logs[0].action, "member_created");
    assert.equal(mock.tables.team_activity_logs[0].actor_id, adminId);
    assert.equal(mock.tables.team_activity_logs[0].target_user_id, res.memberId);

    // Duplicate email rejected without changing anything
    const dupRes = await createTeamMemberAction(
      {
        full_name: "مكرر",
        email: "scout.one@out.eg",
        role: "inspector",
      },
      {
        requireRole: async () => actingAdmin,
        admin: mock.client,
        revalidatePath: () => {},
      },
    );
    assert.equal(dupRes.success, false);
    assert.match(dupRes.error || "", /مسجل مسبقاً/);
    assert.equal(mock.authUsers.length, 1);
    assert.equal(mock.tables.team_activity_logs.length, 1);
  });

  it("changeTeamMemberRoleAction and toggleTeamMemberActiveAction refuse self-changes and last remaining active admin, and log valid changes", async () => {
    const admin1Id = crypto.randomUUID();
    const staffId = crypto.randomUUID();
    const mock = createMockSupabase({
      profiles: [
        {
          id: admin1Id,
          full_name: "المدير الأول",
          email: "a1@out.eg",
          role: "admin",
          is_active: true,
        },
        {
          id: staffId,
          full_name: "موظف",
          email: "s1@out.eg",
          role: "scout",
          is_active: true,
        },
      ],
    });

    const actingAdmin1 = {
      id: admin1Id,
      email: "a1@out.eg",
      fullName: "المدير الأول",
      phone: null,
      avatarUrl: null,
      role: "admin" as const,
      isActive: true,
    };

    // Self role change refused
    const selfRole = await changeTeamMemberRoleAction(admin1Id, "manager", {
      requireRole: async () => actingAdmin1,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(selfRole.success, false);

    // Self disable refused
    const selfDisable = await toggleTeamMemberActiveAction(admin1Id, false, {
      requireRole: async () => actingAdmin1,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(selfDisable.success, false);

    // Promote staff -> admin, then test last-active-admin protection when another admin acts
    const promote = await changeTeamMemberRoleAction(staffId, "admin", {
      requireRole: async () => actingAdmin1,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(promote.success, true);

    // Disable staff (leaving admin1 as the ONLY active admin)
    const disableStaff = await toggleTeamMemberActiveAction(staffId, false, {
      requireRole: async () => actingAdmin1,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(disableStaff.success, true);

    // Pretend another active admin exists temporarily OR verify last active admin refusal directly:
    // Re-enable staff -> staff acts on admin1 while admin1 + staff are 2 active admins -> allowed,
    // then disable staff would fail if only 1 left.
    const admin2Acting = { ...actingAdmin1, id: staffId, fullName: "الثاني" };
    await toggleTeamMemberActiveAction(staffId, true, {
      requireRole: async () => actingAdmin1,
      admin: mock.client,
      revalidatePath: () => {},
    });
    // Now demote admin1 so only staffId (admin) remains active
    const demoteAdmin1 = await changeTeamMemberRoleAction(admin1Id, "manager", {
      requireRole: async () => admin2Acting,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(demoteAdmin1.success, true);

    // Now staffId is the ONLY active admin; external check or self check blocks disabling/demoting last admin
    const externalAdminActor = { ...actingAdmin1, id: crypto.randomUUID(), fullName: "خارجي" };
    const demoteLast = await changeTeamMemberRoleAction(staffId, "scout", {
      requireRole: async () => externalAdminActor,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(demoteLast.success, false);
    assert.match(demoteLast.error || "", /آخر مدير/);

    const disableLast = await toggleTeamMemberActiveAction(staffId, false, {
      requireRole: async () => externalAdminActor,
      admin: mock.client,
      revalidatePath: () => {},
    });
    assert.equal(disableLast.success, false);
    assert.match(disableLast.error || "", /آخر مدير/);

    // Valid actions all wrote to team_activity_logs
    const actions = mock.tables.team_activity_logs.map((l) => l.action);
    assert.ok(actions.includes("role_changed"));
    assert.ok(actions.includes("member_disabled"));
    assert.ok(actions.includes("member_activated"));
  });

  it("assignShipmentStaffAction assigns scout, inspector, and food inspector (only for food shipments), creates missing stage rows, clears assignments, and logs to shipment_stage_history", async () => {
    const adminId = crypto.randomUUID();
    const scoutId = crypto.randomUUID();
    const inspectorId = crypto.randomUUID();
    const foodShipId = crypto.randomUUID();
    const indShipId = crypto.randomUUID();

    const mock = createMockSupabase({
      profiles: [
        { id: scoutId, full_name: "كشاف اختبار", email: "sc@out.eg", role: "scout", is_active: true },
        { id: inspectorId, full_name: "معاين اختبار", email: "in@out.eg", role: "inspector", is_active: true },
      ],
      shipments: [
        { id: foodShipId, goods_category: "food", reference_number: "OUT-FOOD-1" },
        { id: indShipId, goods_category: "industrial", reference_number: "OUT-IND-1" },
      ],
    });

    const adminUser = {
      id: adminId,
      email: "admin@out.eg",
      fullName: "Admin",
      phone: null,
      avatarUrl: null,
      role: "admin" as const,
      isActive: true,
    };

    // Scout assigned -> creates stage_5_scouting row when missing
    const rScout = await assignShipmentStaffAction(
      { shipmentId: foodShipId, roleSlot: "scout", memberId: scoutId },
      { requireRole: async () => adminUser, admin: mock.client, revalidatePath: () => {} },
    );
    assert.equal(rScout.success, true);
    const s5 = mock.tables.shipment_customs_stages.find(
      (s) => s.shipment_id === foodShipId && s.stage_key === "stage_5_scouting",
    );
    assert.ok(s5);
    assert.equal(s5.assigned_to, scoutId);
    assert.equal(s5.expected_role, "scout");

    // Food inspector allowed on food shipment -> writes stage_4_type_procedures
    const rFood = await assignShipmentStaffAction(
      { shipmentId: foodShipId, roleSlot: "food_inspector", memberId: inspectorId },
      { requireRole: async () => adminUser, admin: mock.client, revalidatePath: () => {} },
    );
    assert.equal(rFood.success, true);
    const sFood = mock.tables.shipment_customs_stages.find(
      (s) => s.shipment_id === foodShipId && s.stage_key === "stage_4_type_procedures",
    );
    assert.ok(sFood);
    assert.equal(sFood.assigned_to, inspectorId);

    // Food inspector rejected on industrial shipment
    const rFoodBad = await assignShipmentStaffAction(
      { shipmentId: indShipId, roleSlot: "food_inspector", memberId: inspectorId },
      { requireRole: async () => adminUser, admin: mock.client, revalidatePath: () => {} },
    );
    assert.equal(rFoodBad.success, false);

    // Clearing assignment sets assigned_to = null and logs stage_assignment_cleared
    const rClear = await assignShipmentStaffAction(
      { shipmentId: foodShipId, roleSlot: "scout", memberId: null },
      { requireRole: async () => adminUser, admin: mock.client, revalidatePath: () => {} },
    );
    assert.equal(rClear.success, true);
    assert.equal(s5.assigned_to, null);

    // History events recorded
    assert.equal(mock.tables.shipment_stage_history.length, 3);
    assert.equal(mock.tables.shipment_stage_history[0].action, "stage_assigned");
    assert.equal(mock.tables.shipment_stage_history[2].action, "stage_assignment_cleared");

    // Non-admin refused
    const rManager = await assignShipmentStaffAction(
      { shipmentId: foodShipId, roleSlot: "scout", memberId: scoutId },
      {
        requireRole: async () => {
          throw new Error("Unauthorized");
        },
        admin: mock.client,
        revalidatePath: () => {},
      },
    );
    assert.equal(rManager.success, false);
  });

  it("enforces updated ROLE_NAVIGATION and route-access matrix for staff roles without touching admin or manager", () => {
    // data_entry: has العملاء, does NOT have tasks
    assert.ok(ROLE_NAVIGATION.data_entry.some((i) => i.href === "/customers" && i.label === "العملاء"));
    assert.equal(ROLE_NAVIGATION.data_entry.some((i) => i.href === "/tasks"), false);
    assert.equal(hasPermission("data_entry", "view:customers"), true);
    assert.equal(hasPermission("data_entry", "view:tasks"), false);
    assert.equal(canRoleAccessRoute("data_entry", "/customers"), true);
    assert.equal(canRoleAccessRoute("data_entry", "/tasks"), false);

    // scout & inspector: no tasks nav item, denied /tasks, /team, /customers
    assert.equal(ROLE_NAVIGATION.scout.some((i) => i.href === "/tasks"), false);
    assert.equal(ROLE_NAVIGATION.inspector.some((i) => i.href === "/tasks"), false);
    for (const role of ["scout", "inspector"] as const) {
      assert.equal(canRoleAccessRoute(role, "/tasks"), false);
      assert.equal(canRoleAccessRoute(role, "/team"), false);
      assert.equal(canRoleAccessRoute(role, "/customers"), false);
      assert.equal(canRoleAccessRoute(role, "/shipments"), true);
    }

    // admin & manager retain tasks & team nav items; /team route is admin-only
    assert.ok(ROLE_NAVIGATION.admin.some((i) => i.href === "/tasks"));
    assert.ok(ROLE_NAVIGATION.manager.some((i) => i.href === "/tasks"));
    assert.equal(canRoleAccessRoute("admin", "/team"), true);
    assert.equal(canRoleAccessRoute("manager", "/team"), false);

    // No placeholder remaining on /team page
    const teamPage = readFile("src/app/(dashboard)/team/page.tsx");
    assert.doesNotMatch(teamPage, /قيد التطوير/);
    assert.match(teamPage, /TeamManagementView/);
  });
});
