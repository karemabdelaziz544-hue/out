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
