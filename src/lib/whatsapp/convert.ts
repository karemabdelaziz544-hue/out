"use server";

/**
 * WhatsApp Intake — Admin Review & Conversion Server Actions
 *
 * Strictly additive: never calls or modifies `createOrSaveShipmentAction`.
 * Operator never creates customer accounts — accounts are provisioned
 * automatically at intake completion; the operator only reviews, fixes,
 * optionally re-links to another existing customer, and converts to a draft shipment.
 */

import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireRole } from "@/lib/auth/guards";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildPasswordResetRedirectUrl,
  mintPasswordSetupLink,
} from "./account";
import { sendTemplate, sendText } from "./client";
import { validateEmailAddress } from "./phone";
import { isConversationWindowOpen } from "./session";
import { calculateEgyptianCustomsDuty } from "@/lib/tariff/calc";
import { findCountryByNameOrCode } from "@/config/countries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { recordShipmentActivityEvent } from "@/lib/shipments/activity-log";
import {
  buildDutyEstimateTemplateComponents,
  getWhatsAppTemplateByKey,
  isWhatsAppTemplateApproved,
  renderDutyEstimateTemplateBody,
} from "@/config/whatsapp-templates";
import {
  mapIntakeDocTypeToShipmentDocument,
  WHATSAPP_INTAKE_DOCUMENT_TYPES,
  type WhatsAppIntakeDocumentRow,
  type WhatsAppIntakeDocumentType,
  type WhatsAppIntakeDraftRow,
} from "./types";

export interface IntakeActionResult {
  success: boolean;
  message?: string;
  warning?: string;
  error?: string;
  shipmentId?: string;
}

/**
 * Save operator edits to draft answers before conversion.
 */
