/**
 * Skeleton Components — Standard Loading States
 *
 * Reusable layout skeletons for OUT platform using design tokens from globals.css.
 */

import { type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  width?: string | number;
  height?: string | number;
}

export function Skeleton({ className, width, height, style, ...props }: SkeletonProps) {
  return (
    <div
      className={cn("skeleton", className)}
      aria-hidden="true"
      style={{
        ...(width !== undefined ? { width } : {}),
        ...(height !== undefined ? { height } : {}),
        ...style,
      }}
      {...props}
    />
  );
}

export function SkeletonText({ lines = 3 }: { lines?: number }) {
  return (
    <div className="skeleton-text" aria-hidden="true">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} className={i === lines - 1 ? "skeleton-text__last" : ""} />
      ))}
    </div>
  );
}

export function CardSkeleton({ height }: { height?: string }) {
  return (
    <div
      className="ship-card ship-card--compact"
      style={height ? { minHeight: height } : undefined}
      aria-hidden="true"
    >
      <Skeleton className="skeleton--title" />
      <Skeleton className="skeleton--subtitle" />
      <Skeleton className="skeleton--line" />
    </div>
  );
}

export function ModalBodySkeleton() {
  return (
    <div className="skeleton-stack" aria-hidden="true">
      <div className="ship-box">
        <Skeleton className="skeleton--title" />
        <Skeleton className="skeleton--subtitle" />
      </div>
      <div className="skeleton-grid">
        <Skeleton className="skeleton--field" />
        <Skeleton className="skeleton--field" />
      </div>
      <Skeleton className="skeleton--row" />
      <Skeleton className="skeleton--row" />
      <div className="ship-row ship-row--end">
        <Skeleton className="skeleton--button" />
      </div>
    </div>
  );
}

export function StageSectionSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="ship-card" aria-busy="true" aria-hidden="true">
      <div className="ship-row ship-row--between">
        <Skeleton className="skeleton--title" />
        <Skeleton className="skeleton--badge" />
      </div>
      <div className="skeleton-grid">
        <Skeleton className="skeleton--card" />
        <Skeleton className="skeleton--card" />
      </div>
      <div className="skeleton-stack">
        {Array.from({ length: rows }).map((_, i) => (
          <Skeleton key={i} className="skeleton--row" />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="ship-card" aria-hidden="true">
      <div className="ship-row">
        {Array.from({ length: cols }).map((_, i) => (
          <Skeleton key={i} className="skeleton--line ship-grow" />
        ))}
      </div>
      <hr className="ship-divider" />
      <div className="skeleton-stack">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="ship-row">
            {Array.from({ length: cols }).map((_, c) => (
              <Skeleton key={c} className="skeleton--line ship-grow" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="dashboard-content ship-stack ship-stack--lg" aria-hidden="true">
      <div className="ship-card">
        <Skeleton className="skeleton--badge" />
        <Skeleton className="skeleton--title" />
        <Skeleton className="skeleton--subtitle" />
      </div>

      <div className="ship-grid ship-grid--4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>

      <TableSkeleton rows={4} cols={5} />
    </div>
  );
}

export function ShipmentDetailsSkeleton() {
  return (
    <div className="dashboard-content ship-page" aria-hidden="true">
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--sm ship-grow">
            <Skeleton className="skeleton--title" />
            <Skeleton className="skeleton--subtitle" />
          </div>
          <Skeleton className="skeleton--button" />
        </div>
        <div className="ship-grid ship-grid--4">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>

      <StageSectionSkeleton rows={4} />
    </div>
  );
}

export function ShipmentFormSkeleton() {
  return (
    <div className="dashboard-content ship-page" aria-busy="true" aria-hidden="true">
      <div className="ship-card">
        <Skeleton className="skeleton--title" />
        <Skeleton className="skeleton--subtitle" />
      </div>
      <div className="ship-card">
        <div className="ship-grid ship-grid--2">
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
        </div>
        <Skeleton className="skeleton--card" />
        <div className="ship-row ship-row--end">
          <Skeleton className="skeleton--button" />
          <Skeleton className="skeleton--button" />
        </div>
      </div>
    </div>
  );
}
