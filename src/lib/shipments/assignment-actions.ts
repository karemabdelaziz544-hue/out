"use server";

/**
 * Shipment Staff Assignment Server Actions
 *
 * Admin-only (`requireRole(["admin"])`; manager remains read-only).
 * Assigns scout (`stage_5_scouting`), inspector (`stage_6_inspection`), and
 * for food shipments an additional food inspector (`stage_4_type_procedures`).
 * Creates the stage row if it does not yet exist, and logs every change in
 * `shipment_stage_history`.
 */

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordShipmentActivityEvent } from "./activity-log";
import { CANCELLED_SHIPMENT_ERROR, isShipmentCancelled } from "./cancelled-guard";

export type ShipmentAssignmentSlot = "scout" | "inspector" | "food_inspector";

export interface AssignShipmentStaffInput {
  shipmentId: string;
  roleSlot: ShipmentAssignmentSlot;
  memberId: string | null;
}

export interface AssignShipmentStaffResult {
  success: boolean;
  message?: string;
  error?: string;
}

export interface AssignShipmentStaffDeps {
  requireRole?: typeof requireRole;
  admin?: SupabaseClient;
  revalidatePath?: typeof revalidatePath;
}

const SLOT_STAGE_CONFIG: Record<
  ShipmentAssignmentSlot,
  {
    stageKey:
      | "stage_5_scouting"
      | "stage_6_inspection"
      | "stage_4_type_procedures";
    stageOrder: number;
    expectedRole: "scout" | "inspector";
    label: string;
  }
> = {
  scout: {
    stageKey: "stage_5_scouting",
    stageOrder: 5,
    expectedRole: "scout",
    label: "الكشاف (الكشف المجاني)",
  },
  inspector: {
    stageKey: "stage_6_inspection",
    stageOrder: 6,
    expectedRole: "inspector",
    label: "المعاين (المعاينة)",
  },
  food_inspector: {
    stageKey: "stage_4_type_procedures",
    stageOrder: 7,
    expectedRole: "inspector",
    label: "معاين سلامة الغذاء",
  },
};

export async function assignShipmentStaffAction(
  input: AssignShipmentStaffInput,
  deps?: AssignShipmentStaffDeps,
): Promise<AssignShipmentStaffResult> {
  try {
    const adminUser = await (deps?.requireRole ?? requireRole)(["admin"]);
    if (!adminUser || adminUser.role !== "admin") {
      return { success: false, error: "غير مصرح لك بتعيين موظفي الشحنة." };
    }

    const shipmentId = (input.shipmentId || "").trim();
    if (!shipmentId) {
      return { success: false, error: "معرّف الشحنة غير محدد." };
    }

    const slotConfig = SLOT_STAGE_CONFIG[input.roleSlot];
    if (!slotConfig) {
      return { success: false, error: "نوع التعيين المطلوب غير صالح." };
    }

    const admin = deps?.admin ?? createAdminClient();

    const { data: shipmentRow, error: shipErr } = await admin
      .from("shipments")
      .select("id, status, goods_category, reference_number")
      .eq("id", shipmentId)
      .maybeSingle();

    const shipment = shipmentRow as {
      id: string;
      status: string;
      goods_category: string | null;
      reference_number: string | null;
    } | null;

    if (shipErr || !shipment) {
      return { success: false, error: "الشحنة غير موجودة." };
    }

    if (isShipmentCancelled(shipment.status)) {
      return { success: false, error: CANCELLED_SHIPMENT_ERROR };
    }

    if (input.roleSlot === "food_inspector" && shipment.goods_category !== "food") {
      return {
        success: false,
        error: "تعيين معاين سلامة الغذاء متاح فقط للشحنات الغذائية.",
      };
    }

    const cleanMemberId = input.memberId?.trim() || null;
    let assigneeName: string | null = null;

    if (cleanMemberId) {
      const { data: memberRow } = await admin
        .from("profiles")
        .select("id, full_name, email, role, is_active")
        .eq("id", cleanMemberId)
        .maybeSingle();

      const member = memberRow as {
        id: string;
        full_name: string | null;
        email: string;
        role: string;
        is_active: boolean;
      } | null;

      if (!member || member.is_active === false) {
        return { success: false, error: "العضو المحدد غير نشط أو غير موجود." };
      }

      if (member.role !== slotConfig.expectedRole) {
        return {
          success: false,
          error: `دور العضو المحدد لا يطابق متطلبات ${slotConfig.label}.`,
        };
      }

      assigneeName = member.full_name?.trim() || member.email;
    }

    const { data: existingStage } = await admin
      .from("shipment_customs_stages")
      .select("id, is_applicable")
      .eq("shipment_id", shipmentId)
      .eq("stage_key", slotConfig.stageKey)
      .maybeSingle();

    const nowIso = new Date().toISOString();

    if (existingStage && (existingStage as { id: string }).id) {
      const stageId = (existingStage as { id: string }).id;
      const updatePatch: Record<string, unknown> = {
        assigned_to: cleanMemberId,
        expected_role: slotConfig.expectedRole,
        updated_by: adminUser.id,
        updated_at: nowIso,
      };
      if (input.roleSlot === "food_inspector" && cleanMemberId) {
        updatePatch.is_applicable = true;
      }

      const { error: updateErr } = await admin
        .from("shipment_customs_stages")
        .update(updatePatch)
        .eq("id", stageId);

      if (updateErr) {
        return { success: false, error: "تعذر تحديث تعيين المرحلة في قاعدة البيانات." };
      }
    } else {
      const { error: insertErr } = await admin
        .from("shipment_customs_stages")
        .insert({
          shipment_id: shipmentId,
          stage_key: slotConfig.stageKey,
          stage_order: slotConfig.stageOrder,
          status: "pending",
          is_applicable: true,
          expected_role: slotConfig.expectedRole,
          role_confirmed: true,
          assigned_to: cleanMemberId,
          stage_data: {},
          updated_by: adminUser.id,
          updated_at: nowIso,
        });

      if (insertErr) {
        return { success: false, error: "تعذر إنشاء سجل المرحلة لتعيين الموظف." };
      }
    }

    const note = cleanMemberId
      ? `عيّن ${adminUser.fullName} «${assigneeName}» في خانة ${slotConfig.label}`
      : `ألغى ${adminUser.fullName} تعيين ${slotConfig.label}`;

    await recordShipmentActivityEvent({
      supabase: admin,
      shipmentId,
      action: cleanMemberId ? "stage_assigned" : "stage_assignment_cleared",
      note,
      performedBy: adminUser.id,
      useAdminClient: false,
    });

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate(`/shipments/${shipmentId}`);
    revalidate("/shipments");

    return {
      success: true,
      message: cleanMemberId
        ? `تم تعيين ${assigneeName} في ${slotConfig.label} بنجاح.`
        : `تم إلغاء تعيين ${slotConfig.label}.`,
    };
  } catch (error: unknown) {
    console.error("[shipments/assignment-actions] assignShipmentStaffAction error", {
      shipmentId: input.shipmentId,
      roleSlot: input.roleSlot,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تحديث تعيين الشحنة.",
    };
  }
}
