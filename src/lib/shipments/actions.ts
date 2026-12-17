"use server";

/**
 * Shipment Server Actions
 *
 * Secure server mutations for creating shipments, saving drafts,
 * submitting clearance requests, and uploading preliminary invoices.
 * Strictly enforces customer ownership, server-side company derivation,
 * explicit goods_category selection ('agricultural' | 'industrial'),
 * and empty initial applicable_procedures (no auto-assumed Food Safety).
 */

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/auth/guards";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCustomerCompany } from "@/lib/company/queries";
import {
  buildExpiredPapersBlockMessage,
  getCairoTodayIso,
  getExpiredCompanyPapers,
} from "@/lib/company/expiry";
import { validateShipmentDocumentFile } from "@/lib/shipments/document-validation";
import {
  createNotification,
  notifyAdmins,
  finalizeNotificationDispatch,
} from "@/lib/notifications/queries";
import type { ShipmentStatus, GoodsCategory } from "@/types";
import { GOODS_CATEGORIES } from "@/types/journey";
import { CANCELLED_SHIPMENT_ERROR, isShipmentCancelled } from "./cancelled-guard";

export interface ShipmentActionResult {
  success: boolean;
  message?: string;
  error?: string;
  notificationWarning?: string;
  shipmentId?: string;
  referenceNumber?: string;
  status?: ShipmentStatus;
}

/**
 * Create or save a shipment clearance request (as draft or awaiting_pricing).
 */
export interface CreateOrSaveShipmentDeps {
  requireAuth?: typeof requireAuth;
  getCustomerCompany?: typeof getCustomerCompany;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createClient?: () => Promise<any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  createAdminClient?: () => any;
  revalidatePath?: typeof revalidatePath;
  notifyAdmins?: typeof notifyAdmins;
  createNotification?: typeof createNotification;
  now?: () => Date;
}

