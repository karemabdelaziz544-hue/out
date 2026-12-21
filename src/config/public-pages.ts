import { CUSTOMER_STATIONS_CONFIG, type CustomerStationKey } from "@/types/journey";

/**
 * Public Marketing Sub-Pages Configuration & Copy
 *
 * Centralizes Arabic copy and structured content for `/about`, `/contact`,
 * `/services`, `/how-it-works`, and the shared closing CTA band. Contact values
 * are intentionally marked placeholders — replace with real company details
 * before enabling indexing.
 */

export const publicClosingCtaCopy = {
  badge: "جاهز تبدأ؟",
  title: "عندك شحنة قريبة أو سؤال عن التخليص؟",
  lead: "اطلب تسعيرة مباشرة أو ابعتلنا تفاصيل شحنتك وفريق OUT هيتابع معاك.",
  primaryCta: {
    label: "اطلب تسعيرة",
    href: "/quote",
  },
  secondaryCta: {
    label: "تواصل معنا",
    href: "/contact",
  },
} as const;

export type AboutFeatureIcon =
  | "Eye"
  | "FolderOpen"
  | "ReceiptText"
  | "MessageCircle";

export interface AboutFeatureCard {
  icon: AboutFeatureIcon;
  title: string;
  body: string;
}

export const aboutPageCopy = {
  metadata: {
    title: "من نحن",
    description:
      "تعرف على شركة OUT للخدمات اللوجستية والتخليص الجمركي في مصر — شفافية كاملة ومتابعة لحظة بلحظة من وصول الشحنة حتى تسليمها.",
  },
  hero: {
    badge: "عن OUT",
    title: "من نحن",
    lead: "شركة OUT للخدمات اللوجستية والتخليص الجمركي",
  },
  intro:
    "OUT منصة مصرية متخصصة في التخليص الجمركي والخدمات اللوجستية. بنتابع شحنة العميل من لحظة وصولها لحد تسليمها، وبنخليه يشوف كل مرحلة من مكانه، بدل ما يفضل يسأل كل شوية وصلت فين.",
  whySection: {
    badge: "ليه OUT",
    title: "ليه OUT",
    cards: [
      {
        icon: "Eye",
        title: "شفافية كاملة",
        body: "كل مرحلة من مراحل الشحنة ليها حالة واضحة وتاريخ، والعميل بيشوفها لحظة بلحظة من حسابه.",
      },
      {
        icon: "FolderOpen",
        title: "مستنداتك في مكان واحد",
        body: "الفاتورة التجارية وقائمة التعبئة وبوليصة الشحن وشهادة المنشأ مرفوعة ومربوطة بالشحنة، مش مبعترة بين واتساب وإيميلات.",
      },
      {
        icon: "ReceiptText",
        title: "أرقام واضحة",
        body: "السعر المتفق عليه، والمستحق، والمدفوع، والمتبقي، كلهم في مكان واحد.",
      },
      {
        icon: "MessageCircle",
        title: "تواصل على واتساب",
        body: "بنكلم العميل على واتساب لأنه الأسهل له، من غير ما يحتاج يتعلم نظام جديد.",
      },
    ] as ReadonlyArray<AboutFeatureCard>,
  },
  numbersSection: {
    badge: "أرقام",
    title: "أرقام",
    items: [
      /* Placeholder metric values — replace with verified company figures before launch */
      { key: "years", label: "سنوات الخبرة", value: "—" },
      { key: "shipments", label: "عدد الشحنات المخلصة", value: "—" },
      { key: "ports", label: "الموانئ", value: "—" },
    ] as const,
  },
} as const;

export type ContactCardIcon =
  | "MessageCircle"
  | "Phone"
  | "Mail"
  | "MapPin"
  | "Clock";

export interface ContactInfoCard {
  key: string;
  icon: ContactCardIcon;
  label: string;
  value: string;
  isPlaceholder: true;
}

export const contactPageCopy = {
  metadata: {
    title: "تواصل معنا",
    description:
      "تواصل مع فريق OUT للتخليص الجمركي والخدمات اللوجستية — ابعتلنا شحنتك أو سؤالك وهنرد عليك.",
  },
  hero: {
    badge: "تواصل معنا",
    title: "تواصل معنا",
    lead: "ابعتلنا شحنتك أو سؤالك وهنرد عليك.",
  },
  cardsTitle: "قنوات التواصل",
  cardsSubtitle: "سيتم تحديث بيانات التواصل الرسمية فور اعتمادها.",
  placeholderBadge: "قريبًا",
  /* Placeholder contact details — MUST be replaced with real verified values before indexing */
  contactCards: [
    {
      key: "whatsapp",
      icon: "MessageCircle",
      label: "واتساب",
      value: "سيتم إضافة رقم واتساب الرسمي قريبًا",
      isPlaceholder: true,
    },
    {
      key: "phone",
      icon: "Phone",
      label: "تليفون",
      value: "سيتم إضافة رقم التليفون الرسمي قريبًا",
      isPlaceholder: true,
    },
    {
      key: "email",
      icon: "Mail",
      label: "إيميل",
      value: "سيتم إضافة البريد الإلكتروني الرسمي قريبًا",
      isPlaceholder: true,
    },
    {
      key: "address",
      icon: "MapPin",
      label: "العنوان",
      value: "سيتم إضافة عنوان المقر الرئيسي قريبًا",
      isPlaceholder: true,
    },
    {
      key: "hours",
      icon: "Clock",
      label: "مواعيد العمل",
      value: "سيتم تحديد مواعيد العمل الرسمية قريبًا",
      isPlaceholder: true,
    },
  ] as ReadonlyArray<ContactInfoCard>,
  formCopy: {
    title: "ابعتلنا رسالة",
    subtitle: "اكتب بياناتك وهيتواصل معاك فريق OUT في أقرب وقت.",
    nameLabel: "الاسم",
    phoneLabel: "رقم التليفون",
    emailLabel: "الإيميل",
    subjectLabel: "الموضوع",
    messageLabel: "الرسالة",
    submitLabel: "إرسال",
    submittingLabel: "جاري الإرسال...",
  },
} as const;

