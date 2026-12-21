"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { searchTariffLinesAction } from "@/lib/tariff/actions";
import type { ExtractedInvoiceAmount } from "@/lib/tariff/invoice-amount";
import type { TariffLineSearchResult } from "@/types";
import {
  convertIntakeToDraftShipmentAction,
  relinkIntakeToCustomerAction,
  resendPasswordSetupLinkAction,
  updateIntakeDocumentTypeAction,
  updateIntakeDraftAction,
} from "@/lib/whatsapp/convert";
import type { IntakeDetailPayload } from "@/lib/whatsapp/queries";
import {
  WHATSAPP_ACCOUNT_STATUS_LABELS,
  WHATSAPP_DRAFT_STATUS_LABELS,
  WHATSAPP_INTAKE_DOCUMENT_LABELS,
  WHATSAPP_INTAKE_DOCUMENT_TYPES,
  type WhatsAppIntakeDocumentType,
} from "@/lib/whatsapp/types";

interface IntakeDetailViewProps {
  detail: IntakeDetailPayload;
  initialInvoiceAmount?: ExtractedInvoiceAmount | null;
}

function formatBytes(bytes: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function IntakeDetailView({
  detail,
  initialInvoiceAmount = null,
}: IntakeDetailViewProps) {
  const router = useRouter();
  const toast = useToast();
  const {
    draft,
    goodsCategory: initialGoodsCategory,
    contact,
    documents,
    messages,
    linkedCustomer,
    customers,
    currentUserRole,
  } = detail;
  const isAdmin = currentUserRole === "admin";
  const isConverted = draft.status === "converted";

  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Editable answers state
  const [supplierName, setSupplierName] = useState(draft.supplier_name || "");
  const [countryOfOrigin, setCountryOfOrigin] = useState(draft.country_of_origin || "");
  const [portOfArrival, setPortOfArrival] = useState(draft.port_of_arrival || "");
  const [goodsDescription, setGoodsDescription] = useState(draft.goods_description || "");
  const [packagesCount, setPackagesCount] = useState(
    draft.packages_count !== null && draft.packages_count !== undefined
      ? String(draft.packages_count)
      : "",
  );
  const [packageType, setPackageType] = useState(draft.package_type || "");
  const [grossWeight, setGrossWeight] = useState(
    draft.gross_weight !== null && draft.gross_weight !== undefined
      ? String(draft.gross_weight)
      : "",
  );
  const [customerEmail, setCustomerEmail] = useState(draft.customer_email || "");
  const [goodsCategory, setGoodsCategory] = useState(initialGoodsCategory || "other");
  const [notes, setNotes] = useState(draft.notes || "");

  // Relink customer state
  const [showRelinkBox, setShowRelinkBox] = useState(false);
  const [selectedCustomerId, setSelectedCustomerId] = useState(draft.customer_id || "");

  // Pre-conversion Tariff & Goods Value Estimate state
  const [tariffSearchQuery, setTariffSearchQuery] = useState(draft.goods_description || "");
  const [tariffSuggestions, setTariffSuggestions] = useState<TariffLineSearchResult[]>([]);
  const [isSearchingTariff, startTariffSearchTransition] = useTransition();
  const [selectedTariffLine, setSelectedTariffLine] = useState<TariffLineSearchResult | null>(null);
  const [goodsValueEgp, setGoodsValueEgp] = useState(
    initialInvoiceAmount?.amount != null &&
      (!initialInvoiceAmount.currency || initialInvoiceAmount.currency === "EGP")
      ? String(initialInvoiceAmount.amount)
      : "",
  );

  useEffect(() => {
    let active = true;
    const initialDesc = (draft.goods_description || "").trim();
    if (!initialDesc || isConverted) return;

    searchTariffLinesAction(initialDesc).then((res) => {
      if (active && res.success) {
        setTariffSuggestions(res.lines);
      }
    });
    return () => {
      active = false;
    };
  }, [draft.goods_description, isConverted]);

  function handleSearchTariff() {
    const q = tariffSearchQuery.trim();
    if (!q) {
      setTariffSuggestions([]);
      return;
    }
    startTariffSearchTransition(async () => {
      const res = await searchTariffLinesAction(q);
      if (res.success) {
        setTariffSuggestions(res.lines);
      }
    });
  }

  const phoneDisplay =
    contact?.phone_e164 ||
    (contact?.wa_id ? `+${contact.wa_id}` : contact?.wa_user_id || "—");

  function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateIntakeDraftAction(draft.id, {
          supplier_name: supplierName,
          country_of_origin: countryOfOrigin,
          port_of_arrival: portOfArrival,
          goods_description: goodsDescription,
          packages_count: packagesCount,
          package_type: packageType,
          gross_weight: grossWeight,
          customer_email: customerEmail,
          goods_category: goodsCategory,
          notes,
        });
        if (res.success) {
          toast.success(res.message || "تم حفظ التعديلات.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر حفظ التعديلات.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حفظ التعديلات.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleRelabelDoc(docId: string, newType: WhatsAppIntakeDocumentType) {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await updateIntakeDocumentTypeAction(draft.id, docId, newType);
        if (res.success) {
          toast.success(res.message || "تم تحديث تصنيف المستند.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر تحديث تصنيف المستند.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر تحديث تصنيف المستند.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleRelinkCustomer(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    if (!selectedCustomerId) {
      const msg = "يرجى اختيار عميل أولاً.";
      setFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }
    startTransition(async () => {
      try {
        const res = await relinkIntakeToCustomerAction(draft.id, selectedCustomerId);
        if (res.success) {
          setShowRelinkBox(false);
          toast.success(res.message || "تم ربط العميل بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر ربط العميل.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر ربط العميل.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleConvertToShipment() {
    setFeedback(null);
    startTransition(async () => {
      try {
        const dutyPayload =
          selectedTariffLine && Number(goodsValueEgp) > 0
            ? {
                tariffLineId: selectedTariffLine.id,
                goodsValueEgp,
                netWeightKg: grossWeight || null,
              }
            : null;
        const res = await convertIntakeToDraftShipmentAction(draft.id, dutyPayload);
        if (res.success && res.shipmentId) {
          toast.success(res.message || "تم تحويل الطلب إلى شحنة بنجاح.");
          router.push(`/shipments/${res.shipmentId}`);
        } else {
          const msg = res.error || "تعذر تحويل الطلب إلى شحنة.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر تحويل الطلب إلى شحنة.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleResendPasswordLink() {
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await resendPasswordSetupLinkAction(draft.id);
        if (res.success) {
          toast.success(
            res.message ||
              "تم إرسال رابط تعيين كلمة المرور للعميل عبر واتساب بنجاح.",
          );
          router.refresh();
        } else {
          const msg = res.error || "تعذر إعادة إرسال رابط تعيين كلمة المرور.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر إعادة إرسال رابط تعيين كلمة المرور.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  return (
    <div className="ship-stack ship-stack--md" dir="rtl">
      {/* Breadcrumb & Top Header */}
      <div className="ship-row ship-row--between ship-row--wrap">
        <Link href="/intake" className="btn btn--ghost btn--sm">
          <DynamicIcon name="ArrowRight" size={16} />
          <span>العودة لقائمة طلبات واتساب</span>
        </Link>

        <div className="ship-row ship-row--sm">
          <span className="ship-badge ship-badge--outline">
            {WHATSAPP_DRAFT_STATUS_LABELS[draft.status]}
          </span>
          {draft.converted_shipment_id && (
            <Link
              href={`/shipments/${draft.converted_shipment_id}`}
              className="btn btn--primary btn--sm"
            >
              <span>فتح الشحنة المحوّلة</span>
              <DynamicIcon name="ChevronLeft" size={14} />
            </Link>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          className={`ship-box ${
            feedback.type === "error" ? "ship-box--accent" : "ship-box--white"
          }`}
        >
          <div className="ship-row ship-row--sm">
            <DynamicIcon
              name={feedback.type === "error" ? "AlertCircle" : "CheckCircle2"}
              size={18}
            />
            <strong>{feedback.text}</strong>
          </div>
        </div>
      )}

      {/* Account Block + Two Operator Actions Only */}
      <div className="ship-card ship-stack ship-stack--md">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--xs">
            <h2 className="ship-section-title">حالة حساب العميل والإجراءات</h2>
            <p className="ship-muted">
              واتساب:{" "}
              <strong className="ship-ltr" dir="ltr">
                {phoneDisplay}
              </strong>
              {contact?.profile_name ? ` — ${contact.profile_name}` : ""}
              {" • "}
              ورد بتاريخ {formatDate(draft.created_at)}
            </p>
          </div>

          <span
            className={`ship-badge ${
              draft.account_status === "created"
                ? "ship-badge--dark"
                : draft.account_status === "failed"
                  ? "ship-badge--accent"
                  : "ship-badge--outline"
            }`}
          >
            {WHATSAPP_ACCOUNT_STATUS_LABELS[draft.account_status]}
          </span>
        </div>

        {/* Linked Customer Details or Failure Reason */}
        {linkedCustomer ? (
          <div className="ship-box ship-box--white ship-row ship-row--between ship-row--wrap">
            <div className="ship-stack ship-stack--xs">
              <strong>{linkedCustomer.full_name || "عميل OUT"}</strong>
              <span className="ship-muted ship-ltr" dir="ltr">
                {linkedCustomer.email}
                {linkedCustomer.phone ? ` • ${linkedCustomer.phone}` : ""}
              </span>
            </div>
            <Link
              href={`/customers/${linkedCustomer.id}`}
              className="btn btn--secondary btn--sm"
            >
              <span>ملف العميل</span>
              <DynamicIcon name="ExternalLink" size={14} />
            </Link>
          </div>
        ) : (
          <div className="ship-box ship-box--accent ship-stack ship-stack--xs">
            <strong>لا يوجد حساب عميل مرتبط حالياً بهذا الطلب</strong>
            {draft.account_error && <span>{draft.account_error}</span>}
          </div>
        )}

        {draft.account_status === "failed" && linkedCustomer && (
          <div className="ship-box ship-box--accent ship-stack ship-stack--xs">
            {draft.account_error && (
              <div className="ship-row ship-row--sm">
                <DynamicIcon name="AlertTriangle" size={16} />
                <span>{draft.account_error}</span>
              </div>
            )}
            {!isConverted && (
              <span className="ship-muted">
                تنبيه: لم يتمكن العميل من استلام رابط الدخول بعد، ولن يتمكن من تسجيل الدخول حتى تعيد إرسال رابط تعيين كلمة المرور. يمكنك المتابعة بتحويل الشحنة وإرسالها للتسعير دون تعطيل.
              </span>
            )}
          </div>
        )}

        {/* Operator Actions */}
        {isAdmin && (
          <div className="ship-row ship-row--sm ship-row--wrap">
            {!isConverted && (
              <>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={isPending || !draft.customer_id}
                  onClick={handleConvertToShipment}
                >
                  <DynamicIcon name="Package" size={16} />
                  <span>تحويل الشحنة وإرسالها للتسعير</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={isPending}
                  onClick={() => setShowRelinkBox((prev) => !prev)}
                >
                  <DynamicIcon name="Users" size={16} />
                  <span>ربط بعميل آخر</span>
                </Button>
              </>
            )}

            {draft.customer_id && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={isPending}
                onClick={handleResendPasswordLink}
              >
                <DynamicIcon name="Mail" size={16} />
                <span>إعادة إرسال رابط تعيين كلمة المرور</span>
              </Button>
            )}
          </div>
        )}

        {/* Inline Relink Picker (existing customers only — no create-customer path) */}
        {isAdmin && !isConverted && showRelinkBox && (
          <form
            noValidate
            onSubmit={handleRelinkCustomer}
            className="ship-box ship-box--white ship-stack ship-stack--sm"
          >
            <label htmlFor="relink-customer-select" className="ship-label">
              اختر حساب عميل مسجل لربط هذا الطلب به:
            </label>
            <div className="ship-row ship-row--sm ship-row--wrap">
              <select
                id="relink-customer-select"
                className="ship-select"
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                disabled={isPending}
                style={{ flex: "1 1 260px" }}
              >
                <option value="">— اختر عميلاً —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {(c.full_name || "عميل") + " — " + c.email}
                  </option>
                ))}
              </select>
              <Button type="submit" variant="primary" size="md" disabled={isPending}>
                تأكيد الربط
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Editable Intake Answers */}
      <form
        noValidate
        onSubmit={handleSaveEdits}
        className="ship-card ship-stack ship-stack--md"
      >
        <div className="ship-row ship-row--between ship-row--wrap">
          <h2 className="ship-section-title">بيانات الطلب الواردة من العميل</h2>
          {isAdmin && !isConverted && (
            <Button type="submit" variant="secondary" size="sm" disabled={isPending}>
              <DynamicIcon name="Check" size={14} />
              <span>حفظ التعديلات</span>
            </Button>
          )}
        </div>

        <div className="ship-grid ship-grid--2">
          <div className="ship-field">
            <label htmlFor="intake-supplier" className="ship-label">
              اسم المورد / المصنع
            </label>
            <input
              id="intake-supplier"
              type="text"
              className="ship-input"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-email" className="ship-label">
              البريد الإلكتروني للعميل
            </label>
            <input
              id="intake-email"
              type="email"
              dir="ltr"
              className="ship-input ship-ltr"
              value={customerEmail}
              onChange={(e) => setCustomerEmail(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-origin" className="ship-label">
              بلد المنشأ
            </label>
            <input
              id="intake-origin"
              type="text"
              className="ship-input"
              value={countryOfOrigin}
              onChange={(e) => setCountryOfOrigin(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-port" className="ship-label">
              ميناء الوصول
            </label>
            <input
              id="intake-port"
              type="text"
              className="ship-input"
              value={portOfArrival}
              onChange={(e) => setPortOfArrival(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-packages" className="ship-label">
              عدد الطرود
            </label>
            <input
              id="intake-packages"
              type="number"
              className="ship-input"
              value={packagesCount}
              onChange={(e) => setPackagesCount(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-package-type" className="ship-label">
              نوع التغليف
            </label>
            <input
              id="intake-package-type"
              type="text"
              className="ship-input"
              value={packageType}
              onChange={(e) => setPackageType(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-weight" className="ship-label">
              الوزن الإجمالي (كجم)
            </label>
            <input
              id="intake-weight"
              type="number"
              step="any"
              className="ship-input"
              value={grossWeight}
              onChange={(e) => setGrossWeight(e.target.value)}
              disabled={!isAdmin || isConverted || isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="intake-goods-category" className="ship-label">
              نوع الشحنة
            </label>
            <select
              id="intake-goods-category"
              className="ship-select"
              value={goodsCategory}
              onChange={(e) =>
                setGoodsCategory(
                  e.target.value as "agricultural" | "industrial" | "food" | "other",
                )
              }
              disabled={!isAdmin || isConverted || isPending}
            >
              <option value="agricultural">زراعية</option>
              <option value="industrial">صناعية</option>
              <option value="food">غذائية</option>
              <option value="other">أخرى</option>
            </select>
          </div>
        </div>

        <div className="ship-field">
          <label htmlFor="intake-goods" className="ship-label">
            وصف البضاعة
          </label>
          <textarea
            id="intake-goods"
            rows={2}
            className="ship-textarea"
            value={goodsDescription}
            onChange={(e) => setGoodsDescription(e.target.value)}
            disabled={!isAdmin || isConverted || isPending}
          />
        </div>

        <div className="ship-field">
          <label htmlFor="intake-notes" className="ship-label">
            ملاحظات إضافية
          </label>
          <textarea
            id="intake-notes"
            rows={2}
            className="ship-textarea"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={!isAdmin || isConverted || isPending}
          />
        </div>
      </form>

      {/* Pre-conversion Duty Estimate Assignment */}
      {isAdmin && !isConverted && (
        <div className="ship-card ship-stack ship-stack--md">
          <div className="ship-row ship-row--between ship-row--wrap">
            <div>
              <h2 className="ship-section-title" style={{ margin: 0 }}>
                اقتراح البند الجمركي والتقدير المبدئي عند التحويل (اختياري)
              </h2>
              <p className="ship-muted" style={{ margin: "0.2rem 0 0" }}>
                يُستخرج الاقتراح من وصف البضاعة؛ عند الاختيار وإدخال القيمة بالجنيه يُنشأ التقدير تلقائيًا مع الشحنة.
              </p>
            </div>
            {initialInvoiceAmount?.amount != null && (
              <span className="ship-badge">
                قيمة مقروءة من الفاتورة: {initialInvoiceAmount.amount.toLocaleString("ar-EG")}{" "}
                {initialInvoiceAmount.currency || ""}
              </span>
            )}
          </div>

          <div className="ship-grid ship-grid--2">
            <div className="ship-field">
              <label htmlFor="intake-duty-value-egp" className="ship-label">
                قيمة البضاعة التقديرية (جنيه مصري)
              </label>
              <input
                id="intake-duty-value-egp"
                type="number"
                min="0"
                step="0.01"
                dir="ltr"
                className="ship-input ship-ltr"
                value={goodsValueEgp}
                onChange={(e) => setGoodsValueEgp(e.target.value)}
                placeholder="مثال: 250000"
                disabled={isPending}
              />
            </div>

            <div className="ship-field">
              <label htmlFor="intake-tariff-search" className="ship-label">
                البحث عن البند الجمركي
              </label>
              <div className="ship-row" style={{ gap: "0.5rem" }}>
                <input
                  id="intake-tariff-search"
                  type="text"
                  className="ship-input"
                  value={tariffSearchQuery}
                  onChange={(e) => setTariffSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSearchTariff();
                    }
                  }}
                  placeholder="ابحث بالوصف أو كود البند..."
                  disabled={isPending}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={handleSearchTariff}
                  isLoading={isSearchingTariff}
                  disabled={isPending}
                >
                  بحث
                </Button>
              </div>
            </div>
          </div>

          {selectedTariffLine && (
            <div className="ship-box ship-box--accent ship-row ship-row--between ship-row--wrap">
              <div>
                <strong dir="ltr" className="ship-ltr">
                  {selectedTariffLine.code}
                </strong>{" "}
                — {selectedTariffLine.description_ar} ({selectedTariffLine.duty_rate_text || "بدون فئة"})
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedTariffLine(null)}
              >
                إلغاء الاختيار
              </Button>
            </div>
          )}

          {tariffSuggestions.length > 0 && (
            <div
              style={{
                maxHeight: "200px",
                overflowY: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
              }}
            >
              {tariffSuggestions.slice(0, 10).map((line) => {
                const isSel = selectedTariffLine?.id === line.id;
                return (
                  <div
                    key={line.id}
                    className="ship-row ship-row--between ship-row--wrap"
                    style={{
                      padding: "0.55rem 0.75rem",
                      borderBottom: "1px solid var(--color-border)",
                      backgroundColor: isSel ? "var(--color-accent-subtle)" : "transparent",
                    }}
                  >
                    <div style={{ flex: "1 1 240px" }}>
                      <strong dir="ltr" className="ship-ltr" style={{ fontSize: "var(--font-size-xs)" }}>
                        {line.code}
                      </strong>{" "}
                      <span className="ship-badge">{line.duty_rate_text || "بدون فئة"}</span>
                      <div style={{ fontSize: "var(--font-size-xs)", marginTop: "0.15rem" }}>
                        {line.description_ar}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant={isSel ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => setSelectedTariffLine(line)}
                    >
                      {isSel ? "مختار ✓" : "اختيار"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Attached Files with Preview & Type Re-labelling */}
      <div className="ship-card ship-stack ship-stack--md">
        <div className="ship-row ship-row--between">
          <h2 className="ship-section-title">المستندات المرفقة ({documents.length})</h2>
        </div>

        {documents.length === 0 ? (
          <p className="ship-muted">لا توجد ملفات مرفقة بهذا الطلب بعد.</p>
        ) : (
          <div className="ship-grid ship-grid--2">
            {documents.map((doc) => {
              const isImage = (doc.mime_type || "").startsWith("image/");
              return (
                <div key={doc.id} className="ship-box ship-box--white ship-stack ship-stack--sm">
                  <div className="ship-row ship-row--between ship-row--wrap">
                    <span className="ship-badge ship-badge--dark">
                      {WHATSAPP_INTAKE_DOCUMENT_LABELS[doc.document_type]}
                    </span>
                    <span className="ship-muted ship-ltr" dir="ltr">
                      {formatBytes(doc.file_size)}
                    </span>
                  </div>

                  <div className="ship-ltr" dir="ltr" style={{ fontSize: "var(--font-size-xs)", wordBreak: "break-all" }}>
                    {doc.original_file_name || doc.storage_path}
                  </div>

                  {isImage && doc.signed_url && (
                    <div
                      style={{
                        borderRadius: "var(--radius-md)",
                        overflow: "hidden",
                        border: "1px solid var(--color-border)",
                        maxHeight: "180px",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={doc.signed_url}
                        alt={doc.original_file_name || "مرفق العميل"}
                        style={{ width: "100%", height: "160px", objectFit: "cover", display: "block" }}
                      />
                    </div>
                  )}

                  <div className="ship-row ship-row--between ship-row--wrap">
                    {isAdmin && !isConverted ? (
                      <select
                        aria-label={`تصنيف الملف ${doc.original_file_name || doc.id}`}
                        className="ship-select"
                        value={doc.document_type}
                        disabled={isPending}
                        onChange={(e) =>
                          handleRelabelDoc(
                            doc.id,
                            e.target.value as WhatsAppIntakeDocumentType,
                          )
                        }
                        style={{ flex: "1 1 180px" }}
                      >
                        {WHATSAPP_INTAKE_DOCUMENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {WHATSAPP_INTAKE_DOCUMENT_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="ship-muted">
                        {WHATSAPP_INTAKE_DOCUMENT_LABELS[doc.document_type]}
                      </span>
                    )}

                    {doc.signed_url && (
                      <a
                        href={doc.signed_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn--secondary btn--sm"
                      >
                        <DynamicIcon name="Eye" size={14} />
                        <span>معاينة</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Read-only Conversation Log */}
      {messages.length > 0 && (
        <div className="ship-card ship-stack ship-stack--sm">
          <h2 className="ship-section-title">سجل محادثة واتساب ({messages.length})</h2>
          <div className="ship-stack ship-stack--xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`ship-box ${
                  m.direction === "inbound" ? "ship-box--white" : "ship-box--accent"
                }`}
              >
                <div className="ship-row ship-row--between">
                  <strong>{m.direction === "inbound" ? "العميل" : "بوت OUT"}</strong>
                  <span className="ship-muted" style={{ fontSize: "var(--font-size-xs)" }}>
                    {formatDate(m.created_at)}
                  </span>
                </div>
                <p style={{ margin: "var(--space-1) 0 0", whiteSpace: "pre-line" }}>
                  {m.body ||
                    (m.type === "document" || m.type === "image"
                      ? `[مرفق: ${m.file_name || m.mime_type || m.type}]`
                      : `[${m.type || "رسالة"}]`)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
