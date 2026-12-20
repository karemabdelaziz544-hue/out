import {
  AUTHORITATIVE_STAGES_CONFIG,
  CUSTOMER_STATIONS_CONFIG,
  CUSTOMS_STAGE_DEFINITIONS,
  type AuthoritativeStageKey,
  type CustomsStageKey,
} from "@/types/journey";

/**
 * Public Landing Page Configuration & Copy
 *
 * Single source of truth for all marketing copy, navigation links,
 * port chips, and contact placeholders on `/`.
 */

export const landingPorts = [
  "الإسكندرية",
  "الدخيلة",
  "دمياط",
  "بورسعيد",
  "السخنة",
] as const;

/**
 * Placeholder contact details — MUST be replaced with the real company
 * phone number and verified contact channels before flipping `robots.index`
 * to `true` in `src/app/page.tsx`.
 */
export const landingContact = {
  phone: "01000000000",
  phoneIntl: "+201000000000",
  whatsapp: "201000000000",
} as const;

export const landingMetadata = {
  title: "OUT | تخليص جمركي ولوجستيات في الموانئ المصرية",
  description:
    "تخليص جمركي متكامل عبر عشر مراحل واضحة: التسعير، رقم ACID، مستندات الشحنة ونموذج 46، الكشف الميداني، التقييم الجمركي، والإفراج النهائي.",
} as const;

export const landingHeaderCopy = {
  brandName: "OUT",
  tagline: "لوجستيات وتخليص جمركي",
  navLinks: [
    { label: "خدماتنا", href: "#services" },
    { label: "كيف نعمل", href: "#how-it-works" },
    { label: "الموانئ", href: "#ports" },
    { label: "الأسئلة الشائعة", href: "#faq" },
    { label: "تتبع شحنة", href: "/track" },
  ],
  primaryCta: {
    label: "اطلب تسعيرة",
    href: "/register",
  },
  loginLink: {
    label: "دخول العملاء",
    href: "/login",
  },
  navAriaLabel: "التنقل الرئيسي",
  mobileNavAriaLabel: "قائمة التنقل",
  openMenuLabel: "فتح القائمة",
  closeMenuLabel: "إغلاق القائمة",
  homeAriaLabel: "الصفحة الرئيسية لمنصة OUT",
} as const;

export const landingHeroCopy = {
  eyebrow: "تخليص جمركي في الموانئ المصرية",
  title: "شحنتك من الميناء لباب المصنع، على عشر مراحل واضحة",
  lead: "تسعير معتمد، رقم ACID، مستندات الشحنة ونموذج 46، كشف ميداني، تقييم جمركي، وتسوية مالية. كل مرحلة لها مسؤول وحالة تعرفها في أي وقت.",
  primaryCta: {
    label: "اطلب تسعيرة لشحنتك",
    href: "/register",
  },
  secondaryCta: {
    label: "تتبع شحنتك",
    href: "/track",
  },
} as const;

export const landingPortsCopy = {
  label: "نعمل في موانئ",
  sectionAriaLabel: "الموانئ المصرية التي نعمل بها",
} as const;

export type LandingServiceIcon =
  | "Package"
  | "FileCheck"
  | "Files"
  | "Calculator"
  | "Ship"
  | "MessageCircle";

export interface LandingServiceItem {
  icon: LandingServiceIcon;
  title: string;
  body: string;
}

export const landingServicesCopy: {
  eyebrow: string;
  title: string;
  lead: string;
  items: ReadonlyArray<LandingServiceItem>;
} = {
  eyebrow: "خدماتنا",
  title: "كل ما تحتاجه الشحنة في مكان واحد",
  lead: "من أول طلب التسعير لحد الإفراج النهائي، الخدمات كلها متصلة بنفس الملف ونفس الفريق.",
  items: [
    {
      icon: "Package",
      title: "التخليص الجمركي الكامل",
      body: "من وصول الحاوية لحد الإفراج النهائي، بفريق واحد مسؤول عن الملف كله.",
    },
    {
      icon: "FileCheck",
      title: "رقم ACID وإجراءات نافذة",
      body: "استخراج رقم القيد الجمركي المبدئي ومتابعة إجراءات نافذة خطوة بخطوة.",
    },
    {
      icon: "Files",
      title: "مستندات الشحنة ونموذج 46",
      body: "الفاتورة التجارية وقائمة التعبئة وبوليصة الشحن وشهادة المنشأ، مع استخراج رقم 46 الجمركي.",
    },
    {
      icon: "Calculator",
      title: "حاسبة الجمارك",
      body: "قدّر الرسوم والضرائب المتوقعة حسب بند التعريفة وبلد المنشأ قبل ما تشحن.",
    },
    {
      icon: "Ship",
      title: "تتبع الحاويات",
      body: "موقع السفينة والميناء وموعد الوصول المتوقع، مرتبط بحالة التخليص الجمركي.",
    },
    {
      icon: "MessageCircle",
      title: "طلبات واتساب",
      body: "ابعت طلب شحنتك على واتساب، وفريقنا يفتح الملف ويرد عليك في نفس المحادثة.",
    },
  ],
};

