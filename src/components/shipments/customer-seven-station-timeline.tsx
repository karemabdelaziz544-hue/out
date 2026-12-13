"use client";

import React, { useState } from "react";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import type {
  CustomerJourneyStation,
  CustomerSevenStationJourney,
  CustomerStationNumber,
} from "@/types/journey";

interface CustomerSevenStationTimelineProps {
  journey: CustomerSevenStationJourney;
  onSelectStation: (station: CustomerJourneyStation) => void;
  selectedStationNumber?: CustomerStationNumber | null;
  isLoading?: boolean;
}

function resolveStationVisuals(st: CustomerJourneyStation, journeyIsCompleted: boolean) {
  const isCompleted = st.isCompleted || journeyIsCompleted;
  const isCurrent = !journeyIsCompleted && st.isCurrent;
  const isActionRequired = !journeyIsCompleted && st.isActionRequired;

  let statusBadgeClass = "ship-badge";
  let statusIcon = "Clock";

  if (isCompleted) {
    statusBadgeClass = "ship-badge ship-badge--dark";
    statusIcon = "Check";
  } else if (isCurrent) {
    statusBadgeClass = "ship-badge ship-badge--accent";
    statusIcon = "RotateCw";
  } else if (isActionRequired) {
    statusBadgeClass = "ship-badge ship-badge--accent-soft";
    statusIcon = "AlertCircle";
  }

  return {
    isCompleted,
    isCurrent,
    isActionRequired,
    statusBadgeClass,
    statusIcon,
  };
}

