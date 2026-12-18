import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChoiceCardGroup, type ChoiceCardOption } from "@/components/ui/choice-card-group";
import {
  clearPersistedGoodsCategory,
  getGoodsCategoryStorageKey,
  readPersistedGoodsCategory,
  writePersistedGoodsCategory,
  type SelectableShipmentCategory,
} from "@/lib/shipments/new-shipment-draft-storage";
import { validateNewShipmentForm } from "@/lib/validation/forms";
import { createOrSaveShipmentAction } from "@/lib/shipments/actions";
import type { Company } from "@/types";

const OPTIONS: ReadonlyArray<ChoiceCardOption<SelectableShipmentCategory>> = [
  {
    value: "agricultural",
    title: "شحنة زراعية",
    description: "محاصيل، حبوب، أغذية، منتجات زراعية",
    icon: "Sprout",
  },
  {
    value: "industrial",
    title: "شحنة صناعية",
    description: "آلات، مستلزمات إنتاج، قطع غيار، بضائع مصنعة",
    icon: "Factory",
  },
];

function renderChoiceCards(
  value: SelectableShipmentCategory | "",
  error: string | null = null,
): string {
  return renderToStaticMarkup(
    React.createElement(ChoiceCardGroup<SelectableShipmentCategory>, {
      id: "goods_category",
      name: "goods_category",
      label: "نوع الشحنة",
      required: true,
      options: OPTIONS,
      value,
      error,
      onChange: () => {},
    }),
  );
}

describe("ChoiceCardGroup rendered selection states", () => {
  it("renders unselected state with aria-checked=false, no check icon, and empty hidden value", () => {
    const html = renderChoiceCards("");
    assert.match(html, /role="radiogroup"/);
    assert.match(html, /<input type="hidden" name="goods_category" value=""\s*\/>/);

    const radioMatches = html.match(/role="radio"/g) || [];
    assert.equal(radioMatches.length, 2);

    const uncheckedMatches = html.match(/aria-checked="false"/g) || [];
    assert.equal(uncheckedMatches.length, 2);
    assert.doesNotMatch(html, /aria-checked="true"/);
    assert.doesNotMatch(html, /ship-choice-card--selected/);
    assert.doesNotMatch(html, /lucide-check/);
  });

  it("renders unmistakable selected state when agricultural is chosen", () => {
    const html = renderChoiceCards("agricultural");
    assert.match(html, /<input type="hidden" name="goods_category" value="agricultural"\s*\/>/);

    const agriCardMatch = html.match(
      /<button[^>]*data-choice-value="agricultural"[^>]*>[\s\S]*?<\/button>/,
    );
    const indCardMatch = html.match(
      /<button[^>]*data-choice-value="industrial"[^>]*>[\s\S]*?<\/button>/,
    );

    assert.ok(agriCardMatch, "Expected agricultural radio button");
    assert.ok(indCardMatch, "Expected industrial radio button");

    assert.match(agriCardMatch[0], /aria-checked="true"/);
    assert.match(agriCardMatch[0], /data-selected="true"/);
    assert.match(agriCardMatch[0], /ship-choice-card--selected/);
    assert.match(agriCardMatch[0], /lucide-check/);

    assert.match(indCardMatch[0], /aria-checked="false"/);
    assert.match(indCardMatch[0], /data-selected="false"/);
    assert.doesNotMatch(indCardMatch[0], /ship-choice-card--selected/);
    assert.doesNotMatch(indCardMatch[0], /lucide-check/);
  });

  it("renders unmistakable selected state when industrial is chosen", () => {
    const html = renderChoiceCards("industrial");
    assert.match(html, /<input type="hidden" name="goods_category" value="industrial"\s*\/>/);

    const agriCardMatch = html.match(
      /<button[^>]*data-choice-value="agricultural"[^>]*>[\s\S]*?<\/button>/,
    );
    const indCardMatch = html.match(
      /<button[^>]*data-choice-value="industrial"[^>]*>[\s\S]*?<\/button>/,
    );

    assert.ok(agriCardMatch, "Expected agricultural radio button");
    assert.ok(indCardMatch, "Expected industrial radio button");

    assert.match(indCardMatch[0], /aria-checked="true"/);
    assert.match(indCardMatch[0], /data-selected="true"/);
    assert.match(indCardMatch[0], /ship-choice-card--selected/);
    assert.match(indCardMatch[0], /lucide-check/);

    assert.match(agriCardMatch[0], /aria-checked="false"/);
    assert.match(agriCardMatch[0], /data-selected="false"/);
    assert.doesNotMatch(agriCardMatch[0], /ship-choice-card--selected/);
    assert.doesNotMatch(agriCardMatch[0], /lucide-check/);
  });

  it("renders inline Arabic error and error state attributes when required choice is missing", () => {
    const errMsg = "يرجى اختيار نوع الشحنة (زراعية أو صناعية).";
    const html = renderChoiceCards("", errMsg);

    assert.match(html, /aria-invalid="true"/);
    assert.match(html, /aria-describedby="goods_category-error"/);
    assert.equal((html.match(/ship-choice-card--error/g) || []).length, 2);
    assert.match(html, /<p id="goods_category-error" role="alert"[^>]*>يرجى اختيار نوع الشحنة \(زراعية أو صناعية\)\.<\/p>/);
  });
});

