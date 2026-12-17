/**
 * Approved Meta WhatsApp Template Registry
 *
 * Central typed list of Meta-approved templates that OUT sends both from
 * the shipment WhatsApp panel (`shipment_update`) and from automated
 * company document expiry reminders (`document_expiry`).
 */

export type WhatsAppTemplateKey = "shipment_update" | "document_expiry";

export interface WhatsAppTemplateShipmentContext {
  reference_number: string | null | undefined;
}

export interface WhatsAppDocumentExpiryContext {
  company_name: string | null | undefined;
  document_name: string | null | undefined;
  expiry_date: string | null | undefined;
  days_left: number | string;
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
  scope: "shipment" | "document_expiry";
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
] as const;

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
