/**
 * Approved Meta WhatsApp Template Registry
 *
 * Central typed list of Meta-approved templates that operators may send
 * explicitly from the shipment WhatsApp panel (including outside the 24h window).
 */

export type WhatsAppTemplateKey = "shipment_update";

export interface WhatsAppTemplateShipmentContext {
  reference_number: string | null | undefined;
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

export const WHATSAPP_TEMPLATES: readonly WhatsAppTemplateDefinition[] = [
  {
    key: "shipment_update",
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
] as const;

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
