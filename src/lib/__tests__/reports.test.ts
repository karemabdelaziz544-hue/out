import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  CANONICAL_STAGE_LIST,
  STALLED_STAGE_DAYS_THRESHOLD,
} from "../reports/constants";
import { buildCsvContent } from "../reports/csv";
import {
  computePresetDateRange,
  getCairoTodayIso,
  PRESET_OPTIONS,
  resolveReportDateRange,
} from "../reports/date-range";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

describe("Reports & Statistics — Rules, Date Presets, CSV & Read-Only Migration", () => {
  it("defines STALLED_STAGE_DAYS_THRESHOLD as 7 and preserves all 10 canonical stages", () => {
    assert.equal(STALLED_STAGE_DAYS_THRESHOLD, 7);
    assert.equal(CANONICAL_STAGE_LIST.length, 10);
    assert.equal(CANONICAL_STAGE_LIST[0].key, "01_intake");
    assert.equal(CANONICAL_STAGE_LIST[9].key, "10_clearance_release");
    assert.deepEqual(
      PRESET_OPTIONS.map((p) => p.label),
      [
        "اليوم",
        "آخر ٧ أيام",
        "آخر ٣٠ يوم",
        "هذا الشهر",
        "الشهر الماضي",
        "هذا العام",
        "مخصص",
      ],
    );
  });

  it("defaults to last 30 days in Africa/Cairo when start and end params are absent", () => {
    const fixedNow = new Date("2026-12-16T12:00:00Z"); // 14:00 Cairo
    const resolved = resolveReportDateRange({}, fixedNow);

    assert.equal(resolved.preset, "last_30_days");
    assert.equal(resolved.start, "2026-11-17");
    assert.equal(resolved.end, "2026-12-16");
    assert.ok(resolved.rangeLabelAr.includes("آخر ٣٠ يوم"));
  });

  it("computes Cairo date accurately across UTC midnight rollover", () => {
    // 22:30 UTC on Dec 16 is 00:30 Dec 17 in Africa/Cairo (UTC+2)
    const afterCairoMidnight = new Date("2026-12-16T22:30:00Z");
    assert.equal(getCairoTodayIso(afterCairoMidnight), "2026-12-17");
  });

  it("computes all named presets including leap-year last_month and this_year", () => {
    const ref = new Date("2024-03-10T10:00:00Z");
    assert.deepEqual(computePresetDateRange("today", ref), {
      start: "2024-03-10",
      end: "2024-03-10",
    });
    assert.deepEqual(computePresetDateRange("last_7_days", ref), {
      start: "2024-03-04",
      end: "2024-03-10",
    });
    assert.deepEqual(computePresetDateRange("last_30_days", ref), {
      start: "2024-02-10",
      end: "2024-03-10",
    });
    assert.deepEqual(computePresetDateRange("this_month", ref), {
      start: "2024-03-01",
      end: "2024-03-10",
    });
    assert.deepEqual(computePresetDateRange("last_month", ref), {
      start: "2024-02-01",
      end: "2024-02-29",
    });
    assert.deepEqual(computePresetDateRange("this_year", ref), {
      start: "2024-01-01",
      end: "2024-03-10",
    });
  });

  it("handles reversed custom dates and preserves custom preset with Arabic range words", () => {
    const fixedNow = new Date("2026-12-16T12:00:00Z");
    const resolved = resolveReportDateRange(
      { preset: "custom", start: "2026-12-10", end: "2026-12-01" },
      fixedNow,
    );

    assert.equal(resolved.preset, "custom");
    assert.equal(resolved.start, "2026-12-01");
    assert.equal(resolved.end, "2026-12-10");
    assert.ok(resolved.rangeLabelAr.includes("فترة مخصصة"));
  });

  it("builds RFC-4180 CSV with UTF-8 BOM, Arabic labels, formula protection, and numeric negatives", () => {
    const csv = buildCsvContent(
      ["العميل", "المبلغ", "ملاحظة"],
      [
        ['شركة "النيل", للاستيراد', -250.5, "=cmd|'/C calc'!A0"],
        ["شركة الأمل", 1200, "سطر 1\nسطر 2"],
      ],
    );

    assert.ok(csv.startsWith("\uFEFF"));
    const lines = csv.slice(1).split("\r\n");
    assert.equal(lines[0], "العميل,المبلغ,ملاحظة");
    assert.equal(lines[1], '"شركة ""النيل"", للاستيراد",-250.5,\'=cmd|\'/C calc\'!A0');
    assert.ok(lines.slice(2).join("\r\n").includes('"سطر 1\nسطر 2"'));
  });

  it("migration 0032 is strictly read-only, guarded for admin/manager, and UI enforces noValidate + role guard", () => {
    const sql = readRepoFile("supabase/migrations/0032_reports_aggregation_rpc.sql");
    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.get_reports_dashboard"));
    assert.ok(/\bSTABLE\b/.test(sql));
    assert.ok(sql.includes("public.is_admin_or_manager()"));
    assert.ok(!/\b(INSERT\s+INTO|UPDATE\s+public\.|DELETE\s+FROM|TRUNCATE)\b/i.test(sql));

    const pageSource = readRepoFile("src/app/(dashboard)/reports/page.tsx");
    assert.ok(pageSource.includes('requireRole(["admin", "manager"])'));

    const viewSource = readRepoFile("src/components/reports/reports-view.tsx");
    assert.ok(viewSource.includes("<form className=\"reports-custom-form\" noValidate"));
  });
});