export type ServicePageIcon =
  | "Package"
  | "FileCheck"
  | "Calculator"
  | "Ship";

export interface ServicePageBlock {
  key: string;
  icon: ServicePageIcon;
  title: string;
  body: string;
  bullets: readonly [string, string, string];
  href: string;
}

export const servicesPageCopy = {
  metadata: {
    title: "خدماتنا",
    description:
      "خدمات OUT للتخليص الجمركي واللوجستيات في مصر: التخليص الجمركي، المستندات والتراخيص واستخراج ACID ورقم 46، التقييم الجمركي والتسوية، والمتابعة والتتبع.",
  },
  hero: {
    badge: "خدماتنا",
    title: "خدماتنا",
    lead: "من أول المستند لحد الإفراج، إحنا ماسكين الرحلة كلها.",
  },
  ctaLabel: "اطلب تسعيرة",
  blocks: [
    {
      key: "customs-clearance",
      icon: "Package",
      title: "التخليص الجمركي",
      body: "بنتولى إجراءات الإفراج الجمركي للشحنات الواردة والصادرة، من تسجيل الشحنة لحد خروجها من الميناء.",
      bullets: [
        "تسجيل الشحنة وتصنيفها",
        "متابعة الإجراءات الميدانية",
        "الإفراج والتسليم",
      ],
      href: "/quote",
    },
    {
      key: "documents-licenses",
      icon: "FileCheck",
      title: "المستندات والتراخيص",
      body: "بنجهز وبنراجع مستندات الشحنة وبنستخرج الأرقام المطلوبة قبل الشحن، عشان الشحنة ما تتعطلش في الميناء.",
      bullets: [
        "الفاتورة التجارية وقائمة التعبئة",
        "بوليصة الشحن وشهادة المنشأ",
        "استخراج ACID ورقم 46",
      ],
      href: "/quote",
    },
    {
      key: "valuation-settlement",
      icon: "Calculator",
      title: "التقييم الجمركي والتسوية",
      body: "بنحسب القيمة الجمركية والرسوم والضرائب، وبنوثق السداد خطوة بخطوة.",
      bullets: [
        "حساب القيمة الجمركية",
        "الرسوم والضرائب المستحقة",
        "توثيق المدفوعات والمتبقي",
      ],
      href: "/quote",
    },
    {
      key: "tracking-followup",
      icon: "Ship",
      title: "المتابعة والتتبع",
      body: "العميل بيعرف شحنته فين في أي وقت، من غير ما يسأل.",
      bullets: [
        "حالة كل مرحلة في حسابه",
        "إشعارات على واتساب",
        "سجل كامل للمستندات",
      ],
      href: "/quote",
    },
  ] as ReadonlyArray<ServicePageBlock>,
} as const;

const STATION_MARKETING_DESCRIPTIONS: Record<CustomerStationKey, string> = {
  "01_intake": "بتبعت بيانات الشحنة والمستندات، وبنفتح لك ملف شحنة برقم خاص.",
  "02_pricing_approval": "بنبعت عرض السعر، وبتوافق عليه من حسابك قبل ما نبدأ.",
  "03_invoice_nafeza_acid": "بنستخرج رقم ACID ونرفع الفاتورة المبدئية.",
  "04_documents_procedures": "بنراجع المستندات النهائية ونستخرج رقم 46 من الجمارك.",
  "05_inspection_data_entry": "الكشف والمعاينة على أرض الميناء.",
  "06_valuation_settlement": "بيتم تحديد القيمة الجمركية وسداد المستحقات وتوثيقها.",
  "07_release_delivery": "الشحنة بتخرج من الميناء وبتتسلم، وبيوصلك إشعار بكل خطوة.",
};

export const howItWorksPageCopy = {
  metadata: {
    title: "كيف نعمل",
    description:
      "رحلة التخليص الجمركي في OUT عبر سبع محطات واضحة من تقديم طلب الشحنة والتسعير واستخراج ACID ورقم 46 حتى الإفراج والتسليم.",
  },
  hero: {
    badge: "كيف نعمل",
    title: "كيف نعمل",
    lead: "سبع محطات من طلب الشحنة لحد التسليم.",
  },
  sectionBadge: "رحلة الشحنة",
  sectionTitle: "سبع محطات واضحة",
  stations: CUSTOMER_STATIONS_CONFIG.map((station) => ({
    number: station.number,
    key: station.key,
    title: station.title,
    description: STATION_MARKETING_DESCRIPTIONS[station.key],
  })),
} as const;
