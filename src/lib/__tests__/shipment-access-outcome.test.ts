import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isValidShipmentUuid,
  resolveMissingShipmentOutcome,
} from "../shipments/access-outcome";

const REPO_ROOT = process.cwd();

describe("Shipment missing access outcome (403 vs 404)", () => {
  it("validates shipment UUID format strictly", () => {
    assert.equal(isValidShipmentUuid("3e3ec4c0-7a71-4881-b70e-d857e8c8129e"), true);
    assert.equal(isValidShipmentUuid("00000000-0000-0000-0000-000000000000"), true);
    assert.equal(isValidShipmentUuid("not-a-real-shipment"), false);
    assert.equal(isValidShipmentUuid("OUT-2026-000083"), false);
    assert.equal(isValidShipmentUuid(""), false);
  });

  it("maps existing inaccessible shipment to unauthorized (403) and missing shipment to not_found (404)", () => {
    assert.equal(resolveMissingShipmentOutcome(true), "unauthorized");
    assert.equal(resolveMissingShipmentOutcome(false), "not_found");
  });

  it("wires both /shipments/[id] and /my-shipments/[id] to redirect existing unauthorized shipments to /unauthorized", () => {
    const adminPage = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/(dashboard)/shipments/[id]/page.tsx"),
      "utf8",
    );
    const customerPage = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/(dashboard)/my-shipments/[id]/page.tsx"),
      "utf8",
    );
    const unauthorizedPage = fs.readFileSync(
      path.join(REPO_ROOT, "src/app/unauthorized/page.tsx"),
      "utf8",
    );

    // Admin/scout page checks both scout branch and non-scout branch
    assert.equal(
      (adminPage.match(/resolveMissingShipmentOutcome\(await shipmentExistsById\(id\)\)/g) || []).length,
      2,
      "Expected both scout and non-scout branches in /shipments/[id]/page.tsx to distinguish 403 vs 404",
    );
    assert.equal(
      (adminPage.match(/redirect\(routes\.unauthorized\)/g) || []).length,
      2,
    );
    assert.equal((adminPage.match(/notFound\(\)/g) || []).length, 2);

    // Customer page checks too
    assert.match(
      customerPage,
      /resolveMissingShipmentOutcome\(await shipmentExistsById\(id\)\)/,
    );
    assert.match(customerPage, /redirect\(routes\.unauthorized\)/);
    assert.match(customerPage, /notFound\(\)/);

    // Unauthorized page renders clear 403 Arabic message
    assert.match(unauthorizedPage, /غير مصرح لك بالوصول/);
    assert.match(unauthorizedPage, /403/);
  });
});
