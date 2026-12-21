"use client";

import React, { useEffect, useRef, useState } from "react";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { scrollStepperItemIntoCenter } from "@/components/shipments/stepper-scroll";
import type { AuthoritativeJourneyStage, AuthoritativeTenStageJourney } from "@/types/journey";

interface TenStageTimelineProps {
  journey: AuthoritativeTenStageJourney;
  onSelectStage: (stage: AuthoritativeJourneyStage) => void;
  selectedStageNumber?: string | null;
  canOpenStage?: (stage: AuthoritativeJourneyStage) => boolean;
  isAdmin?: boolean;
  isLoading?: boolean;
}

type StepVisualState = "completed" | "warning" | "current" | "muted" | "upcoming";

function getShortStageTitle(title: string): string {
  return title.replace(/^\d{2}\s*[—–-]\s*/, "").trim() || title;
}

function resolveStageVisuals(stage: AuthoritativeJourneyStage, journeyIsCompleted: boolean) {
  const isCompleted = stage.isCompleted || (journeyIsCompleted && stage.isApplicable);
  const isCurrent = !journeyIsCompleted && stage.isCurrent;
  const isNotApplicable = !stage.isApplicable;
  const isActionRequired = !journeyIsCompleted && stage.isActionRequired;

  let state: StepVisualState = "upcoming";
  let statusBadgeClass = "ship-badge ship-badge--neutral";
  let statusIcon = "Clock";

  if (isCompleted) {
    state = "completed";
    statusBadgeClass = "ship-badge ship-badge--success";
    statusIcon = "Check";
  } else if (isActionRequired) {
    state = "warning";
    statusBadgeClass = "ship-badge ship-badge--warning";
    statusIcon = "AlertTriangle";
  } else if (isCurrent) {
    state = "current";
    statusBadgeClass = "ship-badge ship-badge--accent";
    statusIcon = "RotateCw";
  } else if (isNotApplicable) {
    state = "muted";
    statusBadgeClass = "ship-badge ship-badge--neutral";
    statusIcon = "MinusCircle";
  }

  return {
    state,
    isCompleted,
    isCurrent,
    isNotApplicable,
    isActionRequired,
    statusBadgeClass,
    statusIcon,
  };
}

