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

export interface PublicFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const faqPageCopy = {
  metadata: {
    title: "الأسئلة الشائعة",
    description:
      "إجابات واضحة على أكثر الأسئلة شيوعًا حول المستندات المطلوبة، رقم ACID، رقم 46، حساب الرسوم الجمركية، ومتابعة الشحنات في OUT.",
  },
  hero: {
    badge: "الأسئلة الشائعة",
    title: "الأسئلة الشائعة",
    lead: "إجابات سريعة وواضحة على كل اللي بتسأل عنه قبل ما تشحن.",
  },
  items: [
    {
      id: "faq-required-docs",
      question: "إيه المستندات المطلوبة للشحنة؟",
      answer:
        "فاتورة تجارية، قائمة تعبئة، بوليصة شحن، وشهادة منشأ. ولو البضاعة محتاجة تراخيص أو شهادات إضافية بنقولك عليها بعد مراجعة نوع البضاعة.",
    },
    {
      id: "faq-duration",
      question: "الشحنة بتاخد وقت قد إيه؟",
      answer:
        "المدة بتختلف حسب نوع البضاعة والميناء والإجراءات المطلوبة. بنقولك المدة المتوقعة بعد ما نراجع المستندات، وبتشوف الحالة الفعلية في أي وقت من حسابك.",
    },
    {
      id: "faq-acid",
      question: "يعني إيه ACID وليه مطلوب؟",
      answer:
        "ACID هو رقم الإفراج الجمركي المسبق، بيتكون من 19 رقم وبيتطلب قبل شحن البضاعة. من غيره الشحنة ما ينفعش تتحرك.",
    },
    {
      id: "faq-form46",
      question: "يعني إيه رقم 46؟",
      answer:
        "رقم بيصدر من مصلحة الجمارك المصرية بعد سداد الرسوم الجمركية، وهو مطلوب عشان الشحنة تتفرج.",
    },
    {
      id: "faq-duties",
      question: "الرسوم الجمركية بتتحسب إزاي؟",
      answer:
        "بتتحسب على القيمة الجمركية للبضاعة، يعني سعر البضاعة زائد الشحن والتأمين، وبعدها بيتضاف رسم الوارد حسب بند التعريفة، وضريبة القيمة المضافة.",
    },
    {
      id: "faq-tracking",
      question: "أقدر أتابع شحنتي؟",
      answer:
        "أه. من صفحة تتبع شحنة برقم الشحنة، أو من حسابك اللي بتشوف فيه كل مرحلة وتفاصيلها.",
    },
    {
      id: "faq-notifications",
      question: "بتوصلني إشعارات؟",
      answer:
        "أه، على واتساب وجوه المنصة، عند كل تغيير في حالة الشحنة أو لما يكون مطلوب منك مستند.",
    },
    {
      id: "faq-missing-doc",
      question: "لو مستند ناقص أو فيه غلط؟",
      answer:
        "بنبلغك على واتساب أو من خلال حسابك، وبتقدر ترفع المستند الصح بدل القديم من غير ما تبدأ من الأول.",
    },
  ] as ReadonlyArray<PublicFaqItem>,
} as const;

export const QUOTE_GOODS_TYPES = [
  "بضائع عامة",
  "معدات وآلات صناعية",
  "مواد خام ومستلزمات إنتاج",
  "منتجات زراعية",
  "مواد غذائية",
  "إلكترونيات وقطع غيار",
  "أخرى",
] as const;

export const quotePageCopy = {
  metadata: {
    title: "اطلب تسعيرة",
    description:
      "ابعت تفاصيل شحنتك الواردة أو الصادرة واحصل على عرض سعر واضح للتخليص الجمركي والخدمات اللوجستية من فريق OUT.",
  },
  hero: {
    badge: "اطلب تسعيرة",
    title: "اطلب تسعيرة",
    lead: "ابعتلنا تفاصيل شحنتك وهنبعتلك عرض السعر.",
  },
  formCopy: {
    title: "تفاصيل الشحنة وبيانات التواصل",
    subtitle: "كل ما كانت البيانات أوضح، عرض السعر بيكون أدق وأسرع.",
    directionLabel: "نوع الشحنة",
    importLabel: "وارد",
    exportLabel: "صادر",
    originCountryLabel: "بلد المنشأ",
    destinationPortLabel: "ميناء الوصول",
    goodsTypeLabel: "نوع البضاعة",
    approxWeightLabel: "الوزن التقريبي (كجم)",
    packagesCountLabel: "عدد الطرود",
    goodsDescriptionLabel: "وصف البضاعة",
    nameLabel: "الاسم",
    phoneLabel: "رقم التليفون",
    emailLabel: "الإيميل",
    submitLabel: "اطلب عرض سعر",
    submittingLabel: "جاري إرسال الطلب...",
  },
} as const;

export interface LegalSection {
  id: string;
  title: string;
  body: string;
}