const STAGE_KEY_TO_DB_KEY: Record<AuthoritativeStageKey, CustomsStageKey> = {
  "01_intake": "stage_1_intake",
  "02_pricing": "stage_2_pricing",
  "03_invoice_nafeza": "stage_3_nafeza_acid",
  "04_documents": "stage_4_form_46",
  "05_scouting": "stage_5_scouting",
  "06_inspection": "stage_6_inspection",
  "07_data_entry": "stage_7_data_entry",
  "08_valuation": "stage_8_valuation",
  "09_settlement": "stage_9_fees_payments",
  "10_clearance_release": "stage_10_clearance_release",
};

export interface LandingStageItem {
  number: string;
  key: AuthoritativeStageKey;
  title: string;
  shortDescription: string | null;
}

export const landingStagesCopy: {
  eyebrow: string;
  title: string;
  lead: string;
  stages: ReadonlyArray<LandingStageItem>;
} = {
  eyebrow: "كيف نعمل",
  title: "عشر مراحل، كل واحدة لها مسؤول وحالة",
  lead: "نفس المراحل اللي بتشوفها على المنصة، مكتوبة هنا بالترتيب.",
  stages: AUTHORITATIVE_STAGES_CONFIG.map((stage) => {
    const dbKey = STAGE_KEY_TO_DB_KEY[stage.key];
    return {
      number: stage.number,
      key: stage.key,
      title: stage.title.replace(/^\d{2}\s*—\s*/, ""),
      shortDescription: CUSTOMS_STAGE_DEFINITIONS[dbKey]?.shortDescription || null,
    };
  }),
};

export interface LandingPortalStationItem {
  number: string;
  key: string;
  label: string;
}

export const landingPortalCopy: {
  eyebrow: string;
  title: string;
  lead: string;
  points: ReadonlyArray<string>;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  mockHeader: string;
  mockAriaLabel: string;
  stations: ReadonlyArray<LandingPortalStationItem>;
} = {
  eyebrow: "بوابة العميل",
  title: "بوابة العميل: سبع محطات بدل عشر مراحل",
  lead: "بتدخل بحسابك، تعتمد السعر، ترفع المستندات، وتتابع شحنتك في سبع محطات مجمعة.",
  points: [
    "اعتماد عرض السعر إلكترونياً",
    "رفع المستندات ومتابعة حالتها",
    "الفواتير والتسوية المالية في نفس المكان",
  ],
  primaryCta: {
    label: "ادخل على بوابة العميل",
    href: "/login",
  },
  secondaryCta: {
    label: "أنشئ حساب جديد",
    href: "/register",
  },
  mockHeader: "محطات الشحنة",
  mockAriaLabel: "نموذج توضيحي لمحطات الشحنة في بوابة العميل",
  stations: CUSTOMER_STATIONS_CONFIG.map((station) => ({
    number: station.number,
    key: station.key,
    label: station.title,
  })),
};

export const landingCalculatorCopy = {
  eyebrow: "حاسبة الجمارك",
  title: "اعرف التكلفة قبل ما تشحن",
  lead: "الحاسبة بتحسب الرسوم والضرائب التقديرية حسب بند التعريفة وبلد المنشأ وقيمة البضاعة.",
  primaryCta: {
    label: "جرّب الحاسبة في حسابك",
    href: "/register",
  },
  secondaryCta: {
    label: "دخول العملاء",
    href: "/login",
  },
  previewFields: [
    { id: "landing-calc-hs", label: "بند التعريفة الجمركية" },
    { id: "landing-calc-value", label: "قيمة البضاعة" },
    { id: "landing-calc-origin", label: "بلد المنشأ" },
  ],
  previewPlaceholder: "—",
  previewNote: "الحاسبة الكاملة متاحة داخل بوابة العميل.",
} as const;