export async function updateIntakeDraftAction(
  draftId: string,
  input: {
    customer_email?: string | null;
    goods_category?: string | null;
    supplier_name?: string | null;
    country_of_origin?: string | null;
    port_of_arrival?: string | null;
    goods_description?: string | null;
    packages_count?: number | string | null;
    package_type?: string | null;
    gross_weight?: number | string | null;
    notes?: string | null;
  },
): Promise<IntakeActionResult> {
  try {
    await requireRole(["admin"]);
    const admin = createAdminClient();

    const { data: existing } = await admin
      .from("whatsapp_intake_drafts")
      .select("id, status, conversation_id")
      .eq("id", draftId)
      .maybeSingle();

    if (!existing) {
      return { success: false, error: "الطلب غير موجود." };
    }

    const existingDraft = existing as {
      id: string;
      status: string;
      conversation_id: string | null;
    };

    if (existingDraft.status === "converted") {
      return {
        success: false,
        error: "لا يمكن تعديل طلب تم تحويله بالفعل إلى شحنة.",
      };
    }

    const VALID_GOODS_CATEGORIES = [
      "agricultural",
      "industrial",
      "food",
      "other",
    ] as const;
    const goodsCategory =
      input.goods_category &&
      (VALID_GOODS_CATEGORIES as readonly string[]).includes(
        input.goods_category,
      )
        ? input.goods_category
        : null;

    let normalizedEmail: string | null = null;
    if (input.customer_email && input.customer_email.trim()) {
      const check = validateEmailAddress(input.customer_email);
      if (!check.valid) {
        return {
          success: false,
          error: "البريد الإلكتروني غير صحيح. اكتبه بالشكل example@domain.com",
        };
      }
      normalizedEmail = check.normalized;
    }

    let packagesCount: number | null = null;
    if (
      input.packages_count !== null &&
      input.packages_count !== undefined &&
      String(input.packages_count).trim() !== ""
    ) {
      const n = Number(input.packages_count);
      if (!Number.isInteger(n) || n < 0) {
        return { success: false, error: "عدد الطرود يجب أن يكون رقماً صحيحاً." };
      }
      packagesCount = n;
    }

    let grossWeight: number | null = null;
    if (
      input.gross_weight !== null &&
      input.gross_weight !== undefined &&
      String(input.gross_weight).trim() !== ""
    ) {
      const w = Number(input.gross_weight);
      if (!Number.isFinite(w) || w < 0) {
        return { success: false, error: "الوزن الإجمالي يجب أن يكون رقماً صالحاً." };
      }
      grossWeight = w;
    }

    const { error } = await admin
      .from("whatsapp_intake_drafts")
      .update({
        customer_email: normalizedEmail,
        supplier_name: input.supplier_name?.trim() || null,
        country_of_origin: input.country_of_origin?.trim() || null,
        port_of_arrival: input.port_of_arrival?.trim() || null,
        goods_description: input.goods_description?.trim() || null,
        packages_count: packagesCount,
        package_type: input.package_type?.trim() || null,
        gross_weight: grossWeight,
        notes: input.notes?.trim() || null,
      })
      .eq("id", draftId);

    if (error) {
      console.error("[whatsapp/convert] updateIntakeDraftAction error", {
        draftId,
        error: error.message,
      });
      return { success: false, error: "تعذر حفظ التعديلات. يرجى المحاولة مجدداً." };
    }

    if (goodsCategory && existingDraft.conversation_id) {
      const { data: conv } = await admin
        .from("whatsapp_conversations")
        .select("answers")
        .eq("id", existingDraft.conversation_id)
        .maybeSingle();
      const prevAnswers =
        ((conv as { answers?: Record<string, unknown> } | null)?.answers as
          | Record<string, unknown>
          | undefined) || {};
      await admin
        .from("whatsapp_conversations")
        .update({ answers: { ...prevAnswers, goods_category: goodsCategory } })
        .eq("id", existingDraft.conversation_id);
    }

    revalidatePath("/intake");
    revalidatePath(`/intake/${draftId}`);
    return { success: true, message: "تم حفظ تعديلات الطلب بنجاح." };
  } catch (error: unknown) {
    console.error("[whatsapp/convert] updateIntakeDraftAction exception", {
      draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return { success: false, error: "حدث خطأ غير متوقع أثناء حفظ التعديلات." };
  }
}

/**
 * Re-label an attached intake file if the customer sent documents out of order.
 */
export async function updateIntakeDocumentTypeAction(
  draftId: string,
  documentId: string,
  documentType: WhatsAppIntakeDocumentType,
): Promise<IntakeActionResult> {
  try {
    await requireRole(["admin"]);

    if (!WHATSAPP_INTAKE_DOCUMENT_TYPES.includes(documentType)) {
      return { success: false, error: "نوع المستند غير صالح." };
    }

    const admin = createAdminClient();
    const { error } = await admin
      .from("whatsapp_intake_documents")
      .update({ document_type: documentType })
      .eq("id", documentId)
      .eq("draft_id", draftId);

    if (error) {
      console.error("[whatsapp/convert] updateIntakeDocumentTypeAction error", {
        draftId,
        documentId,
        error: error.message,
      });
      return { success: false, error: "تعذر تحديث تصنيف المستند." };
    }

    revalidatePath(`/intake/${draftId}`);
    return { success: true, message: "تم تحديث تصنيف المستند بنجاح." };
  } catch (error: unknown) {
    console.error("[whatsapp/convert] updateIntakeDocumentTypeAction exception", {
      draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return { success: false, error: "حدث خطأ غير متوقع أثناء تحديث تصنيف المستند." };
  }
}

/**
 * Re-link an intake draft (and its WhatsApp contact) to a different existing customer.
 * Admin only. Used when automatic matching picked the wrong person or failed.
 */
export async function relinkIntakeToCustomerAction(
  draftId: string,
  customerId: string,
): Promise<IntakeActionResult> {
  try {
    await requireRole(["admin"]);
    const admin = createAdminClient();

    if (!customerId?.trim()) {
      return { success: false, error: "يرجى اختيار عميل صالح." };
    }

    const { data: customer } = await admin
      .from("profiles")
      .select("id, role, company_id, email")
      .eq("id", customerId.trim())
      .maybeSingle();

    if (!customer) {
      return { success: false, error: "حساب العميل المحدد غير موجود." };
    }

    if ((customer as { role: string }).role !== "customer") {
      return {
        success: false,
        error: "لا يمكن ربط الطلب بحساب موظف. يرجى اختيار حساب عميل.",
      };
    }

    const { data: draft } = await admin
      .from("whatsapp_intake_drafts")
      .select("id, contact_id, status")
      .eq("id", draftId)
      .maybeSingle();

    if (!draft) {
      return { success: false, error: "الطلب غير موجود." };
    }

    if ((draft as { status: string }).status === "converted") {
      return {
        success: false,
        error: "لا يمكن تغيير العميل بعد تحويل الطلب إلى شحنة.",
      };
    }

    const typedCustomer = customer as {
      id: string;
      company_id: string | null;
      email: string;
    };

    const { error: draftErr } = await admin
      .from("whatsapp_intake_drafts")
      .update({
        customer_id: typedCustomer.id,
        company_id: typedCustomer.company_id ?? null,
        account_status: "linked_existing",
        account_error: null,
      })
      .eq("id", draftId);

    if (draftErr) {
      return { success: false, error: "تعذر ربط الطلب بالعميل المحدد." };
    }

    const contactId = (draft as { contact_id: string | null }).contact_id;
    if (contactId) {
      await admin
        .from("whatsapp_contacts")
        .update({
          customer_id: typedCustomer.id,
          account_status: "linked_existing",
          account_error: null,
        })
        .eq("id", contactId);
    }

    revalidatePath("/intake");
    revalidatePath(`/intake/${draftId}`);
    return { success: true, message: "تم ربط الطلب بحساب العميل المحدد بنجاح." };
  } catch (error: unknown) {
    console.error("[whatsapp/convert] relinkIntakeToCustomerAction error", {
      draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return { success: false, error: "حدث خطأ غير متوقع أثناء ربط العميل." };
  }
}

export interface ConvertDutyEstimateInput {
  tariffLineId: string;
  goodsValueEgp: number | string;
  netWeightKg?: number | string | null;
  notes?: string | null;
}

export interface ConvertIntakeDeps {
  sendText?: typeof sendText;
  sendTemplate?: typeof sendTemplate;
  isTemplateApproved?: typeof isWhatsAppTemplateApproved;
  now?: () => Date;
}

/**
 * Core conversion implementation (also callable in integration tests with a verified operatorId).
 */
export async function convertIntakeDraftCore(
  draftId: string,
  operatorId: string,
  adminClient?: SupabaseClient,
  options?: {
    dutyEstimate?: ConvertDutyEstimateInput | null;
    deps?: ConvertIntakeDeps;
  },
): Promise<IntakeActionResult> {
  const admin = adminClient ?? createAdminClient();

  // 1. Load draft and documents
  const { data: draftData, error: draftErr } = await admin
    .from("whatsapp_intake_drafts")
    .select("*")
    .eq("id", draftId)
    .maybeSingle();

  if (draftErr || !draftData) {
    return { success: false, error: "الطلب غير موجود." };
  }

  const draft = draftData as WhatsAppIntakeDraftRow;

  if (draft.status === "converted" && draft.converted_shipment_id) {
    return {
      success: true,
      shipmentId: draft.converted_shipment_id,
      message: "تم تحويل هذا الطلب إلى شحنة مسبقاً.",
    };
  }

  // 2. Require customer_id — never invent a customer on conversion
  if (!draft.customer_id) {
    return {
      success: false,
      error:
        "لا يمكن تحويل الطلب قبل ربطه بحساب عميل. يرجى استخدام «ربط بعميل آخر» أولاً.",
    };
  }

  const { data: customerProfile, error: custErr } = await admin
    .from("profiles")
    .select("id, full_name, email, phone, company_id, role")
    .eq("id", draft.customer_id)
    .maybeSingle();

  if (custErr || !customerProfile) {
    return {
      success: false,
      error: "حساب العميل المرتبط غير موجود. يرجى ربط الطلب بعميل آخر أولاً.",
    };
  }

  const customer = customerProfile as {
    id: string;
    full_name: string | null;
    email: string;
    phone: string | null;
    company_id: string | null;
    role: string;
  };

  if (customer.role !== "customer") {
    return {
      success: false,
      error: "الحساب المرتبط ليس حساب عميل. يرجى ربط الطلب بحساب عميل أولاً.",
    };
  }

  // 3. Ensure a company (shipments.company_id is NOT NULL)
  let companyId = customer.company_id || draft.company_id || null;

  if (!companyId) {
    const companyName =
      draft.supplier_name?.trim() ||
      `شركة ${customer.full_name?.trim() || customer.email.split("@")[0]}`;

    const { data: newCompany, error: compErr } = await admin
      .from("companies")
      .insert({
        name: companyName,
        email: draft.customer_email || customer.email,
        phone: customer.phone || null,
      })
      .select("id")
      .single();

    if (compErr || !newCompany?.id) {
      console.error("[whatsapp/convert] company creation failed", {
        draftId,
        error: compErr?.message,
      });
      return {
        success: false,
        error: "تعذر إنشاء سجل الشركة للعميل أثناء التحويل.",
      };
    }

    companyId = String(newCompany.id);

    // Associate company with customer profile so RLS allows them to view their shipment
    await admin
      .from("profiles")
      .update({ company_id: companyId })
      .eq("id", customer.id)
      .is("company_id", null);

    await admin
      .from("whatsapp_intake_drafts")
      .update({ company_id: companyId })
      .eq("id", draft.id);
  }

  // Resolve goods_category & 24h window from the intake conversation
  let resolvedGoodsCategory: "agricultural" | "industrial" | "food" | "other" = "other";
  let conversationWindowRow: { window_expires_at: string | null } | null = null;
  if (draft.conversation_id) {
    const { data: convData } = await admin
      .from("whatsapp_conversations")
      .select("answers, window_expires_at")
      .eq("id", draft.conversation_id)
      .maybeSingle();
    const typedConv = convData as {
      answers?: Record<string, unknown>;
      window_expires_at?: string | null;
    } | null;
    if (typedConv) {
      conversationWindowRow = { window_expires_at: typedConv.window_expires_at ?? null };
    }
    const rawCat = typedConv?.answers?.goods_category;
    if (
      rawCat === "agricultural" ||
      rawCat === "industrial" ||
      rawCat === "food" ||
      rawCat === "other"
    ) {
      resolvedGoodsCategory = rawCat;
    }
  }

  // 4. Insert shipment directly via admin client in `awaiting_pricing` so the operator can price immediately
  const { data: shipment, error: shipErr } = await admin
    .from("shipments")
    .insert({
      customer_id: customer.id,
      company_id: companyId,
      created_by: operatorId,
      status: "awaiting_pricing",
      goods_category: resolvedGoodsCategory,
      supplier_name: draft.supplier_name,
      country_of_origin: draft.country_of_origin,
      port_of_arrival: draft.port_of_arrival,
      goods_description: draft.goods_description,
      packages_count: draft.packages_count,
      package_type: draft.package_type,
      gross_weight: draft.gross_weight,
      notes: draft.notes,
    })
    .select("id, reference_number")
    .single();

  if (shipErr || !shipment?.id) {
    console.error("[whatsapp/convert] shipment insert failed", {
      draftId,
      error: shipErr?.message,
    });
    return {
      success: false,
      error: "تعذر إنشاء الشحنة. يرجى المحاولة مجدداً.",
    };
  }

  const shipmentId = String(shipment.id);
  const shipmentReference = String(
    (shipment as { id: string; reference_number?: string | null }).reference_number ||
      shipmentId,
  );

  // 5. Copy intake documents into public.documents reusing the same storage paths & taxonomy
  const { data: intakeDocs } = await admin
    .from("whatsapp_intake_documents")
    .select("*")
    .eq("draft_id", draft.id)
    .order("created_at", { ascending: true });

  const docs = (intakeDocs || []) as WhatsAppIntakeDocumentRow[];
  if (docs.length > 0) {
    const docRows = docs.map((doc) => {
      const mapped = mapIntakeDocTypeToShipmentDocument(doc.document_type);
      return {
        customer_id: customer.id,
        company_id: companyId,
        shipment_id: shipmentId,
        title: mapped.title,
        file_name:
          doc.original_file_name?.trim() ||
          doc.storage_path.split("/").pop() ||
          "document",
        file_path: doc.storage_path,
        file_size: doc.file_size ?? 0,
        mime_type: doc.mime_type || "application/octet-stream",
        document_type: mapped.document_type,
        status: "pending",
        approved_at: null,
        approved_by: null,
      };
    });

    const { error: docsInsertErr } = await admin.from("documents").insert(docRows);
    if (docsInsertErr) {
      console.error("[whatsapp/convert] documents copy failed", {
        draftId,
        shipmentId,
        error: docsInsertErr.message,
      });
      // Roll back draft shipment so we never leave an inconsistent conversion
      await admin.from("shipments").delete().eq("id", shipmentId);
      return {
        success: false,
        error: "تعذر ربط مستندات الطلب بالشحنة الجديدة. يرجى المحاولة مجدداً.",
      };
    }
  }

  // 6. Mark draft as converted and link the WhatsApp conversation to the shipment & customer
  const nowIso = new Date().toISOString();
  await admin
    .from("whatsapp_intake_drafts")
    .update({
      status: "converted",
      company_id: companyId,
      converted_shipment_id: shipmentId,
      reviewed_by: operatorId,
      reviewed_at: nowIso,
    })
    .eq("id", draft.id);

  if (draft.conversation_id) {
    await admin
      .from("whatsapp_conversations")
      .update({
        shipment_id: shipmentId,
        customer_id: customer.id,
      })
      .eq("id", draft.conversation_id);
  }

  // 7. Optional first duty estimate from intake review screen + WhatsApp notification
  let estimateWarning: string | undefined;
  const dutyInput = options?.dutyEstimate;
  if (
    dutyInput &&
    dutyInput.tariffLineId?.trim() &&
    Number(dutyInput.goodsValueEgp) > 0
  ) {
    const { data: lineRow } = await admin
      .from("tariff_lines")
      .select(
        "id, import_id, code, description_ar, duty_rate_text, duty_rate_pct, duty_rate_type, specific_unit_text, vat_rate_pct, schedule_tax_rate_text, chamber_fee_text, health_insurance_text",
      )
      .eq("id", dutyInput.tariffLineId.trim())
      .maybeSingle();

    if (lineRow) {
      const typedLine = lineRow as {
        id: string;
        import_id: string;
        code: string;
        description_ar: string;
        duty_rate_text: string;
        duty_rate_pct: number | null;
        duty_rate_type: "ad_valorem" | "specific" | "discount" | "none";
        specific_unit_text: string | null;
        vat_rate_pct: number | null;
        schedule_tax_rate_text: string | null;
        chamber_fee_text: string | null;
        health_insurance_text: string | null;
      };

      const calcRes = calculateEgyptianCustomsDuty({
        goods_value: dutyInput.goodsValueEgp,
        goods_currency: "EGP",
        fx_rate: 1,
        net_weight_kg: dutyInput.netWeightKg ?? draft.gross_weight,
        duty_rate_type: typedLine.duty_rate_type,
        duty_rate_pct: typedLine.duty_rate_pct,
        duty_rate_text: typedLine.duty_rate_text,
        specific_unit_text: typedLine.specific_unit_text,
        vat_rate_pct: typedLine.vat_rate_pct,
        schedule_tax_rate_text: typedLine.schedule_tax_rate_text,
        chamber_fee_text: typedLine.chamber_fee_text,
        health_insurance_text: typedLine.health_insurance_text,
      });

      if (!calcRes.ok) {
        estimateWarning = `تم تحويل الشحنة ولكن تعذر حفظ التقدير الجمركي: ${calcRes.error}`;
      } else {
        const nowDate = options?.deps?.now?.() ?? new Date();
        const todayCairo = getCairoTodayIso(nowDate);
        const calc = calcRes.data;

        const { data: savedEstimate, error: estErr } = await admin.rpc(
          "save_shipment_duty_estimate",
          {
            p_payload: {
              shipment_id: shipmentId,
              company_id: companyId,
              created_by: operatorId,
              hs_code: typedLine.code,
              hs_description_ar: typedLine.description_ar,
              tariff_line_id: typedLine.id,
              tariff_import_id: typedLine.import_id,
              classification_status: "confirmed",
              goods_value: calc.goods_value,
              goods_currency: "EGP",
              fx_rate: 1,
              fx_rate_date: todayCairo,
              freight_amount: 0,
              insurance_amount: 0,
              cif_egp: calc.cif_egp,
              net_weight_kg: calc.net_weight_kg,
              duty_rate_text: typedLine.duty_rate_text,
              duty_amount: calc.duty_amount,
              schedule_tax_rate_text: typedLine.schedule_tax_rate_text,
              schedule_tax_amount: calc.schedule_tax_amount,
              vat_rate_pct: calc.vat_rate_pct,
              vat_amount: calc.vat_amount,
              chamber_fee_amount: calc.chamber_fee_amount,
              health_insurance_amount: calc.health_insurance_amount,
              withholding_1pct_amount: calc.withholding_1pct_amount,
              service_fees_min: calc.service_fees_min,
              service_fees_max: calc.service_fees_max,
              total_estimated_cash_at_release: calc.total_estimated_cash_at_release,
              total_estimated_cost: calc.total_estimated_cost,
              origin_country:
                findCountryByNameOrCode(draft.country_of_origin)?.nameAr ??
                draft.country_of_origin,
              origin_country_code:
                findCountryByNameOrCode(draft.country_of_origin)?.code ?? null,
              notes: dutyInput.notes?.trim() || null,
            },
          },
        );

        if (estErr || !savedEstimate) {
          estimateWarning = `تم تحويل الشحنة ولكن تعذر حفظ التقدير الجمركي: ${estErr?.message || "خطأ غير متوقع"}`;
        } else {
          await recordShipmentActivityEvent({
            supabase: admin,
            shipmentId,
            action: "duty_estimate_created",
            note: `تم تسجيل التقدير الجمركي عند التحويل من واتساب (البند ${typedLine.code}) — إجمالي الكاش التقديري عند الإفراج: ${calc.total_estimated_cash_at_release.toLocaleString("ar-EG")} ج.م`,
            performedBy: operatorId,
          });

          // Send WhatsApp summary (24h window open -> sendText, closed -> approved template or graceful skip)
          const { data: contactRow } = draft.contact_id
            ? await admin
                .from("whatsapp_contacts")
                .select("wa_id, wa_user_id")
                .eq("id", draft.contact_id)
                .maybeSingle()
            : { data: null };

          const typedContact = contactRow as {
            wa_id: string | null;
            wa_user_id: string | null;
          } | null;

          if (typedContact && (typedContact.wa_id || typedContact.wa_user_id)) {
            const recipient = {
              toWaId: typedContact.wa_id,
              toUserId: typedContact.wa_user_id,
            };
            const dutyFormatted = calc.duty_amount.toLocaleString("en-US", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            });
            const cashFormatted = calc.total_estimated_cash_at_release.toLocaleString(
              "en-US",
              { minimumFractionDigits: 2, maximumFractionDigits: 2 },
            );
            const messageText = renderDutyEstimateTemplateBody({
              shipment_reference: shipmentReference,
              duty_total: dutyFormatted,
              total_cash: cashFormatted,
            });

            const windowOpen = conversationWindowRow
              ? isConversationWindowOpen(conversationWindowRow, nowDate.getTime())
              : false;
            const checkApproved =
              options?.deps?.isTemplateApproved ?? isWhatsAppTemplateApproved;
            const sendTextFn = options?.deps?.sendText ?? sendText;
            const sendTemplateFn = options?.deps?.sendTemplate ?? sendTemplate;

            if (windowOpen) {
              try {
                const sent = await sendTextFn(recipient, messageText);
                if (draft.conversation_id) {
                  await admin.from("whatsapp_messages").insert({
                    conversation_id: draft.conversation_id,
                    direction: "outbound",
                    wa_message_id: sent.waMessageId,
                    wa_id: typedContact.wa_id,
                    from_wa_user_id: typedContact.wa_user_id,
                    type: "text",
                    body: messageText,
                    status: "sent",
                    error: null,
                  });
                }
              } catch (waErr) {
                console.error("[whatsapp/convert] duty estimate text send failed", {
                  shipmentId,
                  error: waErr instanceof Error ? waErr.message : String(waErr),
                });
              }
            } else if (checkApproved("duty_estimate")) {
              try {
                const tpl = getWhatsAppTemplateByKey("duty_estimate");
                const comps = buildDutyEstimateTemplateComponents({
                  shipment_reference: shipmentReference,
                  duty_total: dutyFormatted,
                  total_cash: cashFormatted,
                });
                const sent = await sendTemplateFn(
                  recipient,
                  tpl?.metaName || "duty_estimate",
                  tpl?.languageCode || "ar_EG",
                  comps,
                );
                if (draft.conversation_id) {
                  await admin.from("whatsapp_messages").insert({
                    conversation_id: draft.conversation_id,
                    direction: "outbound",
                    wa_message_id: sent.waMessageId,
                    wa_id: typedContact.wa_id,
                    from_wa_user_id: typedContact.wa_user_id,
                    type: "text",
                    body: messageText,
                    status: "sent",
                    error: null,
                  });
                }
              } catch (waErr) {
                console.error("[whatsapp/convert] duty estimate template send failed", {
                  shipmentId,
                  error: waErr instanceof Error ? waErr.message : String(waErr),
                });
              }
            } else {
              // Template not approved yet: skip WhatsApp send gracefully and record in activity log
              await recordShipmentActivityEvent({
                supabase: admin,
                shipmentId,
                action: "duty_estimate_whatsapp_skipped",
                note: "تم حفظ التقدير الجمركي وتخطي إرسال رسالة واتساب لأن نافذة 24 ساعة مغلقة وقالب duty_estimate غير معتمد بعد.",
                performedBy: operatorId,
              });
            }
          } else {
            await recordShipmentActivityEvent({
              supabase: admin,
              shipmentId,
              action: "duty_estimate_whatsapp_skipped",
              note: "تم حفظ التقدير الجمركي وتخطي إرسال رسالة واتساب لعدم توفر معرف تواصل للعميل.",
              performedBy: operatorId,
            });
          }
        }
      }
    }
  }

  return {
    success: true,
    shipmentId,
    message: "تم تحويل الطلب إلى شحنة وإرسالها للتسعير بنجاح.",
    ...(estimateWarning
      ? { warning: estimateWarning }
      : draft.account_status === "failed"
        ? {
            warning:
              "تنبيه: حالة حساب العميل ما زالت «فشل»، وقد لا يتمكن العميل من تسجيل الدخول بعد حتى يتم إعادة إرسال رابط تعيين كلمة المرور.",
          }
        : {}),
  };
}

/**
 * Mint a fresh password-setup recovery link for the draft's linked customer
 * and send it to them directly over WhatsApp. Never logs the link or token.
 */
export async function resendPasswordSetupLinkAction(
  draftId: string,
): Promise<IntakeActionResult> {
  try {
    await requireRole(["admin"]);
    const admin = createAdminClient();

    const { data: draftData } = await admin
      .from("whatsapp_intake_drafts")
      .select("id, customer_id, contact_id, conversation_id, account_status")
      .eq("id", draftId)
      .maybeSingle();

    if (!draftData) {
      return { success: false, error: "الطلب غير موجود." };
    }

    const draft = draftData as {
      id: string;
      customer_id: string | null;
      contact_id: string | null;
      conversation_id: string | null;
      account_status: string;
    };

    if (!draft.customer_id) {
      return {
        success: false,
        error: "لا يوجد حساب عميل مرتبط بهذا الطلب لإرسال رابط تعيين كلمة المرور.",
      };
    }

    const { data: customer } = await admin
      .from("profiles")
      .select("id, email, role")
      .eq("id", draft.customer_id)
      .maybeSingle();

    const typedCustomer = customer as {
      id: string;
      email: string | null;
      role: string;
    } | null;

    if (!typedCustomer?.email || typedCustomer.role !== "customer") {
      return {
        success: false,
        error: "تعذر العثور على بريد إلكتروني صالح لحساب العميل المرتبط.",
      };
    }

    if (!draft.contact_id) {
      return {
        success: false,
        error: "لا يوجد جهة اتصال واتساب مرتبطة بهذا الطلب.",
      };
    }

    const { data: contact } = await admin
      .from("whatsapp_contacts")
      .select("id, wa_id, wa_user_id")
      .eq("id", draft.contact_id)
      .maybeSingle();

    const typedContact = contact as {
      id: string;
      wa_id: string | null;
      wa_user_id: string | null;
    } | null;

    if (!typedContact || (!typedContact.wa_id && !typedContact.wa_user_id)) {
      return {
        success: false,
        error: "لا يتوفر معرف واتساب صالح لإرسال الرابط إلى العميل.",
      };
    }

    const redirectTo = buildPasswordResetRedirectUrl();
    const { actionLink, error: linkError } = await mintPasswordSetupLink(
      admin,
      typedCustomer.email,
      redirectTo,
    );

    if (linkError || !actionLink) {
      console.error("[whatsapp/convert] resend generateLink failed", {
        draftId,
        code: linkError?.code,
        error: linkError?.message || "missing_action_link",
      });
      return {
        success: false,
        error: "تعذر إنشاء رابط تعيين كلمة المرور. يرجى المحاولة مجدداً.",
      };
    }

    const usedWaId = typedContact.wa_id || null;
    const usedUserId = usedWaId ? null : typedContact.wa_user_id || null;
    const whatsappBody = `حسابك جاهز على منصة OUT. لتعيين كلمة المرور ومتابعة شحنتك:\n${actionLink}`;

    let waMessageId: string | null = null;
    try {
      const sent = await sendText(
        usedWaId ? { toWaId: usedWaId } : { toUserId: usedUserId },
        whatsappBody,
      );
      waMessageId = sent.waMessageId;
    } catch (sendErr: unknown) {
      console.error("[whatsapp/convert] resend sendText failed", {
        draftId,
        error: sendErr instanceof Error ? sendErr.message : "send_failed",
      });
      return {
        success: false,
        error:
          "تعذر إرسال الرابط عبر واتساب (قد تكون نافذة المحادثة مغلقة أو حدث خطأ في الإرسال).",
      };
    }

    if (draft.conversation_id) {
      const { error: msgErr } = await admin.from("whatsapp_messages").insert({
        conversation_id: draft.conversation_id,
        direction: "outbound",
        wa_message_id: waMessageId,
        wa_id: usedWaId,
        from_wa_user_id: usedUserId,
        type: "text",
        body: "تم إعادة إرسال رابط تعيين كلمة المرور للعميل عبر واتساب.",
        status: "sent",
        error: null,
      });
      if (msgErr) {
        console.error("[whatsapp/convert] failed to record resent link message", {
          draftId,
          error: msgErr.message,
        });
      }
    }

    if (draft.account_status === "failed") {
      await admin
        .from("whatsapp_intake_drafts")
        .update({ account_status: "created", account_error: null })
        .eq("id", draft.id);
      await admin
        .from("whatsapp_contacts")
        .update({ account_status: "created", account_error: null })
        .eq("id", typedContact.id);
    }

    revalidatePath("/intake");
    revalidatePath(`/intake/${draftId}`);
    return {
      success: true,
      message: "تم إرسال رابط تعيين كلمة المرور للعميل عبر واتساب بنجاح.",
    };
  } catch (error: unknown) {
    console.error("[whatsapp/convert] resendPasswordSetupLinkAction error", {
      draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء إعادة إرسال رابط تعيين كلمة المرور.",
    };
  }
}

/**
 * Convert a reviewed WhatsApp intake draft into a draft shipment and attach its files.
 */
export async function convertIntakeToDraftShipmentAction(
  draftId: string,
  dutyEstimate?: ConvertDutyEstimateInput | null,
): Promise<IntakeActionResult> {
  try {
    const operator = await requireRole(["admin"]);
    const result = await convertIntakeDraftCore(draftId, operator.id, undefined, {
      dutyEstimate,
    });

    if (result.success) {
      revalidatePath("/intake");
      revalidatePath(`/intake/${draftId}`);
      revalidatePath("/shipments");
      revalidatePath("/documents");
      if (result.shipmentId) {
        revalidatePath(`/shipments/${result.shipmentId}`);
      }
    }

    return result;
  } catch (error: unknown) {
    console.error("[whatsapp/convert] convertIntakeToDraftShipmentAction error", {
      draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    return {
      success: false,
      error: "حدث خطأ غير متوقع أثناء تحويل الطلب إلى مسودة شحنة.",
    };
  }
}