export async function createOrSaveShipmentAction(
  formData: FormData,
  deps?: CreateOrSaveShipmentDeps,
): Promise<ShipmentActionResult> {
  try {
    const currentUser = await (deps?.requireAuth ?? requireAuth)();
    const isStaffCreator =
      currentUser.role === "admin" || currentUser.role === "data_entry";

    const companyIdInput = (formData.get("company_id") as string | null)?.trim() || "";

    let targetCompany: { id: string; name: string } | null = null;
    let targetCustomerId = currentUser.id;
    let dbClient: ReturnType<typeof createAdminClient>;

    if (isStaffCreator) {
      if (!companyIdInput) {
        return {
          success: false,
          error: "يرجى اختيار الشركة والعميل التابع له الشحنة قبل الحفظ أو الإرسال.",
        };
      }

      const adminClient = (deps?.createAdminClient ?? createAdminClient)();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: foundCompany, error: companyErr } = await (adminClient.from("companies") as any)
        .select(
          "id, name, commercial_registration_expiry, tax_card_expiry, import_card_expiry, vat_expiry",
        )
        .eq("id", companyIdInput)
        .maybeSingle();

      if (companyErr || !foundCompany) {
        return {
          success: false,
          error: "الشركة المختارة غير موجودة أو تعذر تحميل بياناتها.",
        };
      }

      const todayCairoIso = getCairoTodayIso(deps?.now?.());
      const expiredPapers = getExpiredCompanyPapers(foundCompany, todayCairoIso);
      if (expiredPapers.length > 0) {
        return {
          success: false,
          error: buildExpiredPapersBlockMessage(expiredPapers, {
            companyName: foundCompany.name,
            isAdmin: true,
          }),
        };
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: linkedCustomers, error: custErr } = await (adminClient.from("profiles") as any)
        .select("id, is_active, created_at")
        .eq("company_id", foundCompany.id)
        .eq("role", "customer")
        .order("is_active", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(1);

      const linkedCustomer = Array.isArray(linkedCustomers) ? linkedCustomers[0] : null;
      if (custErr || !linkedCustomer?.id) {
        return {
          success: false,
          error:
            "لا يوجد حساب عميل مرتبط بهذه الشركة. يرجى ربط عميل بالشركة أولاً قبل إنشاء الشحنة.",
        };
      }

      targetCompany = { id: foundCompany.id, name: foundCompany.name };
      targetCustomerId = linkedCustomer.id;
      dbClient = adminClient;
    } else {
      // 1. Verify that Customer has a linked Company (Server-side ownership verification)
      const company = await (deps?.getCustomerCompany ?? getCustomerCompany)();
      if (!company) {
        return {
          success: false,
          error:
            "يرجى استكمال بيانات الشركة أولًا قبل إنشاء طلب تخليص شحنة.",
        };
      }
      const todayCairoIso = getCairoTodayIso(deps?.now?.());
      const expiredPapers = getExpiredCompanyPapers(company, todayCairoIso);
      if (expiredPapers.length > 0) {
        return {
          success: false,
          error: buildExpiredPapersBlockMessage(expiredPapers, {
            companyName: company.name,
            isAdmin: false,
          }),
        };
      }
      targetCompany = { id: company.id, name: company.name };
      dbClient = await (deps?.createClient ?? createClient)();
    }

    const shipmentIdInput = formData.get("shipment_id") as string | null;
    const actionType = (formData.get("action_type") as string) || "submit"; // 'draft' | 'submit'
    const goodsCategoryRaw = (formData.get("goods_category") as string | null)?.trim() || null;
    const supplierName = (formData.get("supplier_name") as string | null)?.trim() || null;
    const countryOfOrigin = (formData.get("country_of_origin") as string | null)?.trim() || null;
    const portOfArrival = (formData.get("port_of_arrival") as string | null)?.trim() || null;
    const goodsDescription = (formData.get("goods_description") as string | null)?.trim() || null;
    const packagesCountRaw = formData.get("packages_count") as string | null;
    const packageType = (formData.get("package_type") as string | null)?.trim() || null;
    const grossWeightRaw = formData.get("gross_weight") as string | null;
    const notes = (formData.get("notes") as string | null)?.trim() || null;

    const goodsCategory: GoodsCategory | null =
      goodsCategoryRaw && GOODS_CATEGORIES.includes(goodsCategoryRaw as GoodsCategory)
        ? (goodsCategoryRaw as GoodsCategory)
        : null;

    const packagesCount =
      packagesCountRaw && !isNaN(Number(packagesCountRaw))
        ? Math.max(0, parseInt(packagesCountRaw, 10))
        : null;

    const grossWeight =
      grossWeightRaw && !isNaN(Number(grossWeightRaw))
        ? Math.max(0, parseFloat(grossWeightRaw))
        : null;

    const file = formData.get("preliminary_invoice") as File | null;
    const hasNewFile = file instanceof File && file.size > 0;
    let resolvedFileMimeType: string | null = null;

    if (hasNewFile) {
      const fileValidation = validateShipmentDocumentFile(file);
      if (!fileValidation.valid) {
        return {
          success: false,
          error: fileValidation.error,
        };
      }
      resolvedFileMimeType = fileValidation.mimeType;
    }

    const supabase = dbClient;

    let shipmentId = shipmentIdInput;
    let existingShipment: {
      id: string;
      company_id: string;
      customer_id: string;
      status: string;
      reference_number: string;
      goods_category?: GoodsCategory | null;
    } | null = null;

    if (shipmentId) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase.from("shipments") as any)
        .select("id, company_id, customer_id, status, reference_number, goods_category")
        .eq("id", shipmentId)
        .maybeSingle();

      if (error || !data) {
        return { success: false, error: "الشحنة غير موجودة." };
      }

      if (!isStaffCreator && (data.company_id !== targetCompany.id || data.customer_id !== currentUser.id)) {
        return { success: false, error: "غير مصرح لك بتعديل هذه الشحنة." };
      }

      if (isStaffCreator && data.company_id !== targetCompany.id) {
        return { success: false, error: "الشركة المختارة لا تطابق شركة المسودة." };
      }

      if (isShipmentCancelled(data.status)) {
        return {
          success: false,
          error: CANCELLED_SHIPMENT_ERROR,
        };
      }

      if (data.status !== "draft") {
        return {
          success: false,
          error:
            actionType === "submit"
              ? "لا يمكن إعادة إرسال هذه الشحنة لأنها لم تعد في حالة المسودة."
              : "لا يمكن تعديل هذه الشحنة لأنها دخلت مرحلة المعالجة بالفعل.",
        };
      }

      existingShipment = data;
    }

    let hasExistingInvoice = false;
    if (shipmentId) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { count } = await (supabase.from("documents") as any)
        .select("id", { count: "exact", head: true })
        .eq("shipment_id", shipmentId);
      hasExistingInvoice = (count ?? 0) > 0;
    }

    // Submission Validations:
    if (actionType === "submit") {
      if (!goodsCategory) {
        return {
          success: false,
          error: "يرجى اختيار نوع الشحنة (زراعية أو صناعية).",
        };
      }
      if (!goodsDescription) {
        return {
          success: false,
          error: "يرجى إدخال وصف مختصر للبضاعة.",
        };
      }
      if (!supplierName) {
        return {
          success: false,
          error: "يرجى إدخال اسم المورد.",
        };
      }
      if (!countryOfOrigin) {
        return {
          success: false,
          error: "يرجى تحديد بلد المنشأ.",
        };
      }
      if (!portOfArrival) {
        return {
          success: false,
          error: "يرجى تحديد ميناء الوصول.",
        };
      }
      if (!hasNewFile && !hasExistingInvoice) {
        return {
          success: false,
          error: "يرجى رفع الفاتورة المبدئية لإتمام إرسال طلب التخليص.",
        };
      }
    }

    const targetStatus: ShipmentStatus =
      actionType === "submit" ? "awaiting_pricing" : "draft";

    const resolvedGoodsCategory: GoodsCategory =
      goodsCategory || existingShipment?.goods_category || "industrial";

    let referenceNumber = existingShipment?.reference_number || "";

    if (existingShipment) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: updated, error: updateErr } = await (supabase.from("shipments") as any)
        .update({
          status: targetStatus,
          goods_category: resolvedGoodsCategory,
          supplier_name: supplierName,
          country_of_origin: countryOfOrigin,
          port_of_arrival: portOfArrival,
          goods_description: goodsDescription,
          packages_count: packagesCount,
          package_type: packageType,
          gross_weight: grossWeight,
          notes: notes,
          updated_by: currentUser.id,
        })
        .eq("id", shipmentId!)
        .eq("status", "draft")
        .select("id, reference_number, status")
        .single();

      if (updateErr) {
        if (process.env.NODE_ENV === "development") {
          console.error("[createOrSaveShipmentAction] Update error:", updateErr);
        }
        return { success: false, error: "تعذر تحديث بيانات الشحنة." };
      }

      referenceNumber = updated.reference_number;
    } else {
      // Insert new shipment — applicable_procedures starts empty '{}' (Admin selects manually)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: inserted, error: insertErr } = await (supabase.from("shipments") as any)
        .insert({
          company_id: targetCompany.id,
          customer_id: targetCustomerId,
          created_by: currentUser.id,
          updated_by: currentUser.id,
          management_mode: isStaffCreator ? "admin_managed" : "self_service",
          status: targetStatus,
          goods_category: resolvedGoodsCategory,
          applicable_procedures: [],
          supplier_name: supplierName,
          country_of_origin: countryOfOrigin,
          port_of_arrival: portOfArrival,
          goods_description: goodsDescription,
          packages_count: packagesCount,
          package_type: packageType,
          gross_weight: grossWeight,
          notes: notes,
        })
        .select("id, reference_number, status")
        .single();

      if (insertErr || !inserted) {
        if (process.env.NODE_ENV === "development") {
          console.error("[createOrSaveShipmentAction] Insert error:", insertErr);
        }
        return { success: false, error: "تعذر إنشاء طلب التخليص للشحنة." };
      }

      shipmentId = inserted.id;
      referenceNumber = inserted.reference_number;
    }

    // Upload Preliminary Invoice if provided
    if (hasNewFile && shipmentId) {
      const sanitizedFileName = file.name
        .replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, "_")
        .toLowerCase();
      const documentId = crypto.randomUUID();
      const storagePath = `${targetCustomerId}/${documentId}/${sanitizedFileName}`;
      const uploadMimeType = resolvedFileMimeType || file.type || "application/pdf";

      const fileBytes = await file.arrayBuffer();
      const fileBuffer = Buffer.from(fileBytes);

      const { error: storageError } = await supabase.storage
        .from("documents")
        .upload(storagePath, fileBuffer, {
          contentType: uploadMimeType,
          upsert: false,
        });

      if (storageError) {
        if (process.env.NODE_ENV === "development") {
          console.error("[createOrSaveShipmentAction] Storage error:", storageError);
        }
        return {
          success: false,
          error:
            "تم حفظ بيانات الشحنة، ولكن تعذر رفع ملف الفاتورة المبدئية. يرجى إعادة المحاولة.",
        };
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: docDbError } = await (supabase.from("documents") as any).insert({
        id: documentId,
        customer_id: targetCustomerId,
        company_id: targetCompany.id,
        shipment_id: shipmentId,
        title: "الفاتورة المبدئية",
        file_name: file.name,
        file_path: storagePath,
        file_size: file.size,
        mime_type: uploadMimeType,
        document_type: "فاتورة مبدئية",
        status: "pending",
        approved_at: null,
        approved_by: null,
      });

      if (docDbError) {
        if (process.env.NODE_ENV === "development") {
          console.error("[createOrSaveShipmentAction] Doc DB error:", docDbError);
        }
        await supabase.storage.from("documents").remove([storagePath]);
      }
    }

    const revalidate = deps?.revalidatePath ?? revalidatePath;
    revalidate("/my-shipments");
    revalidate("/shipments");
    revalidate("/dashboard");
    if (shipmentId) {
      revalidate(`/my-shipments/${shipmentId}`);
      revalidate(`/shipments/${shipmentId}`);
    }

    let notifResult = null;
    if (actionType === "submit" && shipmentId) {
      if (isStaffCreator) {
        notifResult = await (deps?.createNotification ?? createNotification)({
          userId: targetCustomerId,
          title: "تم إنشاء شحنة جديدة لحسابكم",
          message: `قام فريق OUT بإنشاء شحنة جديدة برقم ${referenceNumber || ""} لشركة ${targetCompany.name}.`,
          type: "info",
          link: `/my-shipments/${shipmentId}`,
        });
      } else {
        notifResult = await (deps?.notifyAdmins ?? notifyAdmins)({
          shipmentId,
          title: "طلب تخليص شحنة جديد",
          message: `تم إرسال طلب تخليص شحنة جديد برقم ${referenceNumber || ""} من شركة ${targetCompany.name}.`,
          type: "info",
          link: `/shipments/${shipmentId}`,
        });
      }
    }

    const notifFinal =
      actionType === "submit"
        ? finalizeNotificationDispatch({
            action: "createOrSaveShipmentAction",
            shipmentId,
            baseMessage: isStaffCreator
              ? "تم إنشاء الشحنة وإرسالها للتسعير وإبلاغ العميل بنجاح."
              : "تم إرسال طلب التخليص بنجاح، وسيتم مراجعته وتحديد السعر المبدئي.",
            result: notifResult,
          })
        : { message: "تم حفظ مسودة الشحنة بنجاح.", notificationWarning: undefined };

    return {
      success: true,
      message: notifFinal.message,
      notificationWarning: notifFinal.notificationWarning,
      shipmentId: shipmentId || undefined,
      referenceNumber,
      status: targetStatus,
    };
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.error("[createOrSaveShipmentAction] Exception:", err);
    }
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء معالجة طلب التخليص.",
    };
  }
}

