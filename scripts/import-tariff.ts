#!/usr/bin/env node
/**
 * One-off Idempotent Tariff Importer for OUT
 *
 * Usage:
 *   node --env-file=.env.local --import tsx scripts/import-tariff.ts <json-path> [--diff] [--notes "..."] [--source-url "..."]
 */

import fs from "node:fs";
import path from "node:path";
import { createAdminClient } from "../src/lib/supabase/admin";
import {
  diffTariffLines,
  extractRawLinesArray,
  parseAndValidateTariffLines,
} from "../src/lib/tariff/importer";

const BATCH_SIZE = 500;

function parseArgs(argv: string[]) {
  let filePath: string | null = null;
  let isDiff = false;
  let notes: string | null = null;
  let sourceUrl: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--diff") {
      isDiff = true;
    } else if (arg === "--notes" && argv[i + 1]) {
      notes = argv[++i];
    } else if (arg === "--source-url" && argv[i + 1]) {
      sourceUrl = argv[++i];
    } else if (!arg.startsWith("--") && !filePath) {
      filePath = arg;
    }
  }

  return { filePath, isDiff, notes, sourceUrl };
}

async function fetchActiveLines(admin: ReturnType<typeof createAdminClient>, activeImportId: string) {
  const rows: Array<{
    code: string;
    duty_rate_text: string;
    duty_rate_pct: number | null;
    vat_rate_text: string | null;
    schedule_tax_rate_text: string | null;
  }> = [];

  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await admin
      .from("tariff_lines")
      .select("code, duty_rate_text, duty_rate_pct, vat_rate_text, schedule_tax_rate_text")
      .eq("import_id", activeImportId)
      .order("code", { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) throw new Error(`Failed to fetch active tariff_lines: ${error.message}`);
    const chunk = (data ?? []) as typeof rows;
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
    from += pageSize;
  }

  return rows;
}

async function main() {
  const { filePath, isDiff, notes, sourceUrl } = parseArgs(process.argv.slice(2));
  if (!filePath) {
    console.error(
      "Usage: node --env-file=.env.local --import tsx scripts/import-tariff.ts <path-to-tariff.json> [--diff] [--notes \"...\"]",
    );
    process.exit(1);
  }

  const resolvedPath = path.resolve(process.cwd(), filePath);
  const rawJson = JSON.parse(fs.readFileSync(resolvedPath, "utf8")) as unknown;
  const extracted = extractRawLinesArray(rawJson);
  const { lines, summary } = parseAndValidateTariffLines(extracted.lines);

  const admin = createAdminClient();
  const { data: activeImp } = await admin
    .from("tariff_imports")
    .select("id, lines_count, file_checksum, imported_at")
    .eq("is_active", true)
    .order("imported_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (isDiff) {
    const existingLines = activeImp?.id ? await fetchActiveLines(admin, activeImp.id) : [];
    const diff = diffTariffLines(existingLines, lines);
    console.log("=== Tariff Diff vs Active Import ===");
    console.log("Active import ID:", activeImp?.id ?? "(none)");
    console.log(`Added (${diff.added.length}):`, diff.added.slice(0, 50));
    console.log(`Removed (${diff.removed.length}):`, diff.removed.slice(0, 50));
    console.log(`Rate changed (${diff.rateChanged.length}):`, diff.rateChanged.slice(0, 50));
    return;
  }

  // Idempotency check: same normalized dataset already active
  if (activeImp?.id && activeImp.file_checksum === summary.checksum) {
    console.log("=== Tariff Import Already Up-to-Date (No Duplicate Created) ===");
    console.log({
      importId: activeImp.id,
      checksum: summary.checksum,
      linesInserted: 0,
      existingLinesCount: activeImp.lines_count,
      linesWithNoDutyEntry: summary.linesWithNoDutyEntry,
      linesWithNonPercentageDuty: summary.linesWithNonPercentageDuty,
      distinctRateStrings: summary.distinctRateStrings,
    });
    return;
  }

  // Insert new inactive import snapshot first
  const { data: newImp, error: impErr } = await admin
    .from("tariff_imports")
    .insert({
      source: "customs.gov.eg",
      source_url: sourceUrl ?? extracted.sourceUrl ?? "https://www.customs.gov.eg/Services/Tarif",
      lines_count: summary.totalLines,
      notes: notes ?? extracted.notes,
      file_checksum: summary.checksum,
      is_active: false,
    })
    .select("id")
    .single();

  if (impErr || !newImp?.id) {
    throw new Error(`Failed to create tariff_imports row: ${impErr?.message}`);
  }

  const importId = String(newImp.id);
  let insertedCount = 0;

  try {
    for (let i = 0; i < lines.length; i += BATCH_SIZE) {
      const batch = lines.slice(i, i + BATCH_SIZE).map((line) => ({
        ...line,
        import_id: importId,
      }));
      const { error: batchErr } = await admin.from("tariff_lines").insert(batch);
      if (batchErr) {
        throw new Error(`Batch insert failed at offset ${i}: ${batchErr.message}`);
      }
      insertedCount += batch.length;
    }

    // Activate new import atomically (deactivate old first to obey single-active partial unique index)
    if (activeImp?.id) {
      const { error: deactErr } = await admin
        .from("tariff_imports")
        .update({ is_active: false })
        .eq("id", activeImp.id);
      if (deactErr) throw new Error(`Failed to deactivate old import: ${deactErr.message}`);
    }

    const { error: actErr } = await admin
      .from("tariff_imports")
      .update({ is_active: true })
      .eq("id", importId);
    if (actErr) throw new Error(`Failed to activate new import: ${actErr.message}`);
  } catch (err) {
    await admin.from("tariff_imports").delete().eq("id", importId);
    throw err;
  }

  console.log("=== Tariff Import Summary ===");
  console.log({
    importId,
    checksum: summary.checksum,
    linesInserted: insertedCount,
    linesWithNoDutyEntry: summary.linesWithNoDutyEntry,
    linesWithNonPercentageDuty: summary.linesWithNonPercentageDuty,
    distinctRateStrings: summary.distinctRateStrings,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
