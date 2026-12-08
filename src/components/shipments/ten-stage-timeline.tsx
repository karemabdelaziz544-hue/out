"use client";

import React from "react";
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

export function TenStageTimeline({
  journey,
  onSelectStage,
  selectedStageNumber,
  isAdmin = false,
  isLoading = false,
}: TenStageTimelineProps) {
  if (isLoading) {
    return <StageSectionSkeleton rows={3} />;
  }

  const { stages, completedCount, applicableCount, progressPercentage } = journey;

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
                مسار التخليص الجمركي القياسي لشحنات OUT من الاستقبال وحتى الإفراج والتسليم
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

      {/* ── 10-Stage Equal-Height Grid ── */}
      <div className="ship-grid ship-grid--5">
        {stages.map((stage) => {
          const isSelected = selectedStageNumber === stage.number;
          const isCurrent = stage.isCurrent;
          const isCompleted = stage.isCompleted;
          const isNotApplicable = !stage.isApplicable;
          const isActionRequired = stage.isActionRequired;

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

          const cardStateClass = isSelected
            ? "ship-stage-card--selected"
            : isCurrent
            ? "ship-stage-card--current"
            : isActionRequired
            ? "ship-stage-card--action"
            : isCompleted
            ? "ship-stage-card--completed"
            : isNotApplicable
            ? "ship-stage-card--muted"
            : "";

          return (
            <Button
              key={stage.key}
              type="button"
              variant="ghost"
              onClick={() => onSelectStage(stage)}
              className={`ship-stage-card ${cardStateClass}`}
              style={{ height: "100%" }}
            >
              {/* Card Top */}
              <div className="ship-row ship-row--between ship-row--sm">
                <div className="ship-row ship-row--sm ship-shrink-0">
                  <span
                    className={
                      isCurrent || isCompleted
                        ? "ship-icon-box ship-icon-box--dark"
                        : isActionRequired
                        ? "ship-icon-box ship-icon-box--accent"
                        : "ship-icon-box"
                    }
                  >
                    <span className="ship-ltr">{stage.number}</span>
                  </span>
                </div>

                <span className={statusBadgeClass}>
                  <DynamicIcon name={statusIcon} size={12} />
                  <span className="truncate">{stage.statusLabel}</span>
                </span>
              </div>

              {/* Card Middle */}
              <div className="ship-stack ship-stack--xs ship-grow">
                <h4 className="ship-label">{stage.title}</h4>
                <p className="ship-section-subtitle">
                  {isAdmin ? stage.shortDescription : stage.customerDescription}
                </p>
              </div>

              {/* Card Bottom */}
              <div className="ship-stage-card__footer">
                {stage.metaInfo && (
                  <div className="ship-box ship-box--white">
                    <span className="ship-muted truncate">{stage.metaInfo}</span>
                  </div>
                )}

                {stage.key === "04_documents" && stage.typeProceduresSubProcess?.isApplicable && (
                  <span className="ship-badge">
                    جهات العرض: {stage.typeProceduresSubProcess.statusLabel}
                  </span>
                )}

                <div className="ship-row ship-row--between ship-row--sm">
                  <span className="ship-muted truncate">
                    {isAdmin ? stage.assignedRoleLabel || "إدارة العمليات" : "تفاصيل المرحلة"}
                  </span>
                  <span className="ship-row ship-row--sm ship-shrink-0">
                    <strong className="ship-label">تفاصيل</strong>
                    <DynamicIcon name="ChevronLeft" size={14} />
                  </span>
                </div>
              </div>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
