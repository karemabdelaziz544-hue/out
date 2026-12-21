import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildShipmentSearchOrClause,
  normalizeShipmentSort,
  sanitizeShipmentSearchTerm,
  sortAdminShipmentsByJoinedField,
  sortJoinedShipmentRows,
} from "../shipments/search";
import {
  getCustomerShipmentBucket,
  summarizeCustomerShipments,
} from "../shipments/customer-summary";
import type { AdminShipmentItem, Shipment } from "../../types";

const REPO_ROOT = path.resolve(process.cwd());
function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

function makeAdminItem(overrides: Partial<AdminShipmentItem> = {}): AdminShipmentItem {
  return {
    id: overrides.id ?? "ship-1",
    company_id: overrides.company_id ?? "comp-1",
    customer_id: overrides.customer_id ?? "cust-1",
    created_by: overrides.created_by ?? "cust-1",
    reference_number: overrides.reference_number ?? "OUT-2026-000001",
    status: overrides.status ?? "awaiting_pricing",
    supplier_name: overrides.supplier_name ?? null,
    country_of_origin: overrides.country_of_origin ?? "Egypt",
    port_of_arrival: overrides.port_of_arrival ?? "Alexandria",
    goods_description: overrides.goods_description ?? "Goods",
    packages_count: null,
    package_type: null,
    gross_weight: null,
    notes: null,
    created_at: overrides.created_at ?? "2026-12-01T10:00:00Z",
    updated_at: overrides.updated_at ?? "2026-12-01T10:00:00Z",
    company_name: overrides.company_name ?? "شركة ب",
    customer_name: overrides.customer_name ?? "محمد",
    customer_email: overrides.customer_email ?? "m@example.com",
  };
}

