"use client";

import React, { useState } from "react";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import type { AuthoritativeJourneyStage, AuthoritativeTenStageJourney } from "@/types/journey";

interface TenStageTimelineProps {
  journey: AuthoritativeTenStageJourney;
  onSelectStage: (stage: AuthoritativeJourneyStage) => void;
  selectedStageNumber?: string | null;
  isAdmin?: boolean;
  isLoading?: boolean;
}

function resolveStageVisuals(stage: AuthoritativeJourneyStage, journeyIsCompleted: boolean) {
  const isCompleted = stage.isCompleted || (journeyIsCompleted && stage.isApplicable);
  const isCurrent = !journeyIsCompleted && stage.isCurrent;
  const isNotApplicable = !stage.isApplicable;
  const isActionRequired = !journeyIsCompleted && stage.isActionRequired;

  let statusBadgeClass = "ship-badge";
  let statusIcon = "Clock";

  if (isCurrent) {
    statusBadgeClass = "ship-badge ship-badge--accent";
    statusIcon = "RotateCw";
  } else if (isActionRequired) {
    statusBadgeClass = "ship-badge ship-badge--dark";
    statusIcon = "AlertCircle";
  } else if (isCompleted) {
    statusBadgeClass = "ship-badge ship-badge--outline";
    statusIcon = "Check";
  } else if (isNotApplicable) {
    statusBadgeClass = "ship-badge";
    statusIcon = "MinusCircle";
  }

  return {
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
  isAdmin = false,
  isLoading = false,
}: TenStageTimelineProps) {
  const [expandedStageNumber, setExpandedStageNumber] = useState<string | null>(null);

  if (isLoading) {
    return <StageSectionSkeleton rows={3} />;
  }

  const { stages, completedCount, applicableCount, progressPercentage, isCompleted: journeyIsCompleted } =
    journey;

  const currentStageIndex = stages.findIndex((s) => s.isCurrent);
  const defaultStageNumber = journeyIsCompleted
    ? stages[stages.length - 1]?.number
    : stages.find((s) => s.isCurrent)?.number || stages[0]?.number;

  const activePanelNumber = selectedStageNumber || expandedStageNumber || defaultStageNumber;
  const panelStage = stages.find((s) => s.number === activePanelNumber) || stages[0];
  const panelVisuals = panelStage ? resolveStageVisuals(panelStage, journeyIsCompleted) : null;

  const panelModifierClass =
    panelStage && panelVisuals
      ? selectedStageNumber === panelStage.number
        ? "ship-stepper__panel--selected"
        : panelVisuals.isCurrent
        ? "ship-stepper__panel--current"
        : panelVisuals.isActionRequired
        ? "ship-stepper__panel--action"
        : panelVisuals.isCompleted
        ? "ship-stepper__panel--completed"
        : panelVisuals.isNotApplicable
        ? "ship-stepper__panel--muted"
        : ""
      : "";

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

      {/* ── Clickable 10-Stage Stepper + Inline Detail Panel ── */}
      <div className="ship-stepper" role="region" aria-label="مراحل الشحنة">
        <ol className="ship-stepper__track ship-stepper__track--10">
          {stages.map((stage, idx) => {
            const visuals = resolveStageVisuals(stage, journeyIsCompleted);
            const isSelected = activePanelNumber === stage.number;
            const isConnectorFilled =
              journeyIsCompleted ||
              visuals.isCompleted ||
              (currentStageIndex > idx && currentStageIndex !== -1);

            const markerModifier = visuals.isCurrent
              ? "ship-stepper__marker--current"
              : visuals.isActionRequired
              ? "ship-stepper__marker--action"
              : visuals.isCompleted
              ? "ship-stepper__marker--completed"
              : visuals.isNotApplicable
              ? "ship-stepper__marker--muted"
              : "ship-stepper__marker--pending";

            const labelModifier = visuals.isCurrent
              ? "ship-stepper__label--current"
              : visuals.isActionRequired
              ? "ship-stepper__label--action"
              : visuals.isCompleted
              ? "ship-stepper__label--completed"
              : visuals.isNotApplicable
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
              <li key={stage.key} className="ship-stepper__item">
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
                  onClick={() => {
                    setExpandedStageNumber(stage.number);
                    onSelectStage(stage);
                  }}
                >
                  <span
                    className={`ship-stepper__marker ${markerModifier}${
                      isSelected && !visuals.isCurrent ? " ship-stepper__marker--selected" : ""
                    }`}
                    aria-hidden="true"
                  >
                    {visuals.isCompleted ? (
                      <DynamicIcon name="Check" size={16} />
                    ) : visuals.isNotApplicable ? (
                      <DynamicIcon name="Minus" size={14} />
                    ) : (
                      <span className="ship-ltr">{stage.number}</span>
                    )}
                  </span>

                  <span className="ship-stepper__text">
                    <span className={`ship-stepper__label ${labelModifier}`}>
                      {stage.title}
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

        {/* ── Expanded Inline Detail Panel for Selected Step ── */}
        {panelStage && panelVisuals && (
          <div
            className={`ship-stepper__panel ${panelModifierClass}`}
            aria-live="polite"
          >
            <div className="ship-row ship-row--between ship-row--wrap">
              <div className="ship-row ship-row--sm ship-grow">
                <span
                  className={
                    panelVisuals.isCurrent || panelVisuals.isCompleted
                      ? "ship-icon-box ship-icon-box--dark"
                      : panelVisuals.isActionRequired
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

            {panelStage.key === "04_documents" &&
              panelStage.typeProceduresSubProcess?.isApplicable && (
                <div>
                  <span className="ship-badge">
                    جهات العرض: {panelStage.typeProceduresSubProcess.statusLabel}
                  </span>
                </div>
              )}

            <div className="ship-stepper__panel-footer">
              <span className="ship-muted">
                {isAdmin ? panelStage.assignedRoleLabel || "إدارة العمليات" : "تفاصيل المرحلة"}
              </span>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onSelectStage(panelStage)}
              >
                <span>تفاصيل</span>
                <DynamicIcon name="ChevronLeft" size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
