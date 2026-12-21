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
    { label: "خدماتنا", href: "/services" },
    { label: "كيف نعمل", href: "/how-it-works" },
    { label: "الأسئلة الشائعة", href: "/faq" },
    { label: "من نحن", href: "/about" },
    { label: "تواصل معنا", href: "/contact" },
    { label: "تتبع شحنة", href: "/track" },
  ],
  primaryCta: {
    label: "اطلب تسعيرة",
    href: "/quote",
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
  skipToContentLabel: "انتقل إلى المحتوى الرئيسي",
  themeToggleLabel: "تبديل الوضع الليلي",
  themeToggleToLightLabel: "تبديل الوضع الفاتح",
} as const;

export const landingHeroCopy = {
  eyebrow: "تخليص جمركي في الموانئ المصرية",
  title: "شحنتك من الميناء لباب المصنع، على عشر مراحل واضحة",
  lead: "تسعير معتمد، رقم ACID، مستندات الشحنة ونموذج 46، كشف ميداني، تقييم جمركي، وتسوية مالية. كل مرحلة لها مسؤول وحالة تعرفها في أي وقت.",
  primaryCta: {
    label: "اطلب تسعيرة لشحنتك",
    href: "/quote",
  },
  secondaryCta: {
    label: "تتبع شحنتك",
    href: "/track",
  },
} as const;

export const landingHeroCardsCopy = {
  srDescription:
    "معاينة توضيحية لواجهة المنصة: ملخص الشحنة، محطات الشحنة، وحاسبة الجمارك.",
  summaryCard: {
    title: "ملخص شحنة",
    reference: "OUT-2026-000083",
    port: "ميناء الإسكندرية",
    progressPercent: 50,
    stageLabel: "المرحلة 05 — الكشف الميداني",
  },
  stationsCard: {
    title: "محطات الشحنة",
    rows: CUSTOMER_STATIONS_CONFIG.slice(0, 5).map((station) => ({
      key: station.key,
      label: station.title,
    })),
  },
  calculatorCard: {
    title: "حاسبة الجمارك",
    rows: [
      "بند التعريفة 8471",
      "القيمة 250,000 ج.م",
      "بلد المنشأ الصين",
    ],
    footerStrip: "تقدير فوري للرسوم",
  },
} as const;

export const landingPortsCopy = {
  label: "نعمل في موانئ",
  sectionAriaLabel: "شريط صور عمليات الشحن البحري",
} as const;

export interface LandingPortImageItem {
  src: string;
  label: string;
}

export const landingPortImages: ReadonlyArray<LandingPortImageItem> = [
  { src: "/marketing/ports/01.jpg", label: "محطة حاويات" },
  { src: "/marketing/ports/02.jpg", label: "أوناش الميناء" },
  { src: "/marketing/ports/03.jpg", label: "الشحن البحري" },
  { src: "/marketing/ports/04.jpg", label: "ساحة الحاويات" },
  { src: "/marketing/ports/05.jpg", label: "الرصيف" },
  { src: "/marketing/ports/06.jpg", label: "غروب في الميناء" },
];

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
  href: string;
}

