"use client";

import React, { useEffect, useRef, useState } from "react";
import { Button, StageSectionSkeleton } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { scrollStepperItemIntoCenter } from "@/components/shipments/stepper-scroll";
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

type StationVisualState = "completed" | "warning" | "current" | "upcoming";

function getShortStationTitle(title: string): string {
  return title.replace(/^\d{2}\s*[—–-]\s*/, "").trim() || title;
}

function resolveStationVisuals(st: CustomerJourneyStation, journeyIsCompleted: boolean) {
  const isCompleted = st.isCompleted || journeyIsCompleted;
  const isCurrent = !journeyIsCompleted && st.isCurrent;
  const isActionRequired = !journeyIsCompleted && st.isActionRequired;

  let state: StationVisualState = "upcoming";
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
  }

  return {
    state,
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
  const [activeStationNumber, setActiveStationNumber] =
    useState<CustomerStationNumber | null>(null);
  const [prevSelectedStationNumber, setPrevSelectedStationNumber] =
    useState<CustomerStationNumber | null>(selectedStationNumber ?? null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Map<CustomerStationNumber, HTMLLIElement | null>>(new Map());

  if ((selectedStationNumber ?? null) !== prevSelectedStationNumber) {
    setPrevSelectedStationNumber(selectedStationNumber ?? null);
    if (selectedStationNumber) {
      setActiveStationNumber(selectedStationNumber);
    }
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
    : stations.find((s) => s.isCurrent)?.number ||
      stations.find((s) => s.number === journey.currentStationNumber)?.number ||
      stations[0]?.number;

  const activePanelNumber =
    activeStationNumber || selectedStationNumber || defaultStationNumber;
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

    raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        align(isInitial);
      });
    });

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

  const panelStation =
    stations.find((s) => s.number === activePanelNumber) || stations[0];
  const panelVisuals = panelStation
    ? resolveStationVisuals(panelStation, journeyIsCompleted)
    : null;

  const panelModifierClass =
    panelVisuals?.state === "warning"
      ? "ship-stepper__panel--warning"
      : panelVisuals?.state === "current"
      ? "ship-stepper__panel--current"
      : panelVisuals?.state === "completed"
      ? "ship-stepper__panel--completed"
      : "";

  const groupingLabel =
    panelStation && panelStation.underlyingStageNumbers.length > 1
      ? panelStation.number === "06"
        ? `تشمل (${panelStation.underlyingStageNumbers.length}) مراحل (التثمين والتسوية المالية)`
        : `تشمل (${panelStation.underlyingStageNumbers.length}) مراحل`
      : "محطة تشغيلية";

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

      {/* ── Clickable Horizontal 7-Station Stepper + Inline Detail Panel ── */}
      <div className="ship-stepper" role="region" aria-label="محطات الشحنة">
        <div className="ship-stepper__scroll" ref={scrollContainerRef}>
          <ol className="ship-stepper__track ship-stepper__track--7">
            {stations.map((st, idx) => {
              const visuals = resolveStationVisuals(st, journeyIsCompleted);
              const isSelected = activePanelNumber === st.number;
              const isConnectorFilled =
                journeyIsCompleted ||
                visuals.isCompleted ||
                (currentStationIndex > idx && currentStationIndex !== -1);

              const markerModifier =
                visuals.state === "completed"
                  ? "ship-stepper__marker--completed"
                  : visuals.state === "warning"
                  ? `ship-stepper__marker--warning${
                      visuals.isCurrent ? " ship-stepper__marker--current-ring" : ""
                    }`
                  : visuals.state === "current"
                  ? "ship-stepper__marker--current"
                  : "ship-stepper__marker--pending";

              const labelModifier =
                visuals.state === "current"
                  ? "ship-stepper__label--current"
                  : visuals.state === "warning"
                  ? "ship-stepper__label--action"
                  : visuals.state === "completed"
                  ? "ship-stepper__label--completed"
                  : "";

              const stepClasses = [
                "ship-stepper__step",
                isSelected ? "ship-stepper__step--selected" : "",
              ]
                .filter(Boolean)
                .join(" ");

              return (
                <li
                  key={st.key}
                  className="ship-stepper__item"
                  ref={(el) => {
                    itemRefs.current.set(st.number, el);
                  }}
                >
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
                    onClick={() => setActiveStationNumber(st.number)}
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
                      ) : (
                        <span className="ship-ltr">{st.number}</span>
                      )}
                    </span>

                    <span className="ship-stepper__text">
                      <span className="ship-stepper__step-head">
                        <span className="ship-stepper__num ship-ltr">{st.number}</span>
                        <span className={`ship-stepper__label ${labelModifier}`}>
                          {getShortStationTitle(st.title)}
                        </span>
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
        </div>

        {/* ── Expanded Inline Detail Panel for Selected Station ── */}
        {panelStation && panelVisuals && (
          <div
            className={`ship-stepper__panel ${panelModifierClass}`}
            aria-live="polite"
            data-station-panel={panelStation.number}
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

            {!panelVisuals.isCompleted && panelStation.customerActionRequired && (
              <div className="ship-box ship-box--warning ship-row ship-row--sm">
                <DynamicIcon name="AlertTriangle" size={16} />
                <span>{panelStation.customerActionRequired}</span>
              </div>
            )}

            <div className="ship-stepper__panel-footer">
              <span className="ship-muted">{groupingLabel}</span>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onSelectStation(panelStation)}
              >
                <span>
                  {panelVisuals.isActionRequired
                    ? "إكمال الإجراء المطلوب"
                    : "عرض التفاصيل"}
                </span>
                <DynamicIcon name="ChevronLeft" size={14} />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
