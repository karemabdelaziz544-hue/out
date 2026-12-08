"use client";

import React from "react";
import { Button, Modal } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import type { CustomerCustomsStage } from "@/types";

interface CustomerStageModalProps {
  isOpen: boolean;
  onClose: () => void;
  stage: CustomerCustomsStage | null;
  isLoading?: boolean;
  onActionClick?: (tab: "documents" | "pricing" | "specs") => void;
}

export function CustomerStageModal({
  isOpen,
  onClose,
  stage,
  isLoading = false,
  onActionClick,
}: CustomerStageModalProps) {
  if (!isOpen || (!stage && !isLoading)) return null;

  const statusLabel = stage
    ? stage.status === "completed"
      ? "مكتملة ومعتمدة ✓"
      : stage.isWaitingForCustomer
      ? "بانتظار إجراء منك"
      : stage.isCurrentActive
      ? "قيد التنفيذ حالياً"
      : "مرحلة قادمة"
    : "";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="md"
      isLoading={isLoading || !stage}
      badge={stage ? String(stage.order).padStart(2, "0") : undefined}
      title={stage?.title || "تفاصيل المرحلة"}
      subtitle={
        stage?.regulatoryAuthority ? (
          <span>الجهة: {stage.regulatoryAuthority}</span>
        ) : undefined
      }
      footer={
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          إغلاق
        </Button>
      }
    >
      {stage ? (
        <div className="ship-stack ship-stack--md">
          <div className="ship-box">
            <div className="ship-row ship-row--between ship-row--wrap">
              <div className="ship-row ship-row--sm ship-row--wrap">
                <span
                  className={
                    stage.status === "completed"
                      ? "ship-badge ship-badge--dark"
                      : stage.isWaitingForCustomer || stage.isCurrentActive
                      ? "ship-badge ship-badge--accent"
                      : "ship-badge"
                  }
                >
                  {statusLabel}
                </span>

                {stage.regulatoryAuthority && (
                  <span className="ship-muted">الجهة: {stage.regulatoryAuthority}</span>
                )}
              </div>

              {stage.completedAt && (
                <span className="ship-badge ship-badge--outline">
                  تاريخ الإنجاز: {formatDateAr(stage.completedAt)}
                </span>
              )}
            </div>
          </div>

          <div className="ship-stack ship-stack--xs">
            <h3 className="ship-label">ماذا يحدث في هذه المرحلة؟</h3>
            <p className="ship-section-subtitle">{stage.customerDescription}</p>
          </div>

          {stage.approvedPublicReference && (
            <div className="ship-alert ship-alert--accent">
              <DynamicIcon name="CheckCircle" size={18} />
              <div>
                <strong>البيان المعتمد للمرحلة: </strong>
                <strong className="ship-ltr">{stage.approvedPublicReference}</strong>
              </div>
            </div>
          )}

          {stage.isWaitingForCustomer && stage.customerActionRequired && (
            <div className="ship-card ship-card--accent ship-card--compact">
              <div className="ship-row ship-row--sm">
                <DynamicIcon name="AlertCircle" size={16} />
                <strong>الإجراء المطلوب منك حالياً:</strong>
              </div>
              <p className="ship-section-subtitle">{stage.customerActionRequired}</p>

              {onActionClick && (
                <div className="ship-row ship-row--end">
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      onClose();
                      if (stage.key === "stage_2_pricing") {
                        onActionClick("pricing");
                      } else {
                        onActionClick("documents");
                      }
                    }}
                  >
                    تنفيذ الإجراء المطلوب الآن
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </Modal>
  );
}