export const landingServicesCopy: {
  eyebrow: string;
  title: string;
  titleTail?: string;
  lead: string;
  ctaLabel: string;
  items: ReadonlyArray<LandingServiceItem>;
} = {
  eyebrow: "خدماتنا",
  title: "كل ما تحتاجه الشحنة",
  titleTail: "في مكان واحد",
  lead: "من أول طلب التسعير لحد الإفراج النهائي، الخدمات كلها متصلة بنفس الملف ونفس الفريق.",
  ctaLabel: "اعرف أكتر",
  items: [
    {
      icon: "Package",
      title: "التخليص الجمركي الكامل",
      body: "من وصول الحاوية لحد الإفراج النهائي، بفريق واحد مسؤول عن الملف كله.",
      href: "#how-it-works",
    },
    {
      icon: "FileCheck",
      title: "رقم ACID وإجراءات نافذة",
      body: "استخراج رقم القيد الجمركي المبدئي ومتابعة إجراءات نافذة خطوة بخطوة.",
      href: "#how-it-works",
    },
    {
      icon: "Files",
      title: "مستندات الشحنة ونموذج 46",
      body: "الفاتورة التجارية وقائمة التعبئة وبوليصة الشحن وشهادة المنشأ، مع استخراج رقم 46 الجمركي.",
      href: "#how-it-works",
    },
    {
      icon: "Calculator",
      title: "حاسبة الجمارك",
      body: "قدّر الرسوم والضرائب المتوقعة حسب بند التعريفة وبلد المنشأ قبل ما تشحن.",
      href: "#calculator",
    },
    {
      icon: "Ship",
      title: "تتبع الحاويات",
      body: "موقع السفينة والميناء وموعد الوصول المتوقع، مرتبط بحالة التخليص الجمركي.",
      href: "/track",
    },
    {
      icon: "MessageCircle",
      title: "طلبات واتساب",
      body: "ابعت طلب شحنتك على واتساب، وفريقنا يفتح الملف ويرد عليك في نفس المحادثة.",
      href: "#whatsapp",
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
  titleTail?: string;
  lead: string;
  stages: ReadonlyArray<LandingStageItem>;
} = {
  eyebrow: "كيف نعمل",
  title: "عشر مراحل، كل واحدة لها",
  titleTail: "مسؤول وحالة",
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
  titleTail?: string;
  lead: string;
  points: ReadonlyArray<string>;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  mockHeader: string;
  mockAriaLabel: string;
  stations: ReadonlyArray<LandingPortalStationItem>;
} = {
  eyebrow: "بوابة العميل",
  title: "بوابة العميل",
  titleTail: "سبع محطات بدل عشر مراحل",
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

export const landingCalculatorCopy: {
  eyebrow: string;
  title: string;
  titleTail?: string;
  lead: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
  previewFields: ReadonlyArray<{ id: string; label: string }>;
  previewPlaceholder: string;
  previewNote: string;
} = {
  eyebrow: "حاسبة الجمارك",
  title: "اعرف التكلفة",
  titleTail: "قبل ما تشحن",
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
};

export type LandingWhatsappStepIcon =
  | "MessageSquare"
  | "FileCheck"
  | "PackageCheck";

export interface LandingWhatsappStepItem {
  number: string;
  icon: LandingWhatsappStepIcon;
  title: string;
  body: string;
}

export const landingWhatsappCopy: {
  eyebrow: string;
  title: string;
  titleTail?: string;
  lead: string;
  ctaLabel: string;
  steps: ReadonlyArray<LandingWhatsappStepItem>;
} = {
  eyebrow: "واتساب",
  title: "شحنك على واتساب",
  titleTail: "من أول رسالة",
  lead: "لو مستعجل أو عايز تبدأ بسرعة، ابعت لنا تفاصيل شحنتك ومستنداتك على واتساب، وفريقنا يفتح الملف ويرد عليك في نفس المحادثة.",
  ctaLabel: "ابدأ محادثة على واتساب",
  steps: [
    {
      number: "01",
      icon: "MessageSquare",
      title: "ابعت تفاصيل شحنتك",
      body: "اكتب نوع البضاعة والميناء وحالة الشحنة برسالة بسيطة، من غير نماذج معقدة.",
    },
    {
      number: "02",
      icon: "FileCheck",
      title: "ارفع المستندات في المحادثة",
      body: "صورة الفاتورة أو قائمة التعبئة أو بوليصة الشحن تتسجل مباشرة على ملفك.",
    },
    {
      number: "03",
      icon: "PackageCheck",
      title: "تابع من نفس المحادثة أو البوابة",
      body: "بنفتح لك حسابك وتصلك تحديثات المراحل أول بأول على واتساب وعلى بوابة العميل.",
    },
  ],
};

export interface LandingFaqItem {
  id: string;
  question: string;
  answer: string;
}

const formattedPortsList = landingPorts.join("، ");

export const landingFaqCopy: {
  eyebrow: string;
  title: string;
  titleTail?: string;
  items: ReadonlyArray<LandingFaqItem>;
} = {
  eyebrow: "الأسئلة الشائعة",
  title: "أسئلة بتتكرر",
  titleTail: "قبل الشحن",
  items: [
    {
      id: "faq-acid",
      question: "ما هو رقم ACID وهل بتستخرجوه؟",
      answer:
        "رقم ACID هو رقم القيد الجمركي المبدئي المطلوب عبر منظومة نافذة قبل شحن البضاعة لمصر. نراجع مستنداتك ونتابع إجراءات استخراجه وتوثيقه على ملف الشحنة حتى يصبح جاهزاً للمرحلة التالية.",
    },
    {
      id: "faq-documents",
      question: "ما هي المستندات المطلوبة لبدء التخليص؟",
      answer:
        "المستندات الأساسية هي الفاتورة التجارية، قائمة التعبئة، بوليصة الشحن، وشهادة المنشأ. ترفعها مرة واحدة من بوابة العميل أو عبر واتساب، ونراجع كل مستند ونبلغك فوراً لو في ملاحظة أو تعديل.",
    },
    {
      id: "faq-pricing",
      question: "إزاي بيتم التسعير قبل بدء العمل؟",
      answer:
        "بعد استلام بيانات الشحنة، نجهز لك عرض سعر واضح للمراجعة والاعتماد الإلكتروني من بوابة العميل. لا تنتقل الشحنة للتنفيذ قبل موافقتك على السعر المتفق عليه.",
    },
    {
      id: "faq-tracking",
      question: "هل أقدر أتابع شحنتي بدون ما أتصل؟",
      answer:
        "نعم. بوابة العميل تعرض لك سبع محطات واضحة توضح المرحلة الحالية وحالة كل مستند، وكمان تقدر تتابع موقع السفينة والميناء من صفحة تتبع الشحنة في أي وقت.",
    },
    {
      id: "faq-whatsapp",
      question: "هل لازم أفتح حساب من الموقع ولا أقدر أبدأ على واتساب؟",
      answer:
        "تقدر تبدأ مباشرة على واتساب برسالة فيها تفاصيل الشحنة والمستندات. فريقنا يراجع الطلب ويفتحه على المنصة ويرسل لك رابط تعيين كلمة المرور لمتابعة باقي المراحل.",
    },
    {
      id: "faq-ports",
      question: "ما هي الموانئ المصرية التي تخدمونها؟",
      answer: `نعمل في موانئ: ${formattedPortsList}.`,
    },
  ],
};

export const landingFinalCtaCopy: {
  eyebrow: string;
  title: string;
  titleTail?: string;
  lead: string;
  primaryCta: { label: string; href: string };
  secondaryCta: { label: string; href: string };
} = {
  eyebrow: "جاهز تبدأ؟",
  title: "ابدأ شحنتك القادمة بخطوات واضحة",
  lead: "اطلب تسعيرة الآن أو تابع شحنتك الحالية مباشرة من منصة OUT.",
  primaryCta: {
    label: "اطلب تسعيرة",
    href: "/quote",
  },
  secondaryCta: {
    label: "تتبع شحنتك",
    href: "/track",
  },
};

export interface LandingFooterLink {
  label: string;
  href: string;
}

export interface LandingFooterColumn {
  title: string;
  links: ReadonlyArray<LandingFooterLink>;
}

export const landingFooterCopy: {
  brandName: string;
  tagline: string;
  description: string;
  columns: ReadonlyArray<LandingFooterColumn>;
  legalLinks: ReadonlyArray<LandingFooterLink>;
  copyright: string;
} = {
  brandName: "OUT",
  tagline: "لوجستيات وتخليص جمركي",
  description:
    "منصة تخليص جمركي متكاملة في الموانئ المصرية عبر عشر مراحل واضحة وبوابة عميل لمتابعة الشحنة لحظة بلحظة.",
  columns: [
    {
      title: "المنصة",
      links: [
        { label: "كيف نعمل", href: "/how-it-works" },
        { label: "من نحن", href: "/about" },
        { label: "الأسئلة الشائعة", href: "/faq" },
        { label: "تواصل معنا", href: "/contact" },
      ],
    },
    {
      title: "الخدمات",
      links: [
        { label: "خدماتنا", href: "/services" },
        { label: "تتبع شحنة", href: "/track" },
        { label: "حاسبة الجمارك", href: "/#calculator" },
        { label: "طلبات واتساب", href: "/#whatsapp" },
      ],
    },
    {
      title: "الحساب",
      links: [
        { label: "دخول العملاء", href: "/login" },
        { label: "اطلب تسعيرة", href: "/quote" },
      ],
    },
  ],
  legalLinks: [
    { label: "سياسة الخصوصية", href: "/privacy" },
    { label: "الشروط والأحكام", href: "/terms" },
  ],
  copyright: "© 2026 OUT. جميع الحقوق محفوظة.",
};