describe("New shipment goods_category storage persistence", () => {
  function createMemoryStorage() {
    const map = new Map<string, string>();
    return {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, v);
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
    };
  }

  it("persists agricultural and industrial across simulated remount / back button", () => {
    const storage = createMemoryStorage();
    assert.equal(getGoodsCategoryStorageKey(null), "out:new-shipment:goods-category:new");
    assert.equal(getGoodsCategoryStorageKey("draft-123"), "out:new-shipment:goods-category:draft-123");

    writePersistedGoodsCategory("agricultural", null, storage);
    assert.equal(readPersistedGoodsCategory(null, storage), "agricultural");

    writePersistedGoodsCategory("industrial", null, storage);
    assert.equal(readPersistedGoodsCategory(null, storage), "industrial");

    clearPersistedGoodsCategory(null, storage);
    assert.equal(readPersistedGoodsCategory(null, storage), "");
  });

  it("returns empty string for invalid values and ignores throwing storage safely", () => {
    const storage = createMemoryStorage();
    storage.setItem(getGoodsCategoryStorageKey(null), "invalid_value");
    assert.equal(readPersistedGoodsCategory(null, storage), "");

    const brokenStorage = {
      getItem: () => {
        throw new Error("QuotaExceededError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("QuotaExceededError");
      },
    };

    assert.doesNotThrow(() => writePersistedGoodsCategory("agricultural", null, brokenStorage));
    assert.equal(readPersistedGoodsCategory(null, brokenStorage), "");
    assert.doesNotThrow(() => clearPersistedGoodsCategory(null, brokenStorage));
  });
});

describe("Shipment type form validation", () => {
  it("fails with inline Arabic error when goodsCategory is empty", () => {
    const res = validateNewShipmentForm({
      goodsCategory: "",
      goodsDescription: "قطع غيار",
      supplierName: "Shanghai Co.",
      countryOfOrigin: "الصين",
      portOfArrival: "الإسكندرية",
      hasInvoice: true,
    });
    assert.equal(res.valid, false);
    assert.equal(res.errors.goodsCategory, "يرجى اختيار نوع الشحنة (زراعية أو صناعية).");
  });

  it("passes validation for both agricultural and industrial", () => {
    for (const cat of ["agricultural", "industrial"] as const) {
      const res = validateNewShipmentForm({
        goodsCategory: cat,
        goodsDescription: "وصف بضاعة",
        supplierName: "Supplier Co.",
        countryOfOrigin: "تركيا",
        portOfArrival: "دمياط",
        hasInvoice: true,
      });
      assert.equal(res.valid, true);
      assert.equal(res.errors.goodsCategory, undefined);
    }
  });
});

