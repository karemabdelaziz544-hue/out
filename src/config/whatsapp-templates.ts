/**
 * Approved Meta WhatsApp Template Registry
 *
 * Central typed list of Meta-approved templates that OUT sends both from
 * the shipment WhatsApp panel (`shipment_update`) and from automated
 * company document expiry reminders (`document_expiry`).
 */

export type WhatsAppTemplateKey =
  | "shipment_update"
  | "document_expiry"
  | "duty_estimate";

export interface WhatsAppTemplateShipmentContext {
  reference_number: string | null | undefined;
}

export interface WhatsAppDocumentExpiryContext {
  company_name: string | null | undefined;
  document_name: string | null | undefined;
  expiry_date: string | null | undefined;
  days_left: number | string;
}

export interface WhatsAppDutyEstimateContext {
  shipment_reference: string | null | undefined;
  duty_total: string | number;
  total_cash: string | number;
}

export interface WhatsAppTemplateNamedTextParameter {
  type: "text";
  parameter_name: string;
  text: string;
  [key: string]: unknown;
}

export interface WhatsAppTemplateBodyComponent {
  type: "body";
  parameters: WhatsAppTemplateNamedTextParameter[];
  [key: string]: unknown;
}

export interface WhatsAppTemplateDefinition {
  key: WhatsAppTemplateKey;
  scope: "shipment" | "document_expiry" | "duty_estimate";
  metaName: string;
  languageCode: string;
  category: "UTILITY" | "AUTHENTICATION" | "MARKETING";
  labelAr: string;
  descriptionAr: string;
  bodyTemplate: string;
  quickReplyButtons: readonly string[];
  variables: readonly string[];
  buildComponents: (
    shipment: WhatsAppTemplateShipmentContext,
  ) => WhatsAppTemplateBodyComponent[];
}

export function buildDocumentExpiryTemplateComponents(
  ctx: WhatsAppDocumentExpiryContext,
): WhatsAppTemplateBodyComponent[] {
  const companyName = (ctx.company_name || "").trim() || "العميل";
  const documentName = (ctx.document_name || "").trim();
  const expiryDate = (ctx.expiry_date || "").trim().slice(0, 10);
  const daysLeft = String(ctx.days_left ?? "").trim();

  if (!documentName || !expiryDate || !daysLeft) {
    throw new Error(
      "لا يمكن تجهيز قالب تنبيه انتهاء المستند بدون اسم المستند وتاريخ الانتهاء والأيام المتبقية.",
    );
  }

  return [
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "company_name",
          text: companyName,
        },
        {
          type: "text",
          parameter_name: "document_name",
          text: documentName,
        },
        {
          type: "text",
          parameter_name: "expiry_date",
          text: expiryDate,
        },
        {
          type: "text",
          parameter_name: "days_left",
          text: daysLeft,
        },
      ],
    },
  ];
}

export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplateDefinition[] = [
  {
    key: "shipment_update",
    scope: "shipment",
    metaName: "shipment_update",
    languageCode: "ar_EG",
    category: "UTILITY",
    labelAr: "تحديث بخصوص الشحنة",
    descriptionAr:
      "إشعار العميل بوجود تحديث على شحنته وإتاحة الرد لفتح نافذة المحادثة.",
    bodyTemplate:
      "لديك تحديث بخصوص شحنتك رقم {{shipment_number}}. اضغط على الزر للتواصل مع فريق OUT.",
    quickReplyButtons: ["رد على الشحنة"],
    variables: ["shipment_number"],
    buildComponents: (shipment) => {
      const ref = (shipment.reference_number || "").trim();
      if (!ref) {
        throw new Error(
          "لا يمكن تجهيز قالب تحديث الشحنة بدون رقم مرجعي صالح للشحنة.",
        );
      }
      return [
        {
          type: "body",
          parameters: [
            {
              type: "text",
              parameter_name: "shipment_number",
              text: ref,
            },
          ],
        },
      ];
    },
  },
  {
    key: "document_expiry",
    scope: "document_expiry",
    metaName: "document_expiry",
    languageCode: "ar_EG",
    category: "UTILITY",
    labelAr: "تنبيه انتهاء صلاحية مستند شركة",
    descriptionAr:
      "إشعار العميل بقرب انتهاء أو انتهاء صلاحية أحد مستندات الشركة عبر قالب واتساب المعتمد.",
    bodyTemplate:
      "{{document_name}} الخاص بشركة {{company_name}} ينتهي بتاريخ {{expiry_date}}، باقي {{days_left}} يوم. يرجى تجديده.",
    quickReplyButtons: [],
    variables: ["company_name", "document_name", "expiry_date", "days_left"],
    buildComponents: () => {
      throw new Error(
        "استخدم buildDocumentExpiryTemplateComponents لتجهيز معاملات قالب document_expiry.",
      );
    },
  },
  {
    key: "duty_estimate",
    scope: "duty_estimate",
    metaName: "duty_estimate",
    languageCode: "ar_EG",
    category: "UTILITY",
    labelAr: "تقدير الرسوم الجمركية للشحنة",
    descriptionAr:
      "إشعار العميل بتقدير الرسوم الجمركية وإجمالي الكاش التقديري عند الإفراج بعد تحويل الطلب.",
    bodyTemplate:
      "تم تسجيل التقدير الجمركي المبدئي لشحنتك رقم {{shipment_reference}}: رسم الوارد التقديري {{duty_total}} ج.م، وإجمالي الكاش التقديري عند الإفراج {{total_cash}} ج.م (تقديري).",
    quickReplyButtons: [],
    variables: ["shipment_reference", "duty_total", "total_cash"],
    buildComponents: () => {
      throw new Error(
        "استخدم buildDutyEstimateTemplateComponents لتجهيز معاملات قالب duty_estimate.",
      );
    },
  },
] as const;

