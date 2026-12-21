"use client";

/**
 * Scout Shipment Details View — Role-Scoped
 *
 * Dedicated view for the `scout` (مندوب كشف) role on an assigned shipment.
 * Shows ONLY:
 *  - Read-only shipment header (reference, company, customer, origin, port, accurate current stage)
 *  - The scout's assigned stage (Stage 05 — الكشف الميداني) with its own fields and save button
 *
 * Never renders pricing, other stages, admin modals, team assignments,
 * document approvals, WhatsApp panel, or lifecycle (cancel/delete) actions.
 */

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { ShipmentStatusBadge } from "./shipment-status-badge";
import { buildAuthoritativeTenStageJourney } from "@/lib/shipments/canonical-journey-adapter";
import { isShipmentCancelled } from "@/lib/shipments/cancelled-guard";
import { updateCustomsStageAction } from "@/lib/shipments/journey-actions";
import { GOODS_CATEGORY_LABELS, type CustomsStageStatus } from "@/types/journey";
import { formatDateAr } from "@/lib/utils";
import type {
  Company,
  Customer,
  DocumentItem,
  Shipment,
  ShipmentAcid,
  ShipmentCustomsJourney,
  ShipmentInvoiceReview,
  ShipmentStageHistoryItem,
} from "@/types";

export interface ScoutShipmentDetailsProps {
  shipment: Shipment;
  company: Company | null;
  customer: Customer | null;
  documents: DocumentItem[];
  acid?: ShipmentAcid | null;
  invoiceReviews?: ShipmentInvoiceReview[];
  stageHistory?: ShipmentStageHistoryItem[];
  journey?: ShipmentCustomsJourney | null;
  currentUserId: string;
}

const STAGE_STATUS_LABELS: Record<CustomsStageStatus, string> = {
  not_applicable: "غير منطبق",
  skipped: "تم التخطي",
  pending: "بانتظار بدء المرحلة",
  in_progress: "قيد الكشف الميداني",
  awaiting_external_response: "بانتظار رد خارجي",
  needs_correction: "ملاحظات / مطلوب مراجعة",
  completed: "مكتملة",
  blocked: "متوقفة",
};

