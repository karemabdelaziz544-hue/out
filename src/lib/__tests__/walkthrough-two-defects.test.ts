import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Remaining Two Walkthrough Defects", () => {
  describe("Section 1 — Admin /shipments/new company query & searchable selector", () => {
    it("queries only existing columns on public.companies (no nonexistent governorate column)", () => {
      const queriesSrc = readRepoFile("src/lib/company/queries.ts");
      const fnBlock = queriesSrc.slice(
        queriesSrc.indexOf("getSelectableCompaniesForStaff"),
      );
      assert.doesNotMatch(fnBlock, /\bgovernorate\b/);
      assert.match(fnBlock, /\.from\("companies"\)/);
      assert.match(
        fnBlock,
        /\.select\(\s*"id, name, commercial_registration_number, commercial_registration_expiry, tax_card_number, tax_card_expiry, import_card_expiry, vat_expiry, address",?\s*\)/,
      );
    });

    it("renders a required searchable company selector on /shipments/new for staff", () => {
      const pageSrc = readRepoFile("src/app/(dashboard)/shipments/new/page.tsx");
      const formSrc = readRepoFile("src/components/shipments/create-shipment-form.tsx");

      assert.match(pageSrc, /export const instant = false/);
      assert.match(pageSrc, /getSelectableCompaniesForStaff\(\)/);
      assert.match(formSrc, /id="staff-company-search"/);
      assert.match(formSrc, /id="staff-company-select"/);
      assert.match(formSrc, /required/);
      assert.match(formSrc, /filteredSelectableCompanies/);
    });
  });

  describe("Section 2 — Per-slot visible upload controls, approved replacement & >=10MB body limit", () => {
    it("configures Server Action bodySizeLimit above 10 MB in next.config.ts", () => {
      const configSrc = readRepoFile("next.config.ts");
      assert.match(configSrc, /bodySizeLimit:\s*"20mb"/);
    });

    it("renders dedicated visible upload and replacement controls on every Stage 04 slot (including approved slots)", () => {
      const modalSrc = readRepoFile("src/components/shipments/admin-stage-detail-modal.tsx");
      const sectionSrc = readRepoFile("src/components/shipments/admin-final-documents-section.tsx");

      assert.match(modalSrc, /data-slot-upload=\{item\.type\}/);
      assert.match(modalSrc, /data-slot-reason=\{item\.type\}/);
      assert.doesNotMatch(modalSrc, /id="admin-stage4-upload-file"/);

      assert.match(sectionSrc, /data-slot-upload=\{type\}/);
      assert.match(sectionSrc, /data-slot-reason=\{type\}/);
      assert.match(sectionSrc, /replacement_reason/);
    });
  });
});
