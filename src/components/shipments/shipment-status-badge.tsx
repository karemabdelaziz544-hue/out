"use client";

import React from "react";
import type { ShipmentStatus } from "@/types";
import { SHIPMENT_STATUS_LABELS } from "@/types";
import { DynamicIcon } from "@/components/ui/icon";

interface ShipmentStatusBadgeProps {
  status: ShipmentStatus | string;
}

export function ShipmentStatusBadge({ status }: ShipmentStatusBadgeProps) {
  const label = (SHIPMENT_STATUS_LABELS as Record<string, string>)[status] || status;
  const st = String(status);

  let bg = "var(--color-surface-subtle)";
  let color = "var(--color-text-secondary)";
  let dotBg = "var(--color-text-muted)";
  let border = "1px solid var(--color-border)";
  let icon: React.ReactNode = null;

  if (st === "awaiting_pricing") {
    bg = "var(--color-accent-subtle)";
    color = "var(--color-warning)";
    dotBg = "var(--color-accent)";
    border = "1px solid var(--color-accent-border)";
  } else if (st === "price_proposed") {
    bg = "var(--color-info-bg)";
    color = "var(--color-info)";
    dotBg = "var(--color-info)";
    border = "1px solid var(--color-info-border)";
  } else if (st === "negotiation") {
    bg = "var(--color-orange-bg)";
    color = "var(--color-orange)";
    dotBg = "var(--color-orange)";
    border = "1px solid var(--color-orange-border)";
  } else if (st === "price_agreed") {
    bg = "var(--color-accent-subtle)";
    color = "var(--color-text-primary)";
    dotBg = "var(--color-warning)";
    border = "1px solid var(--color-accent-border)";
  } else if (st === "awaiting_invoice_review") {
    bg = "var(--color-warning-bg)";
    color = "var(--color-warning)";
    dotBg = "var(--color-warning)";
    border = "1px solid var(--color-warning-border)";
    icon = <DynamicIcon name="Clock" size={12} />;
  } else if (st === "invoice_revision_required") {
    bg = "var(--color-danger-bg)";
    color = "var(--color-danger)";
    dotBg = "var(--color-danger)";
    border = "1px solid var(--color-danger-border)";
    icon = <DynamicIcon name="AlertTriangle" size={12} />;
  } else if (st === "invoice_approved") {
    bg = "var(--color-success-bg)";
    color = "var(--color-success)";
    dotBg = "var(--color-success)";
    border = "1px solid var(--color-success-border)";
    icon = <DynamicIcon name="CheckCircle" size={12} />;
  } else if (st === "acid_processing") {
    bg = "var(--color-purple-bg)";
    color = "var(--color-purple)";
    dotBg = "var(--color-purple)";
    border = "1px solid var(--color-purple-border)";
    icon = <DynamicIcon name="Loader" size={12} />;
  } else if (st === "acid_issued") {
    bg = "var(--color-success-bg)";
    color = "var(--color-success)";
    dotBg = "var(--color-success)";
    border = "1px solid var(--color-success-border)";
    icon = <DynamicIcon name="CheckCircle" size={12} />;
  } else if (st === "awaiting_shipment_documents") {
    bg = "var(--color-warning-bg)";
    color = "var(--color-warning)";
    dotBg = "var(--color-warning)";
    border = "1px solid var(--color-warning-border)";
    icon = <DynamicIcon name="FileText" size={12} />;
  } else if (st === "documents_completed") {
    bg = "var(--color-success-bg)";
    color = "var(--color-success)";
    dotBg = "var(--color-success)";
    border = "1px solid var(--color-success-border)";
    icon = <DynamicIcon name="CheckCircle" size={12} />;
  } else if (st === "ready_for_external_stage") {
    bg = "var(--color-success-bg)";
    color = "var(--color-success)";
    dotBg = "var(--color-success)";
    border = "1px solid var(--color-success-border)";
    icon = <DynamicIcon name="ExternalLink" size={12} />;
  } else if (st === "customs_cleared") {
    bg = "var(--color-success-bg)";
    color = "var(--color-success)";
    dotBg = "var(--color-success)";
    border = "1px solid var(--color-success-border)";
    icon = <DynamicIcon name="CheckCircle" size={12} />;
  } else if (st === "customs_clearance") {
    bg = "var(--color-accent-subtle)";
    color = "var(--color-text-primary)";
    dotBg = "var(--color-warning)";
    border = "1px solid var(--color-accent-border)";
    icon = <DynamicIcon name="Ship" size={12} />;
  } else if (st === "submitted") {
    bg = "var(--color-surface-subtle)";
    color = "var(--color-text-primary)";
    dotBg = "var(--color-text-primary)";
    border = "1px solid var(--color-border-strong)";
  } else if (st === "cancelled") {
    bg = "var(--color-danger-bg)";
    color = "var(--color-danger)";
    dotBg = "var(--color-danger)";
    border = "1px solid var(--color-danger-border)";
    icon = <DynamicIcon name="XCircle" size={12} />;
  } else if (st === "draft") {
    bg = "var(--color-surface-raised)";
    color = "var(--color-text-muted)";
    dotBg = "var(--color-text-muted)";
    border = "1px dashed var(--color-border-strong)";
  }

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "0.375rem",
        padding: "0.25rem 0.625rem",
        borderRadius: "var(--radius-full)",
        fontSize: "var(--font-size-xs)",
        fontWeight: "var(--font-weight-medium)",
        backgroundColor: bg,
        color: color,
        border: border,
        whiteSpace: "nowrap",
      }}
    >
      {icon || (
        <span
          style={{
            width: "6px",
            height: "6px",
            borderRadius: "50%",
            backgroundColor: dotBg,
            display: "inline-block",
          }}
        />
      )}
      {label}
    </span>
  );
}