export function ScoutShipmentDetails({
  shipment,
  company,
  customer,
  documents,
  acid = null,
  invoiceReviews = [],
  stageHistory = [],
  journey = null,
  currentUserId,
}: ScoutShipmentDetailsProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [copiedRef, setCopiedRef] = useState(false);

  const isCancelled = isShipmentCancelled(shipment.status);

  const authoritativeJourney = buildAuthoritativeTenStageJourney({
    shipment,
    documents,
    pricing: null,
    pricingHistory: [],
    invoiceReviews,
    acid,
    stageHistory,
    journey,
  });

  const currentStage =
    authoritativeJourney.stages.find((s) => s.isCurrent) ||
    authoritativeJourney.stages.find((s) => s.number === authoritativeJourney.currentStageNumber) ||
    authoritativeJourney.stages[0];

  const scoutStageRow =
    journey?.stages?.find((s) => s.stage_key === "stage_5_scouting") || null;

  const isAssignedToThisScout =
    !scoutStageRow?.assigned_to || scoutStageRow.assigned_to === currentUserId;

  const initialStatus: CustomsStageStatus =
    scoutStageRow?.status &&
    ["in_progress", "completed", "needs_correction", "blocked"].includes(scoutStageRow.status)
      ? scoutStageRow.status
      : "in_progress";

  const [stageStatus, setStageStatus] = useState<CustomsStageStatus>(initialStatus);
  const [stageRefNumber, setStageRefNumber] = useState<string>(
    scoutStageRow?.reference_number || "",
  );
  const [stageOutcome, setStageOutcome] = useState<string>(scoutStageRow?.outcome || "");
  const [stageNotes, setStageNotes] = useState<string>(scoutStageRow?.notes || "");
  const [stageDelayReason, setStageDelayReason] = useState<string>(
    scoutStageRow?.rejection_or_delay_reason || "",
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const categoryLabel = journey?.goods_category
    ? GOODS_CATEGORY_LABELS[journey.goods_category]
    : shipment.goods_category
      ? GOODS_CATEGORY_LABELS[shipment.goods_category]
      : "بضائع عامة";

  const handleCopyRef = () => {
    if (!shipment.reference_number) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(shipment.reference_number).catch(() => {});
    }
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 2500);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isPending || isCancelled || !isAssignedToThisScout) return;
    setFeedback(null);

    const fd = new FormData();
    fd.append("shipment_id", shipment.id);
    fd.append("stage_key", "stage_5_scouting");
    fd.append("status", stageStatus);
    fd.append("reference_number", stageRefNumber);
    fd.append("outcome", stageOutcome);
    fd.append("notes", stageNotes);
    fd.append("rejection_or_delay_reason", stageDelayReason);
    if (scoutStageRow?.updated_at) {
      fd.append("expected_updated_at", scoutStageRow.updated_at);
    }

    startTransition(async () => {
      try {
        const res = await updateCustomsStageAction(fd);
        if (res.success) {
          toast.success(res.message || "تم حفظ وتحديث نتائج الكشف الميداني بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر حفظ بيانات الكشف الميداني.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حفظ بيانات الكشف الميداني.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  };

  const formattedCurrentStageTitle = currentStage.title.startsWith(currentStage.number)
    ? currentStage.title
    : `${currentStage.number} — ${currentStage.title}`;
  const currentStageBadgeLabel = authoritativeJourney.isCompleted
    ? "مكتملة"
    : formattedCurrentStageTitle;

  const scoutRowStatus: CustomsStageStatus = scoutStageRow?.status || "pending";
  const isShipmentBeforeScouting =
    !authoritativeJourney.isCompleted &&
    Number(currentStage.number) < 5;

  return (
    <div className="ship-page ship-stack ship-stack--lg" dir="rtl">
      {/* Back Navigation */}
      <div className="ship-row ship-row--between ship-row--wrap">
        <Link href="/shipments" className="btn btn--ghost btn--sm">
          <DynamicIcon name="ArrowRight" size={14} />
          <span>العودة إلى قائمة الشحنات</span>
        </Link>
        <span className="ship-badge ship-badge--outline">
          واجهة مندوب الكشف الميداني
        </span>
      </div>

      {/* Cancelled Banner */}
      {isCancelled && (
        <div
          role="alert"
          className="ship-alert ship-alert--danger ship-row ship-row--sm"
        >
          <DynamicIcon name="AlertTriangle" size={16} />
          <span>هذه الشحنة ملغاة — البيانات معروضة للقراءة فقط.</span>
        </div>
      )}

      {/* Read-Only Shipment Header */}
      <header className="ship-card ship-stack ship-stack--md">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--xs">
            <div className="ship-row ship-row--sm ship-row--wrap">
              <h1
                dir="ltr"
                className="ship-ltr"
                style={{
                  fontSize: "var(--font-size-xl)",
                  fontWeight: "var(--font-weight-bold)",
                  fontFamily: "var(--font-family-mono)",
                  color: "var(--color-text-primary)",
                  margin: 0,
                }}
              >
                {shipment.reference_number}
              </h1>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleCopyRef}
                title={copiedRef ? "تم نسخ رقم الشحنة" : "نسخ رقم الشحنة"}
                aria-label={copiedRef ? "تم نسخ رقم الشحنة" : "نسخ رقم الشحنة"}
              >
                <DynamicIcon name={copiedRef ? "Check" : "Copy"} size={14} />
                {copiedRef && <span role="status">تم النسخ</span>}
              </Button>
              <span className="ship-badge">{categoryLabel}</span>
              <ShipmentStatusBadge status={shipment.status} />
            </div>

            {shipment.created_at && (
              <span
                className="ship-row ship-row--sm"
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-muted)",
                }}
              >
                <DynamicIcon name="Calendar" size={14} />
                <span>تاريخ الإنشاء: {formatDateAr(shipment.created_at)}</span>
              </span>
            )}
          </div>

          <div
            style={{
              padding: "var(--space-2) var(--space-3)",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-accent-border)",
              backgroundColor: "var(--color-accent-subtle)",
              color: "var(--color-text-primary)",
              fontSize: "var(--font-size-xs)",
              fontWeight: "var(--font-weight-semibold)",
            }}
          >
            المرحلة الحالية للشحنة: <strong>{currentStageBadgeLabel}</strong>
          </div>
        </div>

        {/* Read-only Header Details Grid */}
        <div
          className="ship-grid ship-grid--4"
          style={{
            paddingBlockStart: "var(--space-3)",
            borderTop: "1px solid var(--color-border)",
          }}
        >
          <div className="ship-stack ship-stack--xs">
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              الشركة
            </span>
            <strong
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
              }}
            >
              {company?.name || "شركة غير محددة"}
            </strong>
          </div>

          <div className="ship-stack ship-stack--xs">
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              العميل
            </span>
            <strong
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
              }}
            >
              {customer?.full_name || "—"}
            </strong>
          </div>

          <div className="ship-stack ship-stack--xs">
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              بلد المنشأ
            </span>
            <strong
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
              }}
            >
              {shipment.country_of_origin || "—"}
            </strong>
          </div>

          <div className="ship-stack ship-stack--xs">
            <span
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
              }}
            >
              ميناء الوصول
            </span>
            <strong
              style={{
                fontSize: "var(--font-size-sm)",
                color: "var(--color-text-primary)",
              }}
            >
              {shipment.port_of_arrival || "—"}
            </strong>
          </div>
        </div>

        {shipment.goods_description && (
          <div
            style={{
              paddingBlockStart: "var(--space-3)",
              borderTop: "1px solid var(--color-border)",
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-secondary)",
            }}
          >
            <strong style={{ color: "var(--color-text-primary)" }}>وصف البضاعة:</strong>{" "}
            {shipment.goods_description}
          </div>
        )}
      </header>

      {/* Assigned Stage 05 Workspace */}
      <section
        className="ship-card ship-stack ship-stack--md"
        aria-label="المرحلة المسندة: الكشف الميداني"
      >
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-row ship-row--sm">
            <span className="ship-icon-box ship-icon-box--accent">
              <strong
                style={{
                  fontFamily: "var(--font-family-mono)",
                  fontSize: "var(--font-size-sm)",
                }}
              >
                05
              </strong>
            </span>
            <div className="ship-stack ship-stack--xs">
              <h2
                style={{
                  fontSize: "var(--font-size-lg)",
                  fontWeight: "var(--font-weight-bold)",
                  color: "var(--color-text-primary)",
                  margin: 0,
                }}
              >
                الكشف الميداني في ساحة الوصول
              </h2>
              <p
                style={{
                  fontSize: "var(--font-size-xs)",
                  color: "var(--color-text-secondary)",
                  margin: 0,
                }}
              >
                التحقق الميداني من وصول الحاوية، مطابقة الرقم، فحص إذن التسليم، وتوثيق سلامة الأختام الجمركية.
              </p>
            </div>
          </div>

          <span className="ship-badge">
            الحالة: {STAGE_STATUS_LABELS[scoutRowStatus] || scoutRowStatus}
          </span>
        </div>

        {scoutStageRow?.assigned_to_name && (
          <div
            style={{
              fontSize: "var(--font-size-xs)",
              color: "var(--color-text-secondary)",
            }}
          >
            مندوب الكشف المعيّن:{" "}
            <strong style={{ color: "var(--color-text-primary)" }}>
              {scoutStageRow.assigned_to_name}
            </strong>
          </div>
        )}

        {isShipmentBeforeScouting && (
          <div
            role="status"
            className="ship-alert ship-alert--info ship-row ship-row--sm"
          >
            <DynamicIcon name="Info" size={16} />
            <span>
              الشحنة حاليًا في المرحلة{" "}
              <strong>
                {formattedCurrentStageTitle}
              </strong>
              . يمكنك حفظ ملاحظاتك المبدئية الآن، وسيُتاح اعتماد اكتمال الكشف الميداني بعد إتمام المراحل السابقة.
            </span>
          </div>
        )}

        {!isAssignedToThisScout && (
          <div
            role="alert"
            className="ship-alert ship-alert--warning ship-row ship-row--sm"
          >
            <DynamicIcon name="AlertTriangle" size={16} />
            <span>هذه المرحلة مسندة لمندوب كشف آخر؛ العرض للقراءة فقط.</span>
          </div>
        )}

        {feedback && (
          <div
            role="alert"
            className={
              feedback.type === "success"
                ? "ship-alert ship-alert--success ship-row ship-row--sm"
                : "ship-alert ship-alert--danger ship-row ship-row--sm"
            }
          >
            <DynamicIcon
              name={feedback.type === "success" ? "CheckCircle" : "AlertCircle"}
              size={16}
            />
            <span>{feedback.text}</span>
          </div>
        )}

        <fieldset
          disabled={isCancelled || !isAssignedToThisScout || isPending}
          className="ship-fieldset-reset"
        >
          <form noValidate onSubmit={handleSubmit} className="ship-stack ship-stack--md">
            <div>
              <label
                htmlFor="scout_stage_status"
                className="ship-label"
              >
                حالة الكشف الميداني
              </label>
              <select
                id="scout_stage_status"
                value={stageStatus}
                onChange={(e) => setStageStatus(e.target.value as CustomsStageStatus)}
                className="ship-select"
              >
                <option value="in_progress">قيد الكشف الميداني في الساحة</option>
                <option value="completed">مكتمل والأختام سليمة تماماً</option>
                <option value="needs_correction">ملاحظات على الأختام أو الحاوية</option>
                <option value="blocked">متوقف / الحاوية لم تصل للساحة</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="scout_reference_number"
                className="ship-label"
              >
                رقم إذن التسليم الملاحي / الكشف
              </label>
              <input
                id="scout_reference_number"
                type="text"
                dir="ltr"
                value={stageRefNumber}
                onChange={(e) => setStageRefNumber(e.target.value)}
                placeholder="رقم إذن التسليم الملاحي أو قيد الكشف"
                className="ship-input ship-input--mono ship-ltr"
              />
            </div>

            <div>
              <label
                htmlFor="scout_outcome"
                className="ship-label"
              >
                نتيجة الكشف الميداني وسلامة الأختام
              </label>
              <input
                id="scout_outcome"
                type="text"
                value={stageOutcome}
                onChange={(e) => setStageOutcome(e.target.value)}
                placeholder="مثال: الحاوية وصلت بالساحة والأختام الملاحية والجمركية سليمة 100%"
                className="ship-input"
              />
            </div>

            <div>
              <label
                htmlFor="scout_notes"
                className="ship-label"
              >
                ملاحظات الكشاف الميداني
              </label>
              <textarea
                id="scout_notes"
                value={stageNotes}
                onChange={(e) => setStageNotes(e.target.value)}
                placeholder="ملاحظات وصول الحاوية، موضعها بالساحة، والأختام..."
                rows={3}
                className="ship-textarea"
              />
            </div>

            {(stageStatus === "blocked" || stageStatus === "needs_correction") && (
              <div>
                <label
                  htmlFor="scout_delay_reason"
                  className="ship-label"
                  style={{ color: "var(--color-danger)" }}
                >
                  سبب التأخير أو التعليق
                </label>
                <input
                  id="scout_delay_reason"
                  type="text"
                  value={stageDelayReason}
                  onChange={(e) => setStageDelayReason(e.target.value)}
                  placeholder="اكتب سبب التعليق أو التأخير..."
                  className="ship-input"
                />
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              isLoading={isPending}
              disabled={isCancelled || !isAssignedToThisScout || isPending}
            >
              <DynamicIcon name="Save" size={16} />
              <span>حفظ وتحديث نتائج الكشف الميداني</span>
            </Button>
          </form>
        </fieldset>
      </section>
    </div>
  );
}