export const privacyPageCopy = {
  metadata: {
    title: "سياسة الخصوصية",
    description:
      "سياسة الخصوصية لمنصة OUT للتخليص الجمركي والخدمات اللوجستية: البيانات التي نجمعها، استخدامها، وحقوق العميل.",
  },
  hero: {
    badge: "قانوني",
    title: "سياسة الخصوصية",
    lead: "وضحنا لك بشكل بسيط إزاي بنتعامل مع بياناتك ومستنداتك.",
  },
  draftNotice:
    "تنويه: الصياغة القانونية النهائية لهذه الصفحة قيد المراجعة حاليًا، ولا تُعد نسخة قانونية نهائية معتمدة.",
  sections: [
    {
      id: "collected-data",
      title: "البيانات اللي بنجمعها",
      body: "بنجمع البيانات الأساسية اللازمة لإنشاء حسابك وتنفيذ طلبات التخليص الجمركي، زي الاسم، رقم التليفون، البريد الإلكتروني، بيانات الشركة، وتفاصيل الشحنات والمستندات اللي بترفعها (الفاتورة التجارية، قائمة التعبئة، بوليصة الشحن، شهادة المنشأ، وأي مستندات تانية مطلوبة للشحنة).",
    },
    {
      id: "data-usage",
      title: "استخدام البيانات",
      body: "بنستخدم بياناتك ومستنداتك فقط لتسعير الشحنات، مراجعة الأوراق، متابعة إجراءات التخليص الجمركي، إرسال تحديثات حالة الشحنة عبر المنصة أو واتساب، وتقديم الدعم الفني وإصدار كشوف الحسابات والتسوية المالية.",
    },
    {
      id: "data-sharing",
      title: "مشاركة البيانات مع الجهات الجمركية واللوجستية",
      body: "بنشارك فقط البيانات والمستندات الضرورية لإتمام إجراءات الشحنة مع الجهات المختصة زي مصلحة الجمارك المصرية، منظومة نافذة، الجهات الرقابية المعنية، أو شركاء النقل والتوكيلات الملاحية المرتبطة بشحنتك. مش بنبيع بياناتك لأي طرف تالت.",
    },
    {
      id: "retention",
      title: "مدة الاحتفاظ بالبيانات",
      body: "بنحتفظ ببيانات الحساب وملفات الشحنات والمستندات طوال مدة التعامل معاك، ولمدة إضافية وفقًا للمتطلبات القانونية والمحاسبية والجمركية المعمول بها في مصر، وبعدها بيتم حذفها أو إتلافها بشكل آمن.",
    },
    {
      id: "customer-rights",
      title: "حقوق العميل",
      body: "ليك الحق في الاطلاع على بياناتك وتحديثها من خلال إعدادات حسابك، وطلب تصحيح أي بيانات غير دقيقة، أو طلب حذف بياناتك التي لم يعد مطلوبًا الاحتفاظ بها بموجب القانون.",
    },
    {
      id: "privacy-contact",
      title: "التواصل",
      body: "لو عندك أي سؤال أو طلب متعلق بخصوصية بياناتك، تقدر تتواصل مع فريقنا مباشرة من خلال صفحة «تواصل معنا».",
    },
  ] as ReadonlyArray<LegalSection>,
} as const;

export const termsPageCopy = {
  metadata: {
    title: "الشروط والأحكام",
    description:
      "الشروط والأحكام الخاصة باستخدام منصة OUT لخدمات التخليص الجمركي واللوجستيات في مصر.",
  },
  hero: {
    badge: "قانوني",
    title: "الشروط والأحكام",
    lead: "القواعد الأساسية اللي بتنظم استخدام منصة OUT وخدمات التخليص.",
  },
  draftNotice:
    "تنويه: الصياغة القانونية النهائية لهذه الصفحة قيد المراجعة حاليًا، ولا تُعد نسخة قانونية نهائية معتمدة.",
  sections: [
    {
      id: "service-scope",
      title: "نطاق الخدمة",
      body: "توفر منصة OUT خدمات تنسيق ومتابعة التخليص الجمركي واللوجستيات داخل الموانئ المصرية، بما يشمل التسعير، مراجعة المستندات، متابعة استخراج رقم ACID ورقم 46، الإجراءات الميدانية، التقييم الجمركي والتسوية، وإتاحة متابعة حالة الشحنة عبر المنصة.",
    },
    {
      id: "customer-responsibilities",
      title: "مسؤوليات العميل والمستندات",
      body: "يلتزم العميل بتقديم بيانات صحيحة وكاملة ومستندات أصلية ومطابقة للبضاعة الفعلية في المواعيد المطلوبة. العميل مسؤول عن أي تأخير أو غرامات أو مخالفات تنتج عن بيانات غير دقيقة أو مستندات ناقصة أو متأخرة أو مخالفة للقوانين الجمركية.",
    },
    {
      id: "pricing-payment",
      title: "التسعير والسداد",
      body: "تُعرض تقديرات التكلفة والأسعار النهائية لخدمات OUT للمراجعة والاعتماد الإلكتروني قبل التنفيذ، ولا تشمل الرسوم الحكومية أو الجمركية أو الأرضيات إلا إذا تم توضيحها في بيان التسوية. يلتزم العميل بسداد المستحقات المتفق عليها والرسوم الرسمية وفق المواعيد المحددة لكل شحنة.",
    },
    {
      id: "liability-limits",
      title: "حدود المسؤولية",
      body: "لا تتحمل OUT مسؤولية أي تأخير أو قرارات أو رسوم إضافية صادرة عن الجهات الحكومية أو الجمركية أو التوكيلات الملاحية أو الظروف القاهرة الخارجة عن إرادتنا. الأرقام المعروضة عبر حاسبة الجمارك هي تقديرات استرشادية فقط وليست قرارًا جمركيًا نهائيًا.",
    },
    {
      id: "governing-law",
      title: "القانون الحاكم",
      body: "تخضع هذه الشروط والأحكام لقوانين جمهورية مصر العربية، وتختص المحاكم المصرية بالنظر في أي نزاع ينشأ عن تفسيرها أو تنفيذها في حال تعذّر الحل الودي.",
    },
  ] as ReadonlyArray<LegalSection>,
} as const;