describe("createOrSaveShipmentAction goods_category submission payload", () => {
  function makeValidCompany(): Company {
    return {
      id: "comp-valid-1",
      name: "شركة النور للتجارة",
      commercial_registration_number: "123456",
      tax_card_number: "TX-987654321",
      import_card_number: "IM-300",
      vat_number: "VT-400",
      commercial_registration_expiry: "2028-01-01",
      tax_card_expiry: "2028-01-01",
      import_card_expiry: "2028-01-01",
      vat_expiry: "2028-01-01",
      address: "القاهرة",
      phone: "01000000000",
      email: "company@example.com",
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    };
  }

  function createActionMockDb() {
    const insertedShipments: Record<string, unknown>[] = [];
    const client = {
      from(table: string) {
        if (table === "shipments") {
          return {
            insert(payload: Record<string, unknown>) {
              insertedShipments.push(payload);
              return {
                select() {
                  return {
                    async single() {
                      return {
                        data: {
                          id: `ship-${insertedShipments.length}`,
                          reference_number: `OUT-TEST-${insertedShipments.length}`,
                          status: payload.status,
                        },
                        error: null,
                      };
                    },
                  };
                },
              };
            },
          };
        }
        return {
          insert() {
            return Promise.resolve({ error: null });
          },
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    return { data: null, error: null };
                  },
                };
              },
            };
          },
        };
      },
      storage: {
        from() {
          return {
            async upload() {
              return { error: null };
            },
            async remove() {
              return { error: null };
            },
          };
        },
      },
    };

    return { insertedShipments, client };
  }

  function makeSubmissionFormData(category: string) {
    const fd = new FormData();
    fd.set("action_type", "submit");
    fd.set("goods_category", category);
    fd.set("goods_description", "شحنة اختبارية");
    fd.set("supplier_name", "Global Supplier");
    fd.set("country_of_origin", "مصر");
    fd.set("port_of_arrival", "ميناء الإسكندرية");
    fd.set(
      "preliminary_invoice",
      new File([new Uint8Array([37, 80, 68, 70, 45])], "invoice.pdf", {
        type: "application/pdf",
      }),
    );
    return fd;
  }

  it("inserts the exact goods_category value for agricultural and industrial", async () => {
    for (const category of ["agricultural", "industrial"] as const) {
      const { insertedShipments, client } = createActionMockDb();
      const res = await createOrSaveShipmentAction(makeSubmissionFormData(category), {
        now: () => new Date("2026-06-15T10:00:00Z"),
        requireAuth: async () => ({
          id: "cust-valid-1",
          companyId: "comp-valid-1",
          email: "cust@example.com",
          role: "customer",
          fullName: "عميل اختباري",
          phone: "0100",
          isActive: true,
        }),
        getCustomerCompany: async () => makeValidCompany(),
        createClient: async () => client,
        createAdminClient: () => client,
        revalidatePath: () => {},
        notifyAdmins: async () => ({ ok: true, sentCount: 1 }),
        createNotification: async () => ({ ok: true, sentCount: 1 }),
      });

      assert.equal(res.success, true);
      assert.equal(insertedShipments.length, 1);
      assert.equal(insertedShipments[0].goods_category, category);
    }
  });

  it("rejects submit when goods_category is empty", async () => {
    const { insertedShipments, client } = createActionMockDb();
    const res = await createOrSaveShipmentAction(makeSubmissionFormData(""), {
      now: () => new Date("2026-06-15T10:00:00Z"),
      requireAuth: async () => ({
        id: "cust-valid-1",
        companyId: "comp-valid-1",
        email: "cust@example.com",
        role: "customer",
        fullName: "عميل اختباري",
        phone: "0100",
        isActive: true,
      }),
      getCustomerCompany: async () => makeValidCompany(),
      createClient: async () => client,
      createAdminClient: () => client,
      revalidatePath: () => {},
      notifyAdmins: async () => ({ ok: true, sentCount: 1 }),
      createNotification: async () => ({ ok: true, sentCount: 1 }),
    });

    assert.equal(res.success, false);
    assert.equal(res.error, "يرجى اختيار نوع الشحنة (زراعية أو صناعية).");
    assert.equal(insertedShipments.length, 0);
  });
});

describe("Choice card CSS rules in globals.css", () => {
  it("defines distinct selected accent border/tint, visible focus ring, and error border using semantic tokens", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "src/styles/globals.css"),
      "utf8",
    );

    assert.match(
      css,
      /\.btn\.ship-choice-card\.ship-choice-card--selected,[\s\S]*?background-color:\s*var\(--color-accent-subtle\);[\s\S]*?border:\s*2px solid var\(--color-accent\);/,
    );
    assert.match(
      css,
      /\.btn\.ship-choice-card:focus-visible\s*\{[\s\S]*?outline:\s*3px solid var\(--color-focus-ring\);/,
    );
    assert.match(
      css,
      /\.btn\.ship-choice-card\.ship-choice-card--error\s*\{[\s\S]*?border-color:\s*var\(--color-danger\);[\s\S]*?background-color:\s*var\(--color-danger-bg\);/,
    );
  });
});