export function TenStageTimeline({
  journey,
  onSelectStage,
  selectedStageNumber,
  canOpenStage = () => true,
  isAdmin = false,
  isLoading = false,
}: TenStageTimelineProps) {
  const [activeStageNumber, setActiveStageNumber] = useState<string | null>(null);
  const [prevSelectedStageNumber, setPrevSelectedStageNumber] = useState<string | null>(
    selectedStageNumber ?? null,
  );
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<string, HTMLLIElement | null>>(new Map());

  if ((selectedStageNumber ?? null) !== prevSelectedStageNumber) {
    setPrevSelectedStageNumber(selectedStageNumber ?? null);
    if (selectedStageNumber) {
      setActiveStageNumber(selectedStageNumber);
    }
  }

  const { stages, completedCount, applicableCount, progressPercentage, isCompleted: journeyIsCompleted } =
    journey;

  const currentStageIndex = stages.findIndex((s) => s.isCurrent);
  const defaultStageNumber = journeyIsCompleted
    ? stages[stages.length - 1]?.number
    : stages.find((s) => s.isCurrent)?.number ||
      stages.find((s) => s.number === journey.currentStageNumber)?.number ||
      stages[0]?.number;

  const activePanelNumber = activeStageNumber || selectedStageNumber || defaultStageNumber;
  const hasMountedScrollRef = useRef(false);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !activePanelNumber) return;

    const item = itemRefs.current.get(activePanelNumber) ?? null;
    if (!item) return;

    const isInitial = !hasMountedScrollRef.current;
    let raf1 = 0;
    let raf2 = 0;
    const align = (instant: boolean) => {
      const scrolled = scrollStepperItemIntoCenter(container, item, { instant });
      if (scrolled && isInitial) {
        hasMountedScrollRef.current = true;
      }
    };

    // Wait for layout & overflow metrics to settle (double-rAF on mount/change)
    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        align(isInitial);
      });
    });

    // Re-align if the track resizes after initial mount (e.g. fonts/drawer/viewport)
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        if (!hasMountedScrollRef.current) {
          align(true);
        }
      });
      observer.observe(container);
    }

    return () => {
      if (raf1) cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
      observer?.disconnect();
    };
  }, [activePanelNumber]);

  if (isLoading) {
    return <StageSectionSkeleton rows={3} />;
  }

  const panelStage = stages.find((s) => s.number === activePanelNumber) || stages[0];
  const panelVisuals = panelStage ? resolveStageVisuals(panelStage, journeyIsCompleted) : null;

  const panelModifierClass =
    panelVisuals?.state === "warning"
      ? "ship-stepper__panel--warning"
      : panelVisuals?.state === "current"
      ? "ship-stepper__panel--current"
      : panelVisuals?.state === "completed"
      ? "ship-stepper__panel--completed"
      : panelVisuals?.state === "muted"
      ? "ship-stepper__panel--muted"
      : "";

  const completedChecklistCount = panelStage?.checklist
    ? panelStage.checklist.filter((item) => item.isCompleted).length
    : 0;
  const totalChecklistCount = panelStage?.checklist?.length || 0;
  const canOpenPanelStage = panelStage ? canOpenStage(panelStage) : false;

  return (
    <div className="ship-stack ship-stack--lg" dir="rtl">
      {/* ── Progress Header ── */}
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-row ship-grow">
            <div className="ship-icon-box ship-icon-box--lg ship-icon-box--dark">
              <strong className="ship-ltr">10</strong>
            </div>
            <div className="ship-stack ship-stack--xs ship-grow">
              <h3 className="ship-section-title">
                رحلة الشحنة الجمركية — المراحل العشر المعتمدة
              </h3>
              <p className="ship-section-subtitle">
                {journeyIsCompleted
                  ? "اكتملت جميع المراحل بنجاح ✓"
                  : "مسار التخليص الجمركي القياسي لشحنات OUT من الاستقبال وحتى الإفراج والتسليم"}
              </p>
            </div>
          </div>

          <div className="ship-progress-summary">
            <div className="ship-stack ship-stack--xs">
              <span className="ship-muted">الإنجاز الكلي للمسار</span>
              <strong>
                {completedCount} من {applicableCount} مرحلة (
                <span className="ship-ltr">{progressPercentage}%</span>)
              </strong>
            </div>
            <div style={{ width: "120px" }}>
              <div className="ship-progress">
                <div
                  className="ship-progress__bar"
                  style={{ width: `${progressPercentage}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Clickable Horizontal 10-Stage Stepper + Inline Detail Panel ── */}
      <div className="ship-stepper" role="region" aria-label="مراحل الشحنة">
        <div className="ship-stepper__scroll" ref={scrollContainerRef}>
          <ol className="ship-stepper__track ship-stepper__track--10">
            {stages.map((stage, idx) => {
              const visuals = resolveStageVisuals(stage, journeyIsCompleted);
              const isSelected = activePanelNumber === stage.number;
              const isConnectorFilled =
                journeyIsCompleted ||
                visuals.isCompleted ||
                (currentStageIndex > idx && currentStageIndex !== -1);

              const markerModifier =
                visuals.state === "completed"
                  ? "ship-stepper__marker--completed"
                  : visuals.state === "warning"
                  ? `ship-stepper__marker--warning${
                      visuals.isCurrent ? " ship-stepper__marker--current-ring" : ""
                    }`
                  : visuals.state === "current"
                  ? "ship-stepper__marker--current"
                  : visuals.state === "muted"
                  ? "ship-stepper__marker--muted"
                  : "ship-stepper__marker--pending";

              const labelModifier =
                visuals.state === "current"
                  ? "ship-stepper__label--current"
                  : visuals.state === "warning"
                  ? "ship-stepper__label--action"
                  : visuals.state === "completed"
                  ? "ship-stepper__label--completed"
                  : visuals.state === "muted"
                  ? "ship-stepper__label--muted"
                  : "";

              const stepClasses = [
                "ship-stepper__step",
                isSelected ? "ship-stepper__step--selected" : "",
                visuals.isNotApplicable ? "ship-stepper__step--muted" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <li
                  key={stage.key}
                  className="ship-stepper__item"
                  ref={(el) => {
                    itemRefs.current.set(stage.number, el);
                  }}
                >
                  {idx < stages.length - 1 && (
                    <span
                      aria-hidden="true"
                      className={
                        isConnectorFilled
                          ? "ship-stepper__connector ship-stepper__connector--filled"
                          : visuals.isNotApplicable
                          ? "ship-stepper__connector ship-stepper__connector--muted"
                          : "ship-stepper__connector"
                      }
                    />
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    className={stepClasses}
                    title={stage.title}
                    aria-current={visuals.isCurrent ? "step" : undefined}
                    aria-expanded={isSelected}
                    onClick={() => setActiveStageNumber(stage.number)}
                  >
                    <span
                      className={`ship-stepper__marker ${markerModifier}${
                        isSelected && !visuals.isCurrent ? " ship-stepper__marker--selected" : ""
                      }`}
                      aria-hidden="true"
                    >
                      {visuals.state === "completed" ? (
                        <DynamicIcon name="Check" size={16} />
                      ) : visuals.state === "warning" ? (
                        <DynamicIcon name="AlertTriangle" size={15} />
                      ) : visuals.state === "muted" ? (
                        <DynamicIcon name="Minus" size={14} />
                      ) : (
                        <span className="ship-ltr">{stage.number}</span>
                      )}
                    </span>

                    <span className="ship-stepper__text">
                      <span className="ship-stepper__step-head">
                        <span className="ship-stepper__num ship-ltr">{stage.number}</span>
                        <span className={`ship-stepper__label ${labelModifier}`}>
                          {getShortStageTitle(stage.title)}
                        </span>
                      </span>

                      <span className={`${visuals.statusBadgeClass} ship-stepper__status`}>
                        <DynamicIcon name={visuals.statusIcon} size={12} />
                        <span className="truncate">{stage.statusLabel}</span>
                      </span>
                    </span>
                  </Button>
                </li>
              );
            })}
          </ol>
        </div>

        {/* ── Expanded Inline Detail Panel for Selected Step ── */}
        {panelStage && panelVisuals && (
          <div
            className={`ship-stepper__panel ${panelModifierClass}`}
            aria-live="polite"
            data-stage-panel={panelStage.number}
          >
            <div className="ship-row ship-row--between ship-row--wrap">
              <div className="ship-row ship-row--sm ship-grow">
                <span
                  className={
                    panelVisuals.state === "completed"
                      ? "ship-icon-box ship-icon-box--success"
                      : panelVisuals.state === "warning"
                      ? "ship-icon-box ship-icon-box--warning"
                      : panelVisuals.state === "current"
                      ? "ship-icon-box ship-icon-box--accent"
                      : "ship-icon-box"
                  }
                >
                  <span className="ship-ltr">{panelStage.number}</span>
                </span>
                <h4 className="ship-label">{panelStage.title}</h4>
              </div>

              <span className={panelVisuals.statusBadgeClass}>
                <DynamicIcon name={panelVisuals.statusIcon} size={12} />
                <span>{panelStage.statusLabel}</span>
              </span>
            </div>

            <p className="ship-section-subtitle">
              {isAdmin ? panelStage.shortDescription : panelStage.customerDescription}
            </p>

            {panelStage.metaInfo && (
              <div className="ship-box ship-box--white">
                <span className="ship-muted">{panelStage.metaInfo}</span>
              </div>
            )}

            {isAdmin && panelStage.waitingReason && (
              <div className="ship-box ship-box--warning ship-row ship-row--sm">
                <DynamicIcon name="AlertTriangle" size={16} />
                <span>{panelStage.waitingReason}</span>
              </div>
            )}

            {panelStage.isUpcoming && panelStage.prerequisiteText && (
              <div className="ship-box ship-box--white ship-row ship-row--sm">
                <DynamicIcon name="Clock" size={15} />
                <span className="ship-muted">{panelStage.prerequisiteText}</span>
              </div>
            )}

            {isAdmin && totalChecklistCount > 0 && (
              <div className="ship-row ship-row--sm ship-row--wrap">
                <span className="ship-badge ship-badge--outline">
                  بنود التدقيق: {completedChecklistCount} / {totalChecklistCount} مكتمل
                </span>
              </div>
            )}

            {panelStage.key === "04_documents" &&
              panelStage.typeProceduresSubProcess?.isApplicable && (
                <div>
                  <span className="ship-badge ship-badge--outline">
                    جهات العرض: {panelStage.typeProceduresSubProcess.statusLabel}
                  </span>
                </div>
              )}

            <div className="ship-stepper__panel-footer">
              <span className="ship-muted">
                {isAdmin ? panelStage.assignedRoleLabel || "إدارة العمليات" : "تفاصيل المرحلة"}
              </span>

              {canOpenPanelStage && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onSelectStage(panelStage)}
                >
                  <span>
                    {isAdmin && !journeyIsCompleted
                      ? "إدارة وتحديث المرحلة"
                      : "عرض تفاصيل المرحلة"}
                  </span>
                  <DynamicIcon name="ChevronLeft" size={14} />
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
