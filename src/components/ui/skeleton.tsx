/**
 * Skeleton Components — Standard Loading States
 *
 * Reusable layout skeletons for OUT platform using design tokens from globals.css.
 */

import { type HTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { RouteLoadingSignal } from "@/components/ui/navigation-progress";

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

export function DashboardSkeleton({ signalLoading = true }: { signalLoading?: boolean } = {}) {
  return (
    <div className="dashboard-content ship-stack ship-stack--lg" aria-busy="true" aria-hidden="true">
      {signalLoading && <RouteLoadingSignal />}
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
    <div className="dashboard-content ship-page" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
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
      <RouteLoadingSignal />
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

export function AppShellDashboardSkeleton({ signalLoading = true }: { signalLoading?: boolean } = {}) {
  return (
    <div className="app-shell" aria-busy="true" aria-label="جاري تحميل لوحة التحكم">
      {signalLoading && <RouteLoadingSignal />}
      <aside className="app-sidebar app-sidebar--desktop app-shell-skel__sidebar" aria-hidden="true">
        <div className="app-shell-skel__brand">
          <Skeleton width="36px" height="36px" className="app-shell-skel__round" />
          <Skeleton width="90px" height="18px" />
        </div>
        <div className="skeleton-stack">
          {Array.from({ length: 7 }).map((_, i) => (
            <Skeleton key={i} height="38px" />
          ))}
        </div>
      </aside>
      <div className="app-shell__body">
        <header className="app-header app-shell-skel__header" aria-hidden="true">
          <Skeleton width="160px" height="22px" />
          <div className="ship-row">
            <Skeleton width="36px" height="36px" className="app-shell-skel__round" />
            <Skeleton width="36px" height="36px" className="app-shell-skel__round" />
            <Skeleton width="110px" height="36px" />
          </div>
        </header>
        <main className="app-shell__content">
          <div className="app-shell__container">
            <DashboardSkeleton signalLoading={false} />
          </div>
        </main>
      </div>
    </div>
  );
}

export function AuthPageSkeleton() {
  return (
    <div className="auth-skel" aria-busy="true" aria-label="جاري تحميل الصفحة">
      <RouteLoadingSignal />
      <div className="auth-skel__card">
        <Skeleton width="72px" height="28px" className="auth-skel__center" />
        <Skeleton width="180px" height="26px" className="auth-skel__center" />
        <Skeleton width="240px" height="16px" className="auth-skel__center" />
        <div className="skeleton-stack">
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton height="44px" />
        </div>
      </div>
    </div>
  );
}

export function ListPageSkeleton({
  statsCount = 3,
  cols = 5,
  rows = 6,
}: {
  statsCount?: number;
  cols?: number;
  rows?: number;
}) {
  return (
    <div className="dashboard-content ship-stack ship-stack--md" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--xs">
            <Skeleton width="200px" height="26px" />
            <Skeleton width="300px" height="16px" />
          </div>
          <Skeleton className="skeleton--button" />
        </div>
      </div>
      {statsCount > 0 && (
        <div className={statsCount >= 4 ? "ship-grid ship-grid--4" : "ship-grid ship-grid--3"}>
          {Array.from({ length: statsCount }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      )}
      <div className="ship-card">
        <div className="ship-row ship-row--wrap">
          <Skeleton width="320px" height="40px" />
          <Skeleton width="180px" height="40px" />
        </div>
      </div>
      <TableSkeleton rows={rows} cols={cols} />
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="dashboard-content ship-page" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--xs ship-grow">
            <Skeleton width="220px" height="26px" />
            <Skeleton width="320px" height="16px" />
          </div>
          <Skeleton className="skeleton--button" />
        </div>
      </div>
      <div className="ship-grid ship-grid--2">
        <CardSkeleton height="160px" />
        <CardSkeleton height="160px" />
      </div>
      <TableSkeleton rows={5} cols={4} />
    </div>
  );
}

export function CalculatorPageSkeleton() {
  return (
    <div className="dashboard-content ship-page" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="ship-card">
        <Skeleton width="220px" height="26px" />
        <Skeleton width="340px" height="16px" />
      </div>
      <div className="ship-grid ship-grid--2">
        <div className="ship-card skeleton-stack">
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
          <Skeleton className="skeleton--field" />
        </div>
        <div className="ship-card skeleton-stack">
          <Skeleton className="skeleton--title" />
          <Skeleton className="skeleton--row" />
          <Skeleton className="skeleton--row" />
          <Skeleton className="skeleton--row" />
          <Skeleton className="skeleton--card" />
        </div>
      </div>
    </div>
  );
}

export function SettingsPageSkeleton() {
  return (
    <div className="dashboard-content ship-page ship-page--narrow" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="ship-card">
        <div className="ship-row ship-row--between ship-row--wrap">
          <div className="ship-stack ship-stack--xs">
            <Skeleton width="180px" height="26px" />
            <Skeleton width="300px" height="16px" />
          </div>
          <Skeleton className="skeleton--button" />
        </div>
      </div>
      <div className="ship-card skeleton-stack">
        <Skeleton width="200px" height="20px" />
        <Skeleton className="skeleton--row" />
        <Skeleton className="skeleton--row" />
        <Skeleton className="skeleton--row" />
        <Skeleton className="skeleton--row" />
        <Skeleton className="skeleton--button" />
      </div>
      <CardSkeleton height="150px" />
    </div>
  );
}

export function ProfilePageSkeleton() {
  return (
    <div className="dashboard-content ship-page ship-page--narrow" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="ship-card">
        <div className="ship-row ship-row--wrap">
          <Skeleton width="64px" height="64px" className="app-shell-skel__round" />
          <div className="ship-stack ship-stack--xs ship-grow">
            <Skeleton width="200px" height="26px" />
            <Skeleton width="240px" height="16px" />
          </div>
        </div>
      </div>
      <div className="ship-grid ship-grid--2">
        <CardSkeleton height="150px" />
        <CardSkeleton height="150px" />
      </div>
    </div>
  );
}

export function TrackPageSkeleton() {
  return (
    <div className="track-skel" aria-busy="true" aria-label="جاري تحميل صفحة التتبع">
      <RouteLoadingSignal />
      <div className="ship-card skeleton-stack">
        <Skeleton width="160px" height="24px" className="auth-skel__center" />
        <Skeleton width="320px" height="32px" className="auth-skel__center" />
        <Skeleton width="100%" height="48px" />
      </div>
      <div className="ship-grid ship-grid--3">
        <CardSkeleton height="140px" />
        <CardSkeleton height="140px" />
        <CardSkeleton height="140px" />
      </div>
    </div>
  );
}

export function PublicPageSkeleton({ signalLoading = true }: { signalLoading?: boolean }) {
  return (
    <div className="landing-page public-skel" aria-busy="true" aria-label="جاري تحميل الصفحة">
      {signalLoading && <RouteLoadingSignal />}
      <div className="public-skel__header" aria-hidden="true">
        <Skeleton width="56px" height="56px" className="app-shell-skel__round" />
        <div className="public-skel__nav">
          <Skeleton width="64px" height="14px" />
          <Skeleton width="64px" height="14px" />
          <Skeleton width="84px" height="14px" />
          <Skeleton width="56px" height="14px" />
        </div>
        <div className="public-skel__actions">
          <Skeleton width="92px" height="36px" className="public-skel__pill" />
          <Skeleton width="38px" height="38px" className="app-shell-skel__round" />
        </div>
      </div>

      <div className="landing-band public-skel__hero" aria-hidden="true">
        <div className="landing-container public-skel__hero-inner">
          <Skeleton width="150px" height="28px" className="public-skel__pill public-skel__on-dark" />
          <Skeleton width="min(620px, 88%)" height="44px" className="public-skel__on-dark" />
          <Skeleton width="min(460px, 76%)" height="20px" className="public-skel__on-dark" />
        </div>
      </div>

      <div className="landing-container public-skel__content" aria-hidden="true">
        <div className="public-skel__grid">
          <div className="public-skel__card">
            <div className="public-skel__card-head">
              <Skeleton width="44px" height="44px" />
              <Skeleton width="55%" height="22px" />
            </div>
            <Skeleton width="100%" height="14px" />
            <Skeleton width="85%" height="14px" />
            <Skeleton width="110px" height="34px" className="public-skel__pill" />
          </div>
          <div className="public-skel__card">
            <div className="public-skel__card-head">
              <Skeleton width="44px" height="44px" />
              <Skeleton width="55%" height="22px" />
            </div>
            <Skeleton width="100%" height="14px" />
            <Skeleton width="85%" height="14px" />
            <Skeleton width="110px" height="34px" className="public-skel__pill" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function CenteredCardSkeleton() {
  return (
    <div className="auth-skel" aria-busy="true" aria-hidden="true">
      <RouteLoadingSignal />
      <div className="auth-skel__card skeleton-stack">
        <Skeleton width="56px" height="56px" className="auth-skel__center app-shell-skel__round" />
        <Skeleton width="200px" height="26px" className="auth-skel__center" />
        <Skeleton width="260px" height="16px" className="auth-skel__center" />
        <Skeleton width="140px" height="40px" className="auth-skel__center" />
      </div>
    </div>
  );
}
