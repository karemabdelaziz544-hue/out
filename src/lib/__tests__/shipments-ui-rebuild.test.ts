import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SHIPMENTS_DIR = path.join(ROOT, "src/components/shipments");
const GLOBALS_CSS_PATH = path.join(ROOT, "src/styles/globals.css");
const MODAL_PATH = path.join(ROOT, "src/components/ui/modal.tsx");

function walkFiles(dir: string, ext: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(full);
    }
  }
  return results;
}

describe("Shipments UI/UX rebuild invariants", () => {
  it("defines token-based modal, sheet, skeleton, button, and shipments classes in globals.css", () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    const requiredClasses = [
      ".modal-overlay",
      ".modal-panel",
      ".modal-header",
      ".modal-body",
      ".modal-footer",
      ".modal-sheet",
      ".btn--accent",
      ".btn--full",
      ".skeleton--line",
      ".skeleton--card",
      ".skeleton--row",
      ".ship-page",
      ".ship-grid",
      ".ship-kpi-card",
      ".ship-stage-card",
      ".ship-tabs",
      ".ship-toast",
      ".ship-ltr",
    ];

    for (const cls of requiredClasses) {
      assert.ok(css.includes(cls), `Missing ${cls} in globals.css`);
    }

    assert.ok(css.includes("--z-modal: 400"), "Expected --z-modal: 400");
    assert.ok(css.includes("--z-toast: 500"), "Expected --z-toast: 500");
    assert.match(css, /\.modal-overlay\s*\{[\s\S]*?z-index:\s*var\(--z-modal\)/);
    assert.match(css, /\.ship-toast\s*\{[\s\S]*?z-index:\s*var\(--z-toast\)/);
    assert.doesNotMatch(css, /^\.z-50\s*\{/m);
  });

  it("implements Modal primitive with portal, blur overlay, focus trap, Escape/outside close, and ref-counted scroll lock", () => {
    const src = fs.readFileSync(MODAL_PATH, "utf8");
    assert.ok(src.includes("createPortal"));
    assert.ok(src.includes('aria-modal="true"'));
    assert.ok(src.includes('role="dialog"'));
    assert.ok(src.includes("Escape"));
    assert.ok(src.includes("modal-overlay"));
    assert.ok(src.includes("modal-panel"));
    assert.ok(src.includes("modal-sheet"));
    assert.ok(src.includes("ModalBodySkeleton"));
    assert.ok(src.includes("paddingInlineEnd"));
    assert.ok(src.includes("scrollbarWidth"));
    assert.ok(src.includes("activeModalLocks"));
  });

  it("removes all hardcoded z-50, 1000, and 9999 z-index values across src/", () => {
    const files = [
      ...walkFiles(path.join(ROOT, "src"), ".tsx"),
      ...walkFiles(path.join(ROOT, "src"), ".css"),
    ];
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      if (/\bz-50\b/.test(content)) {
        violations.push(`${path.relative(ROOT, file)}: z-50`);
      }
      if (/zIndex\s*:\s*(?:1000|9999)\b/.test(content)) {
        violations.push(`${path.relative(ROOT, file)}: inline zIndex 1000/9999`);
      }
      if (/z-index\s*:\s*(?:1000|9999)\b/.test(content)) {
        violations.push(`${path.relative(ROOT, file)}: css z-index 1000/9999`);
      }
    }

    assert.deepEqual(violations, []);
  });

  it("routes every button in src/components/shipments/ through the shared Button primitive", () => {
    const files = walkFiles(SHIPMENTS_DIR, ".tsx");
    assert.ok(files.length >= 27, `Expected at least 27 shipment components, found ${files.length}`);

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const matches = content.match(/<button\b/g);
      if (matches && matches.length > 0) {
        violations.push(`${path.basename(file)} (${matches.length})`);
      }
    }

    assert.deepEqual(violations, []);
  });

  it("uses logical RTL spacing properties instead of physical left/right margins and paddings in shipments", () => {
    const files = walkFiles(SHIPMENTS_DIR, ".tsx");
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const matches = content.match(
        /\b(marginLeft|marginRight|paddingLeft|paddingRight)\b|\b(ml-|mr-|pl-|pr-)\d/g,
      );
      if (matches && matches.length > 0) {
        violations.push(`${path.basename(file)}: ${[...new Set(matches)].join(", ")}`);
      }
    }

    assert.deepEqual(violations, []);
  });

  it("provides loading.tsx files for all six admin and customer shipments routes", () => {
    const loadingRoutes = [
      "src/app/(dashboard)/shipments/loading.tsx",
      "src/app/(dashboard)/shipments/new/loading.tsx",
      "src/app/(dashboard)/shipments/[id]/loading.tsx",
      "src/app/(dashboard)/my-shipments/loading.tsx",
      "src/app/(dashboard)/my-shipments/new/loading.tsx",
      "src/app/(dashboard)/my-shipments/[id]/loading.tsx",
    ];

    for (const rel of loadingRoutes) {
      const full = path.join(ROOT, rel);
      assert.ok(fs.existsSync(full), `Missing ${rel}`);
    }
  });

  it("migrates every shipments modal and DocumentPreviewModal onto the shared Modal primitive", () => {
    const modalFiles = [
      "src/components/ui/confirm-dialog.tsx",
      "src/components/documents/document-preview-modal.tsx",
      "src/components/shipments/admin-stage-detail-modal.tsx",
      "src/components/shipments/customer-stage-detail-modal.tsx",
      "src/components/shipments/customer-stage-modal.tsx",
      "src/components/shipments/stage-workspace-modal.tsx",
      "src/components/shipments/unified-stage-modal.tsx",
      "src/components/shipments/customer-unified-stage-modal.tsx",
      "src/components/shipments/admin-acid-section.tsx",
      "src/components/shipments/admin-final-documents-section.tsx",
      "src/components/shipments/admin-invoice-review-section.tsx",
      "src/components/shipments/admin-external-operations-section.tsx",
      "src/components/shipments/admin-customs-journey-section.tsx",
      "src/components/shipments/customer-final-documents-section.tsx",
      "src/components/shipments/customer-invoice-review-section.tsx",
    ];

    for (const rel of modalFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(content.includes("<Modal"), `${rel} should render <Modal`);
    }
  });

  it("keeps -webkit-backdrop-filter before unprefixed backdrop-filter in every globals.css rule", () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    const blocks = [...css.matchAll(/([^{}]+)\{([^{}]+backdrop-filter[^{}]+)\}/g)];
    assert.ok(blocks.length >= 6, `Expected at least 6 backdrop-filter rules, found ${blocks.length}`);

    for (const [, selector, body] of blocks) {
      const webkitIdx = body.indexOf("-webkit-backdrop-filter");
      const stdMatch = body.match(/(^|[^-])backdrop-filter\s*:/);
      assert.ok(webkitIdx !== -1, `${selector.trim()} missing -webkit-backdrop-filter`);
      assert.ok(stdMatch && stdMatch.index !== undefined, `${selector.trim()} missing standard backdrop-filter`);
      const stdIdx = stdMatch.index + (stdMatch[1] ? stdMatch[1].length : 0);
      assert.ok(
        webkitIdx < stdIdx,
        `${selector.trim()} must declare -webkit-backdrop-filter before unprefixed backdrop-filter`,
      );
    }
  });

  it("standardizes every shipments input, select, and textarea onto .ship-input/.ship-select/.ship-textarea with 40px/44px heights and zero inline sizing", () => {
    const css = fs.readFileSync(GLOBALS_CSS_PATH, "utf8");
    assert.match(css, /\.ship-input,\s*\.ship-select\s*\{[\s\S]*?min-height:\s*40px/);
    assert.match(css, /@media\s*\(max-width:\s*639px\)\s*\{[\s\S]*?\.ship-input,\s*\.ship-select\s*\{[\s\S]*?min-height:\s*44px/);

    const files = walkFiles(SHIPMENTS_DIR, ".tsx");
    const violations: string[] = [];

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const re = /<(input|select|textarea)\b/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src)) !== null) {
        const tag = m[1];
        const start = m.index;
        let i = start + m[0].length;
        let depth = 0;
        let quote: string | null = null;
        while (i < src.length) {
          const ch = src[i];
          if (quote) {
            if (ch === "\\") {
              i += 2;
              continue;
            }
            if (ch === quote) quote = null;
          } else {
            if (ch === '"' || ch === "'" || ch === "`") quote = ch;
            else if (ch === "{") depth++;
            else if (ch === "}") depth--;
            else if (ch === ">" && depth === 0) break;
          }
          i++;
        }
        const tagText = src.slice(start, i + 1);
        if (tag === "input" && /type=["'](checkbox|radio|file|hidden)["']/.test(tagText)) {
          continue;
        }
        const expected =
          tag === "input" ? "ship-input" : tag === "select" ? "ship-select" : "ship-textarea";
        if (!new RegExp(`\\b${expected}\\b`).test(tagText)) {
          violations.push(`${path.basename(file)}: <${tag}> missing ${expected}`);
        }
        if (/style=\{\{[\s\S]*?\b(width|height|minHeight|padding|fontSize)\b/.test(tagText)) {
          violations.push(`${path.basename(file)}: <${tag}> has inline sizing/padding`);
        }
      }
    }

    assert.deepEqual(violations, []);
  });

  it("wraps filenames in dir=ltr with .ship-ltr and keeps search-box sizing on .ship-search-wrap", () => {
    const myList = fs.readFileSync(path.join(SHIPMENTS_DIR, "my-shipments-list.tsx"), "utf8");
    const adminTable = fs.readFileSync(path.join(SHIPMENTS_DIR, "admin-shipments-table.tsx"), "utf8");
    assert.ok(myList.includes("ship-search-wrap"));
    assert.ok(myList.includes("ship-toolbar"));
    assert.ok(myList.includes("ship-list-header"));
    assert.ok(adminTable.includes("ship-search-wrap"));
    assert.ok(adminTable.includes("ship-toolbar"));

    const docFiles = [
      "src/components/documents/document-preview-modal.tsx",
      "src/components/documents/my-documents-table.tsx",
      "src/components/documents/documents-table.tsx",
      "src/components/shipments/shipment-details-view.tsx",
      "src/components/shipments/customer-stage-detail-modal.tsx",
      "src/components/shipments/admin-stage-detail-modal.tsx",
    ];
    for (const rel of docFiles) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(content.includes('dir="ltr"'), `${rel} should include dir="ltr"`);
      assert.ok(content.includes("ship-ltr"), `${rel} should include ship-ltr`);
    }
  });
});