export function isWhatsAppTemplateApproved(key: WhatsAppTemplateKey): boolean {
  if (key === "duty_estimate") {
    return process.env.WHATSAPP_DUTY_ESTIMATE_TEMPLATE_APPROVED === "true";
  }
  return true;
}

export function buildDutyEstimateTemplateComponents(
  ctx: WhatsAppDutyEstimateContext,
): WhatsAppTemplateBodyComponent[] {
  const shipmentRef = (ctx.shipment_reference || "").trim();
  const dutyTotal = String(ctx.duty_total ?? "").trim();
  const totalCash = String(ctx.total_cash ?? "").trim();

  if (!shipmentRef || !dutyTotal || !totalCash) {
    throw new Error(
      "لا يمكن تجهيز قالب التقدير الجمركي بدون رقم الشحنة وقيمة الرسم وإجمالي الكاش.",
    );
  }

  return [
    {
      type: "body",
      parameters: [
        {
          type: "text",
          parameter_name: "shipment_reference",
          text: shipmentRef,
        },
        {
          type: "text",
          parameter_name: "duty_total",
          text: dutyTotal,
        },
        {
          type: "text",
          parameter_name: "total_cash",
          text: totalCash,
        },
      ],
    },
  ];
}

export function renderDutyEstimateTemplateBody(
  ctx: WhatsAppDutyEstimateContext,
): string {
  const tpl = getWhatsAppTemplateByKey("duty_estimate");
  const templateBody =
    tpl?.bodyTemplate ||
    "تم تسجيل التقدير الجمركي المبدئي لشحنتك رقم {{shipment_reference}}: رسم الوارد التقديري {{duty_total}} ج.م، وإجمالي الكاش التقديري عند الإفراج {{total_cash}} ج.م (تقديري).";
  const components = buildDutyEstimateTemplateComponents(ctx);
  const paramMap = new Map<string, string>();
  for (const comp of components) {
    if (comp.type === "body") {
      for (const param of comp.parameters) {
        paramMap.set(param.parameter_name, param.text);
      }
    }
  }

  return templateBody.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, name: string) => {
    return paramMap.get(name) ?? full;
  });
}

export const SHIPMENT_WHATSAPP_TEMPLATES: readonly WhatsAppTemplateDefinition[] =
  WHATSAPP_TEMPLATES.filter((tpl) => tpl.scope === "shipment");

export function getWhatsAppTemplateByKey(
  key: string,
): WhatsAppTemplateDefinition | null {
  return WHATSAPP_TEMPLATES.find((tpl) => tpl.key === key) ?? null;
}

/**
 * Renders the exact body text the customer will receive on WhatsApp
 * using the same named parameters built by `template.buildComponents(shipment)`.
 */
export function renderWhatsAppTemplateBody(
  template: WhatsAppTemplateDefinition,
  shipment: WhatsAppTemplateShipmentContext,
): string {
  const components = template.buildComponents(shipment);
  const paramMap = new Map<string, string>();
  for (const comp of components) {
    if (comp.type === "body") {
      for (const param of comp.parameters) {
        paramMap.set(param.parameter_name, param.text);
      }
    }
  }

  return template.bodyTemplate.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, name: string) => {
    return paramMap.get(name) ?? full;
  });
}

/**
 * Renders the exact body text for the `document_expiry` template.
 */
export function renderDocumentExpiryTemplateBody(
  ctx: WhatsAppDocumentExpiryContext,
): string {
  const tpl = getWhatsAppTemplateByKey("document_expiry");
  const templateBody =
    tpl?.bodyTemplate ||
    "{{document_name}} الخاص بشركة {{company_name}} ينتهي بتاريخ {{expiry_date}}، باقي {{days_left}} يوم. يرجى تجديده.";
  const components = buildDocumentExpiryTemplateComponents(ctx);
  const paramMap = new Map<string, string>();
  for (const comp of components) {
    if (comp.type === "body") {
      for (const param of comp.parameters) {
        paramMap.set(param.parameter_name, param.text);
      }
    }
  }

  return templateBody.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (full, name: string) => {
    return paramMap.get(name) ?? full;
  });
}
