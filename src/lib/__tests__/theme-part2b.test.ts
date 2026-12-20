import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(process.cwd());

function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}

function collectTsxFiles(dirRel: string): string[] {
  const absDir = path.join(REPO_ROOT, dirRel);
  const out: string[] = [];
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const childRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectTsxFiles(childRel));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      out.push(childRel);
    }
  }
  return out.sort();
}

const PART_2B_DIRECTORIES = [
  "src/components/shipments",
  "src/components/documents",
  "src/components/ui",
  "src/components/customers",
  "src/components/team",
  "src/components/reports",
  "src/components/whatsapp",
  "src/components/dashboard",
  "src/components/tasks",
  "src/components/notifications",
  "src/components/settings",
  "src/app/(dashboard)",
] as const;

const DISALLOWED_TSX_COLOR_PATTERN =
  /\[#|#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|--color-gray-|--color-black\b|--color-white\b|--color-yellow-light\b|--color-yellow-dark\b|var\(--foreground\)|var\(--muted-foreground\)|var\(--border\)|var\(--background\)|var\(--card-bg|var\(--muted-bg/;

const DISALLOWED_CSS_COLOR_PATTERN =
  /\[#|#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|--color-black\b|--color-white\b|--color-gray-|--color-yellow(?:-(?:light|dark|hover))?\b/;

const IMMUTABLE_BRAND_TOKENS = new Set([
  "--color-black",
  "--color-white",
  "--color-gray-300",
  "--color-gray-900",
]);

const DISALLOWED_MARKETING_CSS_COLOR_PATTERN =
  /\[#|#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|--color-gray-(?!(?:300|900)\b)|--color-yellow(?:-(?:light|dark|hover))?\b/;

const PART_2B_TOKENS = [
  "--color-text-muted:",
  "--color-action-bg:",
  "--color-action-text:",
  "--color-action-border:",
  "--color-chip-active-bg:",
  "--color-chip-active-text:",
  "--color-chip-active-border:",
  "--color-secondary-btn-bg:",
  "--color-secondary-btn-text:",
  "--color-secondary-btn-border:",
  "--color-secondary-btn-hover-bg:",
  "--color-accent-hover:",
  "--color-ring-accent:",
  "--color-ring-accent-soft:",
  "--color-brand-glow:",
  "--color-success-on-dark:",
  "--color-warning-on-dark:",
] as const;

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  assert.equal(clean.length, 6, `Expected 6-digit hex, got ${hex}`);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const channels = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Theme Token Migration (Part 2b — Shipments, Team, Reports & Remaining UI)", () => {
  it("contains zero hardcoded colors, [#...] utility classes, or legacy gray/black/white vars across all Part 2b TSX files", () => {
    const files = PART_2B_DIRECTORIES.flatMap(collectTsxFiles);
    assert.ok(files.length > 0, "Expected TSX files in Part 2b directories");

    for (const relPath of files) {
      const lines = readRepoFile(relPath).split("\n");
      lines.forEach((line, index) => {
        const match = DISALLOWED_TSX_COLOR_PATTERN.exec(line);
        assert.equal(
          match,
          null,
          `${relPath}:${index + 1} contains disallowed color literal/var: ${match?.[0]} -> ${line.trim()}`,
        );
      });
    }
  });

  it("uses only semantic/state tokens in src/styles/globals.css outside the three token-definition blocks (and only the three immutable brand tokens in Marketing landing)", () => {
    const css = readRepoFile("src/styles/globals.css");
    const marker = "/* ─── Base Reset";
    const splitIdx = css.indexOf(marker);
    assert.ok(splitIdx > 0, "Expected Base Reset section marker in globals.css");

    const marketingMarker = "/* ─── Marketing landing ─── */";
    const marketingIdx = css.indexOf(marketingMarker);
    assert.ok(marketingIdx > splitIdx, "Expected Marketing landing marker after Base Reset");

    const appRulesSection = css.slice(splitIdx, marketingIdx);
    appRulesSection.split("\n").forEach((line, index) => {
      const match = DISALLOWED_CSS_COLOR_PATTERN.exec(line);
      assert.equal(
        match,
        null,
        `globals.css (app rules line +${index + 1}) contains raw color/legacy var: ${match?.[0]} -> ${line.trim()}`,
      );
    });

    const marketingRulesSection = css.slice(marketingIdx);
    marketingRulesSection.split("\n").forEach((line, index) => {
      const match = DISALLOWED_MARKETING_CSS_COLOR_PATTERN.exec(line);
      assert.equal(
        match,
        null,
        `globals.css (marketing rules line +${index + 1}) contains disallowed color/var: ${match?.[0]} -> ${line.trim()}`,
      );
    });
  });

  it("defines all Part 2b tokens across :root, html[data-theme='dark'], and prefers-color-scheme: dark while keeping --color-accent exact", () => {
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

    assert.match(rootBlock, /--color-yellow:\s*#f5c500;/);
    assert.match(rootBlock, /--color-accent:\s*var\(--color-yellow\);/);
    assert.match(darkBlock, /--color-accent:\s*#f5c500;/);
    assert.match(mediaBlock, /--color-accent:\s*#f5c500;/);

    for (const token of PART_2B_TOKENS) {
      assert.ok(rootBlock.includes(token), `:root missing ${token}`);
      assert.ok(darkBlock.includes(token), `dark block missing ${token}`);
      assert.ok(mediaBlock.includes(token), `prefers-color-scheme block missing ${token}`);
    }
  });

  it("meets WCAG AA (>= 4.5:1) contrast for light-theme --color-text-muted on #ffffff and #f9f9f9", () => {
    const css = readRepoFile("src/styles/globals.css");
    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    assert.ok(rootMatch, "Missing :root block");
    const mutedMatch = rootMatch[1].match(/--color-text-muted:\s*(#[0-9a-fA-F]{6});/);
    assert.ok(mutedMatch, "Expected hex --color-text-muted in :root");

    const mutedHex = mutedMatch[1];
    const onSurface = contrastRatio(mutedHex, "#ffffff");
    const onRaised = contrastRatio(mutedHex, "#f9f9f9");

    assert.ok(onSurface >= 4.5, `--color-text-muted contrast on #ffffff too low: ${onSurface.toFixed(2)}`);
    assert.ok(onRaised >= 4.5, `--color-text-muted contrast on #f9f9f9 too low: ${onRaised.toFixed(2)}`);
  });

  it("ensures every --color-* variable referenced in globals.css rules or src TSX exists in light, dark, and prefers-color-scheme: dark", () => {
    const css = readRepoFile("src/styles/globals.css");
    const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
    const darkMatch = css.match(/html\[data-theme="dark"\]\s*\{([\s\S]*?)\n\}/);
    const mediaMatch = css.match(
      /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*html:not\(\[data-theme="light"\]\)\s*\{([\s\S]*?)\n  \}\n\}/,
    );

    assert.ok(rootMatch, "Missing :root token block");
    assert.ok(darkMatch, "Missing html[data-theme='dark'] token block");
    assert.ok(mediaMatch, "Missing prefers-color-scheme: dark token block");

    const collectDefined = (block: string) =>
      new Set(Array.from(block.matchAll(/(--color-[a-z0-9-]+)\s*:/g), (m) => m[1]));

    const rootDefs = collectDefined(rootMatch[1]);
    const darkDefs = collectDefined(darkMatch[1]);
    const mediaDefs = collectDefined(mediaMatch[1]);

    const marker = "/* ─── Base Reset";
    const splitIdx = css.indexOf(marker);
    assert.ok(splitIdx > 0, "Expected Base Reset section marker in globals.css");
    const rulesCss = css.slice(splitIdx);

    const referenced = new Set<string>(
      Array.from(rulesCss.matchAll(/var\((--color-[a-z0-9-]+)/g), (m) => m[1]),
    );
    for (const relPath of collectTsxFiles("src")) {
      const src = readRepoFile(relPath);
      for (const m of src.matchAll(/var\((--color-[a-z0-9-]+)/g)) {
        referenced.add(m[1]);
      }
    }

    const missingInRoot = Array.from(referenced).filter((t) => !rootDefs.has(t)).sort();
    const missingInDark = Array.from(referenced)
      .filter((t) => !IMMUTABLE_BRAND_TOKENS.has(t) && !darkDefs.has(t))
      .sort();
    const missingInMedia = Array.from(referenced)
      .filter((t) => !IMMUTABLE_BRAND_TOKENS.has(t) && !mediaDefs.has(t))
      .sort();
    const darkVsMediaDiff = Array.from(
      new Set([...darkDefs, ...mediaDefs]),
    )
      .filter((t) => darkDefs.has(t) !== mediaDefs.has(t))
      .sort();

    assert.deepEqual(missingInRoot, [], `Tokens referenced but missing in :root: ${missingInRoot.join(", ")}`);
    assert.deepEqual(missingInDark, [], `Tokens referenced but missing in dark theme: ${missingInDark.join(", ")}`);
    assert.deepEqual(missingInMedia, [], `Tokens referenced but missing in prefers-color-scheme dark: ${missingInMedia.join(", ")}`);
    assert.deepEqual(darkVsMediaDiff, [], `Dark and prefers-color-scheme token mismatch: ${darkVsMediaDiff.join(", ")}`);
  });

  it("preserves both -webkit-backdrop-filter and unprefixed backdrop-filter on .modal-overlay", () => {
    const css = readRepoFile("src/styles/globals.css");
    const overlayMatch = css.match(/\.modal-overlay\s*\{([\s\S]*?)\}/);
    assert.ok(overlayMatch, "Missing .modal-overlay rule");
    assert.match(overlayMatch[1], /-webkit-backdrop-filter:\s*blur\(8px\);/);
    assert.match(overlayMatch[1], /\n\s*backdrop-filter:\s*blur\(8px\);/);
  });
});