describe("Load Defects Part 2 of 2 (Items 1–11)", () => {
  describe("A. Shipment search, sorting, and synchronized counts", () => {
    it("1) includes matching company_id and customer_id lists alongside shipment columns in search OR clause", () => {
      assert.equal(sanitizeShipmentSearchTerm(" %_test,(co)* "), "testco");
      const clause = buildShipmentSearchOrClause({
        query: "شركة النيل",
        matchingCompanyIds: ["comp-1", "comp-2"],
        matchingCustomerIds: ["cust-9"],
      });
      assert.ok(clause);
      assert.match(clause, /reference_number\.ilike\.%شركة النيل%/);
      assert.match(clause, /goods_description\.ilike\.%شركة النيل%/);
      assert.match(clause, /company_id\.in\.\(comp-1,comp-2\)/);
      assert.match(clause, /customer_id\.in\.\(cust-9\)/);

      const queriesSrc = readRepoFile("src/lib/shipments/queries.ts");
      assert.match(queriesSrc, /\.from\("companies"\)[\s\S]*\.ilike\("name"/);
      assert.match(queriesSrc, /\.from\("profiles"\)[\s\S]*full_name\.ilike[\s\S]*email\.ilike/);
    });

    it("2) normalizes sort parameters and sorts joined company/customer columns deterministically", () => {
      assert.deepEqual(normalizeShipmentSort(undefined, undefined), {
        field: "date",
        dir: "desc",
      });
      assert.deepEqual(normalizeShipmentSort("customer", undefined), {
        field: "customer",
        dir: "asc",
      });
      assert.deepEqual(normalizeShipmentSort("unknown", "asc"), {
        field: "date",
        dir: "asc",
      });

      const items = [
        makeAdminItem({ id: "1", company_name: "ج", customer_name: "Ziad", created_at: "2026-12-01T00:00:00Z" }),
        makeAdminItem({ id: "2", company_name: "أ", customer_name: "Ali", created_at: "2026-12-02T00:00:00Z" }),
      ];

      assert.deepEqual(
        sortAdminShipmentsByJoinedField(items, "company", "asc").map((r) => r.id),
        ["2", "1"],
      );
      assert.deepEqual(
        sortAdminShipmentsByJoinedField(items, "customer", "desc").map((r) => r.id),
        ["1", "2"],
      );

      const joinedRows = [
        { id: "a", created_at: "2026-12-01T00:00:00Z", companies: { name: "Beta" }, profiles: null },
        { id: "b", created_at: "2026-12-02T00:00:00Z", companies: { name: "Alpha" }, profiles: null },
      ];
      assert.deepEqual(
        sortJoinedShipmentRows(joinedRows, "company", "asc").map((r) => r.id),
        ["b", "a"],
      );

      const tableSrc = readRepoFile("src/components/shipments/admin-shipments-table.tsx");
      for (const col of ['"reference"', '"company"', '"customer"', '"status"', '"date"']) {
        assert.match(tableSrc, new RegExp(`renderSortableHeader\\(${col}`));
      }
      assert.match(tableSrc, /aria-sort=/);
    });

    it("3) renders header count inside AdminShipmentsTable and masks stale count while typing/navigating", () => {
      const tableSrc = readRepoFile("src/components/shipments/admin-shipments-table.tsx");
      const pageSrc = readRepoFile("src/app/(dashboard)/shipments/page.tsx");

      assert.match(tableSrc, /const isSyncingResults = searchTerm\.trim\(\) !== currentQuery\.trim\(\) \|\| isNavigating/);
      assert.match(tableSrc, /جاري تحديث النتائج\.\.\./);
      assert.match(pageSrc, /showHeader/);
      assert.doesNotMatch(pageSrc, /إجمالي الطلبات:/);
    });
  });

  describe("B. Customer dashboard and /my-shipments reconciled counters", () => {
    it("4) partitions the 6-shipment review case identically (3 in progress, 2 ready, 1 delivered, 0 draft) with zero overlap", () => {
      const sample: Array<Pick<Shipment, "status">> = [
        { status: "awaiting_pricing" },
        { status: "acid_processing" },
        { status: "customs_in_progress" },
        { status: "ready_for_external_stage" },
        { status: "ready_for_external_stage" },
        { status: "delivered" },
      ];

      const summary = summarizeCustomerShipments(sample);
      assert.deepEqual(summary, {
        total: 6,
        inProgress: 3,
        readyForExternal: 2,
        delivered: 1,
        draft: 0,
        actionRequired: 0,
      });
      assert.equal(
        summary.inProgress + summary.readyForExternal + summary.delivered + summary.draft,
        summary.total,
      );
      assert.equal(getCustomerShipmentBucket("delivered"), "delivered");
      assert.equal(getCustomerShipmentBucket("ready_for_external_stage"), "ready_for_external");

      const dashSrc = readRepoFile("src/components/dashboard/customer-dashboard-view.tsx");
      const listSrc = readRepoFile("src/components/shipments/my-shipments-list.tsx");
      assert.match(dashSrc, /summarizeCustomerShipments/);
      assert.match(dashSrc, /تم التسليم/);
      assert.match(dashSrc, /summary\.delivered/);
      assert.match(listSrc, /summarizeCustomerShipments/);
      assert.match(listSrc, /summary\.readyForExternal/);
      assert.match(listSrc, /summary\.delivered/);
    });
  });

  describe("C. Documents counters & revision_required filter", () => {
    it("5) tracks revision_required in DocumentStats, toolbar filter, stats cards, and tables", () => {
      const queriesSrc = readRepoFile("src/lib/documents/queries.ts");
      const toolbarSrc = readRepoFile("src/components/documents/documents-toolbar.tsx");
      const statsSrc = readRepoFile("src/components/documents/documents-stats.tsx");
      const tableSrc = readRepoFile("src/components/documents/documents-table.tsx");
      const myTableSrc = readRepoFile("src/components/documents/my-documents-table.tsx");

      assert.match(queriesSrc, /\.eq\("status", "revision_required"\)/);
      assert.match(queriesSrc, /revisionRequiredDocuments/);
      assert.match(toolbarSrc, /value="revision_required"/);
      assert.match(statsSrc, /stats\.revisionRequiredDocuments/);
      assert.match(tableSrc, /مطلوب تعديل/);
      assert.match(myTableSrc, /مطلوب تعديل/);
    });
  });

  describe("D. Reports vs Shipment page Stage 01 attribution", () => {
    it("6 & 7) prevents journey-queries.ts from marking draft/submitted shipments as Stage 01 complete", () => {
      const jqSrc = readRepoFile("src/lib/shipments/journey-queries.ts");
      assert.match(jqSrc, /isSubmittedOrBeyond\s*=\s*!\["draft", "submitted"\]\.includes\(shipmentRow\.status\)/);
      assert.match(jqSrc, /isSubmittedOrBeyond\s*&&\s*hasBasicData/);
    });
  });

  describe("E. Completed shipment summary card", () => {
    it("8) displays completed state instead of falling back to Stage 01 on delivered shipments", () => {
      const adminDetails = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
      const custDetails = readRepoFile("src/components/shipments/shipment-details-view.tsx");

      assert.match(adminDetails, /authoritativeJourney\.isCompleted[\s\S]*الرحلة مكتملة — تم التسليم/);
      assert.match(custDetails, /customerSevenStations\.isCompleted[\s\S]*الرحلة مكتملة — تم التسليم/);
    });
  });

  describe("F. Customer name on documents, stage CTA modal trigger, and estimate approval toast", () => {
    it("9) removes hardcoded fallback 'عميل غير مسمى' and gates customer link to admin views", () => {
      const modalSrc = readRepoFile("src/components/documents/document-preview-modal.tsx");
      const shipQueries = readRepoFile("src/lib/shipments/queries.ts");
      const docQueries = readRepoFile("src/lib/documents/queries.ts");

      assert.doesNotMatch(modalSrc, /عميل غير مسمى/);
      assert.match(modalSrc, /showCustomerLink/);
      assert.match(shipQueries, /profiles:customer_id/);
      assert.match(docQueries, /profiles:customer_id/);
    });

    it("10) opens the active stage modal directly from handleOperationalAction", () => {
      const adminDetails = readRepoFile("src/components/shipments/admin-shipment-details.tsx");
      assert.match(
        adminDetails,
        /const handleOperationalAction[\s\S]*authoritativeJourney\.stages\.find\(\(s\) => s\.number === opAction\.stageNumber\)[\s\S]*setSelectedStage\(st\)/,
      );
    });

    it("11) propagates confirmation message & toast on customer estimate approval", () => {
      const pricingSrc = readRepoFile("src/lib/shipments/pricing-actions.ts");
      const modalSrc = readRepoFile("src/components/shipments/customer-stage-detail-modal.tsx");
      const viewSrc = readRepoFile("src/components/shipments/shipment-details-view.tsx");

      assert.match(pricingSrc, /customerApproveEstimateAction[\s\S]*notifyAdmins[\s\S]*finalizeNotificationDispatch/);
      assert.match(modalSrc, /props\.onFeedback\?\.\(next\)/);
      assert.match(modalSrc, /toast\.success\(next\.text\)/);
      assert.match(viewSrc, /onFeedback=\{\(fb\) => setClientActionFeedback\(fb\.type === "error" \? fb : null\)\}/);
      assert.match(viewSrc, /toast\.success\(res\.message \|\| "تم اعتماد تقدير السعر بنجاح\."\)/);
    });
  });
});
