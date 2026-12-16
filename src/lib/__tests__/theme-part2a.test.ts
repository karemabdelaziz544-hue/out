import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

const PART_2A_FILES = [
  "src/app/error.tsx",
  "src/app/not-found.tsx",
  "src/app/track/page.tsx",
  "src/app/(dashboard)/profile/page.tsx",
  "src/components/dashboard/admin-dashboard-view.tsx",
  "src/components/dashboard/customer-dashboard-view.tsx",
  "src/components/company/company-form.tsx",
  "src/components/company/company-status-banner.tsx",
  "src/components/company/company-documents-section.tsx",
  "src/components/company/company-document-upload-modal.tsx",
  "src/components/company/company-document-preview-modal.tsx",
  "src/components/company-documents/admin-company-document-modal.tsx",
  "src/components/company-documents/company-documents-admin-table.tsx",
  "src/components/company-documents/company-documents-stats.tsx",
  "src/components/customers/customer-company-card.tsx",
  "src/components/customers/customer-company-documents-section.tsx",
  "src/components/customers/status-toggle-modal.tsx",
  "src/components/documents/admin-document-modal.tsx",
  "src/components/documents/customer-document-modal.tsx",
  "src/components/documents/customer-documents-section.tsx",
  "src/components/documents/document-upload-modal.tsx",
  "src/components/documents/documents-table.tsx",
  "src/components/documents/my-documents-table.tsx",
  "src/components/notifications/notifications-view.tsx",
  "src/components/settings/settings-view.tsx",
  "src/components/tasks/task-detail-modal.tsx",
  "src/components/tasks/tasks-dashboard-view.tsx",
  "src/components/tasks/tasks-filters.tsx",
  "src/components/tasks/tasks-kpi-cards.tsx",
  "src/components/tasks/tasks-mobile-list.tsx",
  "src/components/tasks/tasks-table.tsx",
  "src/components/tracking/tracking-map.tsx",
  "src/components/whatsapp/intake-queue-table.tsx",
] as const;

const DISALLOWED_COLOR_PATTERN =
  /#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|--color-gray-|--color-black\b|--color-white\b|--color-yellow-light\b|--color-yellow-dark\b|var\(--foreground\)|var\(--muted-foreground\)|var\(--border\)|var\(--background\)|var\(--card-bg|var\(--muted-bg/;

const THEME_TOKENS = [
  "--color-surface-subtle:",
  "--color-backdrop:",
  "--color-accent-subtle:",
  "--color-accent-tint:",
  "--color-accent-border:",
  "--color-accent-ink:",
  "--color-sidebar-bg:",
  "--color-sidebar-surface:",
  "--color-sidebar-hover:",
  "--color-sidebar-border:",
  "--color-sidebar-text:",
  "--color-sidebar-text-muted:",
  "--color-modal-header-bg:",
  "--color-modal-header-text:",
  "--color-modal-header-border:",
  "--color-success:",
  "--color-success-bg:",
  "--color-success-border:",
  "--color-warning:",
  "--color-warning-bg:",
  "--color-warning-border:",
  "--color-danger:",
  "--color-danger-bg:",
  "--color-danger-border:",
  "--color-info:",
  "--color-info-bg:",
  "--color-info-border:",
  "--color-purple:",
  "--color-purple-bg:",
  "--color-purple-border:",
  "--color-orange:",
  "--color-orange-bg:",
  "--color-orange-border:",
] as const;

describe("Theme Token Migration (Part 2a — Non-Shipment Screens)", () => {
  it("contains zero hardcoded hex, rgb/rgba, raw gray, or undefined legacy variables across all 33 Part 2a files", () => {
    for (const relPath of PART_2A_FILES) {
      const content = readRepoFile(relPath);
      const lines = content.split("\n");
      lines.forEach((line, index) => {
        const match = DISALLOWED_COLOR_PATTERN.exec(line);
        assert.equal(
          match,
          null,
          `${relPath}:${index + 1} contains disallowed color literal/var: ${match?.[0]} -> ${line.trim()}`,
        );
      });
    }
  });

  it("defines every semantic and state token in :root, html[data-theme='dark'], and OS prefers-color-scheme: dark", () => {
    const css = readRepoFile("src/styles/globals.css");

    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    const darkMatch = css.match(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);
    const mediaMatch = css.match(
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*html:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\n  \}\n\}/,
    );

    assert.ok(rootMatch, "Missing :root token block");
    assert.ok(darkMatch, "Missing html[data-theme='dark'] token block");
    assert.ok(mediaMatch, "Missing prefers-color-scheme: dark token block");

    const rootBlock = rootMatch[1];
    const darkBlock = darkMatch[1];
    const mediaBlock = mediaMatch[1];

    // Yellow brand accent stays #f5c500 in light and dark
    assert.match(rootBlock, /--color-yellow:\s*#f5c500;/);
    assert.match(rootBlock, /--color-accent:\s*var\(--color-yellow\);/);
    assert.match(darkBlock, /--color-accent:\s*#f5c500;/);
    assert.match(mediaBlock, /--color-accent:\s*#f5c500;/);

    for (const token of THEME_TOKENS) {
      assert.ok(rootBlock.includes(token), `:root missing ${token}`);
      assert.ok(darkBlock.includes(token), `dark block missing ${token}`);
      assert.ok(mediaBlock.includes(token), `prefers-color-scheme block missing ${token}`);
    }
  });

  it("preserves both -webkit-backdrop-filter and backdrop-filter declarations on .modal-overlay", () => {
    const css = readRepoFile("src/styles/globals.css");
    const overlayMatch = css.match(/\.modal-overlay\s*\{([\s\S]*?)\}/);
    assert.ok(overlayMatch, "Missing .modal-overlay rule");
    assert.match(overlayMatch[1], /-webkit-backdrop-filter:\s*blur\(8px\);/);
    assert.match(overlayMatch[1], /\n\s*backdrop-filter:\s*blur\(8px\);/);
  });

  it("configures dark-mode tile layer and theme hook in TrackingMap", () => {
    const mapSrc = readRepoFile("src/components/tracking/tracking-map.tsx");
    assert.match(mapSrc, /useTheme/);
    assert.match(mapSrc, /dark_all/);
    assert.match(mapSrc, /tracking-map-marker/);
    assert.match(mapSrc, /tracking-map-popup/);
  });
});