export function CustomerSevenStationTimeline({
  journey,
  onSelectStation,
  selectedStationNumber,
  isLoading = false,
}: CustomerSevenStationTimelineProps) {
  const [expandedStationNumber, setExpandedStationNumber] =
    useState<CustomerStationNumber | null>(null);

  if (isLoading) {
    return <StageSectionSkeleton rows={3} />;
  }

  const {
    stations,
    completedCount,
    totalCount,
    progressPercentage,
    isCompleted: journeyIsCompleted,
  } = journey;

  const currentStationIndex = stations.findIndex((s) => s.isCurrent);
  const defaultStationNumber = journeyIsCompleted
    ? stations[stations.length - 1]?.number
    : stations.find((s) => s.isCurrent)?.number || stations[0]?.number;

  const activePanelNumber =
    selectedStationNumber || expandedStationNumber || defaultStationNumber;
  const panelStation =
    stations.find((s) => s.number === activePanelNumber) || stations[0];
  const panelVisuals = panelStation
    ? resolveStationVisuals(panelStation, journeyIsCompleted)
    : null;

  const panelModifierClass =
    panelStation && panelVisuals
      ? selectedStationNumber === panelStation.number
        ? "ship-stepper__panel--selected"
        : panelVisuals.isCurrent
        ? "ship-stepper__panel--current"
        : panelVisuals.isActionRequired
        ? "ship-stepper__panel--action"
        : panelVisuals.isCompleted
        ? "ship-stepper__panel--completed"
        : ""
      : "";

  return (
    <div className="ship-stack ship-stack--lg" dir="rtl">
      {/* ── Progress Header ── */}
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-row ship-grow">
            <div className="ship-icon-box ship-icon-box--lg ship-icon-box--dark">
              <strong className="ship-ltr">7</strong>
            </div>
            <div className="ship-stack ship-stack--xs ship-grow">
              <h3 className="ship-section-title">
                مسار متابعة الشحنة — محطات الإنجاز السبع
              </h3>
              <p className="ship-section-subtitle">
                {journeyIsCompleted
                  ? "اكتملت جميع المحطات بنجاح ✓"
                  : "متابعة مبسطة وشاملة لرحلة تخليص شحنتك الجمركية من الاستقبال وحتى الاستلام النهائي"}
              </p>
            </div>
          </div>

          <div className="ship-progress-summary">
            <div className="ship-stack ship-stack--xs">
              <span className="ship-muted">الإنجاز الكلي</span>
              <strong>
                {completedCount} من {totalCount} محطات (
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

      {/* ── Clickable 7-Station Stepper + Inline Detail Panel ── */}
      <div className="ship-stepper" role="region" aria-label="محطات الشحنة">
        <ol className="ship-stepper__track ship-stepper__track--7">
          {stations.map((st, idx) => {
            const visuals = resolveStationVisuals(st, journeyIsCompleted);
            const isSelected = activePanelNumber === st.number;
            const isConnectorFilled =
              journeyIsCompleted ||
              visuals.isCompleted ||
              (currentStationIndex > idx && currentStationIndex !== -1);

            const markerModifier = visuals.isCompleted
              ? "ship-stepper__marker--completed"
              : visuals.isCurrent
              ? "ship-stepper__marker--current"
              : visuals.isActionRequired
              ? "ship-stepper__marker--action"
              : "ship-stepper__marker--pending";

            const labelModifier = visuals.isCurrent
              ? "ship-stepper__label--current"
              : visuals.isActionRequired
              ? "ship-stepper__label--action"
              : visuals.isCompleted
              ? "ship-stepper__label--completed"
              : "";

            const stepClasses = [
              "ship-stepper__step",
              isSelected ? "ship-stepper__step--selected" : "",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <li key={st.key} className="ship-stepper__item">
                {idx < stations.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={
                      isConnectorFilled
                        ? "ship-stepper__connector ship-stepper__connector--filled"
                        : "ship-stepper__connector"
                    }
                  />
                )}

                <Button
                  type="button"
                  variant="ghost"
                  className={stepClasses}
                  title={st.title}
                  aria-current={visuals.isCurrent ? "step" : undefined}
                  aria-expanded={isSelected}
                  onClick={() => {
                    setExpandedStationNumber(st.number);
                    onSelectStation(st);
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
                    ) : (
                      <span className="ship-ltr">{st.number}</span>
                    )}
                  </span>

                  <span className="ship-stepper__text">
                    <span className={`ship-stepper__label ${labelModifier}`}>
                      {st.title}
                    </span>

                    <span className={`${visuals.statusBadgeClass} ship-stepper__status`}>
                      <DynamicIcon name={visuals.statusIcon} size={12} />
                      <span className="truncate">{st.statusLabel}</span>
                    </span>
                  </span>
                </Button>
              </li>
            );
          })}
        </ol>

        {/* ── Expanded Inline Detail Panel for Selected Station ── */}
        {panelStation && panelVisuals && (
          <div
            className={`ship-stepper__panel ${panelModifierClass}`}
            aria-live="polite"
          >
            <div className="ship-row ship-row--between ship-row--wrap">
              <div className="ship-row ship-row--sm ship-grow">
                <span
                  className={
                    panelVisuals.isCompleted || panelVisuals.isCurrent
                      ? "ship-icon-box ship-icon-box--dark"
                      : "ship-icon-box"
                  }
                >
                  <span className="ship-ltr">{panelStation.number}</span>
                </span>
                <h4 className="ship-label">{panelStation.title}</h4>
              </div>

              <span className={panelVisuals.statusBadgeClass}>
                <DynamicIcon name={panelVisuals.statusIcon} size={12} />
                <span>{panelStation.statusLabel}</span>
              </span>
            </div>

            <p className="ship-section-subtitle">{panelStation.customerDescription}</p>

            {panelStation.metaInfo && (
              <div className="ship-box ship-box--white">
                <span className="ship-muted">{panelStation.metaInfo}</span>
              </div>
            )}

            <div className="ship-stepper__panel-footer">
              <span className="ship-muted">
                {panelStation.underlyingStageNumbers.length > 1
                  ? `تشمل (${panelStation.underlyingStageNumbers.length}) مراحل`
                  : "المرحلة التشغيلية"}
              </span>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onSelectStation(panelStation)}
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
