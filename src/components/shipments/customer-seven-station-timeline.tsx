"use client";

import React from "react";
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

export function CustomerSevenStationTimeline({
  journey,
  onSelectStation,
  selectedStationNumber,
  isLoading = false,
}: CustomerSevenStationTimelineProps) {
  if (isLoading) {
    return <StageSectionSkeleton rows={3} />;
  }

  const { stations, completedCount, totalCount, progressPercentage } = journey;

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
                متابعة مبسطة وشاملة لرحلة تخليص شحنتك الجمركية من الاستقبال وحتى الاستلام النهائي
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

      {/* ── 7 Progress Stations Equal-Height Grid ── */}
      <div className="ship-grid ship-grid--7">
        {stations.map((st) => {
          const isSelected = selectedStationNumber === st.number;
          const isCurrent = st.isCurrent;
          const isCompleted = st.isCompleted;
          const isActionRequired = st.isActionRequired;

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

          const cardStateClass = isSelected
            ? "ship-stage-card--selected"
            : isCurrent
            ? "ship-stage-card--current"
            : isCompleted
            ? "ship-stage-card--completed"
            : "";

          return (
            <Button
              key={st.key}
              type="button"
              variant="ghost"
              onClick={() => onSelectStation(st)}
              className={`ship-stage-card ${cardStateClass}`}
              style={{ height: "100%" }}
            >
              {/* Card Top */}
              <div className="ship-row ship-row--between ship-row--sm">
                <span
                  className={
                    isCompleted || isCurrent
                      ? "ship-icon-box ship-icon-box--dark"
                      : "ship-icon-box"
                  }
                >
                  <span className="ship-ltr">{st.number}</span>
                </span>

                <span className={statusBadgeClass}>
                  <DynamicIcon name={statusIcon} size={12} />
                  <span className="truncate">{st.statusLabel}</span>
                </span>
              </div>

              {/* Card Middle */}
              <div className="ship-stack ship-stack--xs ship-grow">
                <h4 className="ship-label">{st.title}</h4>
                <p className="ship-section-subtitle">{st.customerDescription}</p>
              </div>

              {/* Card Bottom */}
              <div className="ship-stage-card__footer">
                {st.metaInfo && (
                  <div className="ship-box ship-box--white">
                    <span className="ship-muted truncate">{st.metaInfo}</span>
                  </div>
                )}

                <div className="ship-row ship-row--between ship-row--sm">
                  <span className="ship-muted">
                    {st.underlyingStageNumbers.length > 1
                      ? `تشمل (${st.underlyingStageNumbers.length}) مراحل`
                      : "المرحلة التشغيلية"}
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