/**
 * Delete a draft shipment owned by the current customer.
 */
export async function deleteShipmentDraftAction(
  shipmentId: string,
): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const currentUser = await requireAuth();
    const company = await getCustomerCompany();

    if (!company) {
      return { success: false, error: "غير مصرح." };
    }

    const supabase = await createClient();

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: shipment, error } = await (supabase.from("shipments") as any)
      .select("id, company_id, customer_id, status")
      .eq("id", shipmentId)
      .maybeSingle();

    if (error || !shipment) {
      return { success: false, error: "الشحنة غير موجودة." };
    }

    if (
      shipment.company_id !== company.id ||
      shipment.customer_id !== currentUser.id
    ) {
      return { success: false, error: "غير مصرح لك بحذف هذه الشحنة." };
    }

    if (shipment.status !== "draft") {
      return {
        success: false,
        error: "لا يمكن حذف الشحنة إلا إذا كانت في حالة مسودة.",
      };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: docs } = await (supabase.from("documents") as any)
      .select("id, file_path")
      .eq("shipment_id", shipmentId);

    if (docs && docs.length > 0) {
      const paths = docs.map((d: { file_path: string }) => d.file_path).filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from("documents").remove(paths);
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase.from("documents") as any)
        .delete()
        .eq("shipment_id", shipmentId);
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: delErr } = await (supabase.from("shipments") as any)
      .delete()
      .eq("id", shipmentId);

    if (delErr) {
      return { success: false, error: "تعذر حذف المسودة." };
    }

    revalidatePath("/my-shipments");
    revalidatePath("/shipments");

    return {
      success: true,
      message: "تم حذف المسودة بنجاح.",
    };
  } catch (err) {
    if (process.env.NODE_ENV === "development") {
      console.error("[deleteShipmentDraftAction] Exception:", err);
    }
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء محاولة حذف المسودة.",
    };
  }
}
