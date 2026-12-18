import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateEgyptianCustomsDuty,
  requiresNetWeightOrVolume,
} from "../calc";
import {
  COUNTRIES_AR,
  filterCountriesByQuery,
  findCountryByCode,
  findCountryByNameOrCode,
} from "../../../config/countries";
import {
  buildTariffSearchText,
  isValidHsCodeFormat,
  normalizeArabicForTariffSearch,
  normalizeHsCode,
} from "../normalize";
import { diffTariffLines, parseAndValidateTariffLines } from "../importer";

describe("Egyptian Customs Duty Calculator (calc.ts)", () => {
  it("computes 10% ad valorem duty on 1,000,000 CIF -> 100,000 duty and 154,000 VAT (Option A)", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: 1_000_000,
      goods_currency: "EGP",
      fx_rate: 1,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 10,
      vat_rate_pct: 14,
    });

    assert.equal(res.ok, true);
    assert.equal(res.data.cif_egp, 1_000_000);
    assert.equal(res.data.duty_amount, 100_000);
    assert.equal(res.data.vat_rate_pct, 14);
    assert.equal(res.data.vat_amount, 154_000);
    assert.equal(res.data.withholding_1pct_amount, 10_000);
    // Option A: cash includes withholding, cost excludes creditable withholding
    assert.equal(res.data.total_estimated_cost, 254_000);
    assert.equal(res.data.total_estimated_cash_at_release, 264_000);
    assert.equal(res.data.service_fees_min, 250);
    assert.equal(res.data.service_fees_max, 10_000);
    assert.equal(res.data.warnings.length, 0);
  });

  it("computes 60% ad valorem duty line accurately", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: 10_000,
      goods_currency: "USD",
      fx_rate: 50,
      freight_amount: 1_000,
      insurance_amount: 500,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 60,
      vat_rate_pct: 14,
    });

    assert.equal(res.ok, true);
    // (10,000 + 1,000 + 500) * 50 = 575,000 CIF
    assert.equal(res.data.cif_egp, 575_000);
    // 60% of 575,000 = 345,000 duty
    assert.equal(res.data.duty_amount, 345_000);
    // 14% of (575,000 + 345,000 = 920,000) = 128,800 VAT
    assert.equal(res.data.vat_amount, 128_800);
    assert.equal(res.data.withholding_1pct_amount, 5_750);
    assert.equal(res.data.total_estimated_cost, 473_800);
    assert.equal(res.data.total_estimated_cash_at_release, 479_550);
  });

  it("computes 0% ad valorem duty line cleanly", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: 100_000,
      fx_rate: 1,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 0,
      vat_rate_pct: 14,
    });

    assert.equal(res.ok, true);
    assert.equal(res.data.duty_amount, 0);
    assert.equal(res.data.vat_amount, 14_000);
    assert.equal(res.data.withholding_1pct_amount, 1_000);
    assert.equal(res.data.total_estimated_cost, 14_000);
    assert.equal(res.data.total_estimated_cash_at_release, 15_000);
  });

  it("computes schedule tax on (CIF + duty) and folds it into VAT base", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: 100_000,
      fx_rate: 1,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 10,
      schedule_tax_rate_text: "5%",
      vat_rate_pct: 14,
    });

    assert.equal(res.ok, true);
    // CIF = 100,000; Duty = 10,000 -> base = 110,000
    // Schedule 5% of 110,000 = 5,500
    assert.equal(res.data.duty_amount, 10_000);
    assert.equal(res.data.schedule_tax_amount, 5_500);
    // VAT 14% of (100,000 + 10,000 + 5,500 = 115,500) = 16,170
    assert.equal(res.data.vat_amount, 16_170);
    assert.equal(res.data.withholding_1pct_amount, 1_000);
    assert.equal(res.data.total_estimated_cost, 31_670);
    assert.equal(res.data.total_estimated_cash_at_release, 32_670);
  });

  it("computes specific per-kg duty when net_weight_kg is supplied and errors when missing", () => {
    const missing = calculateEgyptianCustomsDuty({
      goods_value: 50_000,
      fx_rate: 1,
      duty_rate_type: "specific",
      duty_rate_pct: 25,
      specific_unit_text: "25 جنيه / كجم",
      net_weight_kg: null,
      vat_rate_pct: 14,
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.errorCode, "missing_net_weight");
    }

    const withWeight = calculateEgyptianCustomsDuty({
      goods_value: 50_000,
      fx_rate: 1,
      duty_rate_type: "specific",
      duty_rate_pct: 25,
      specific_unit_text: "25 جنيه / كجم",
      net_weight_kg: 120.5,
      vat_rate_pct: 14,
    });
    assert.equal(withWeight.ok, true);
    if (withWeight.ok) {
      // 25 * 120.5 = 3012.50
      assert.equal(withWeight.data.duty_amount, 3012.5);
      // VAT 14% of (50,000 + 3,012.50 = 53,012.50) = 7421.75
      assert.equal(withWeight.data.vat_amount, 7421.75);
      assert.equal(withWeight.data.withholding_1pct_amount, 500);
      assert.equal(withWeight.data.total_estimated_cost, 10434.25);
      assert.equal(withWeight.data.total_estimated_cash_at_release, 10934.25);
    }
  });

  it("defaults null VAT rate to 14% and sets general_vat_applied warning", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: 10_000,
      fx_rate: 1,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 10,
      vat_rate_pct: null,
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.data.vat_rate_pct, 14);
      assert.equal(res.data.vat_amount, 1_540);
      assert.ok(res.data.warnings.some((w) => w.code === "general_vat_applied"));
    }
  });

  it("sets duty = 0 and an Arabic warning for discount and none duty types", () => {
    const discountRes = calculateEgyptianCustomsDuty({
      goods_value: 20_000,
      fx_rate: 1,
      duty_rate_type: "discount",
      duty_rate_text: "تخفيض 50%",
      vat_rate_pct: 14,
    });
    assert.equal(discountRes.ok, true);
    if (discountRes.ok) {
      assert.equal(discountRes.data.duty_amount, 0);
      assert.ok(discountRes.data.warnings.some((w) => w.code === "duty_discount_not_computed"));
    }

    const noneRes = calculateEgyptianCustomsDuty({
      goods_value: 20_000,
      fx_rate: 1,
      duty_rate_type: "none",
      duty_rate_text: "",
      vat_rate_pct: 14,
    });
    assert.equal(noneRes.ok, true);
    if (noneRes.ok) {
      assert.equal(noneRes.data.duty_amount, 0);
      assert.ok(noneRes.data.warnings.some((w) => w.code === "duty_none_or_exempt"));
    }
  });

  it("avoids floating-point drift on 1,000,000.01 goods value", () => {
    const res = calculateEgyptianCustomsDuty({
      goods_value: "1000000.01",
      goods_currency: "EGP",
      fx_rate: 1,
      duty_rate_type: "ad_valorem",
      duty_rate_pct: 10,
      vat_rate_pct: 14,
    });

    assert.equal(res.ok, true);
    if (res.ok) {
      // CIF = 1000000.01 -> 100000001 piastres
      assert.equal(res.data.cif_egp, 1_000_000.01);
      // Duty 10% = 100000.001 -> rounded half-up to 100000.00
      assert.equal(res.data.duty_amount, 100_000);
      // VAT 14% of 1100000.01 = 154000.0014 -> 154000.00
      assert.equal(res.data.vat_amount, 154_000);
      // Withholding 1% of 1000000.01 = 10000.0001 -> 10000.00
      assert.equal(res.data.withholding_1pct_amount, 10_000);
      assert.equal(res.data.total_estimated_cost, 254_000);
      assert.equal(res.data.total_estimated_cash_at_release, 264_000);
      // Exact two-decimal string invariance check
      assert.equal(Number.isInteger(Math.round(res.data.cif_egp * 100)), true);
    }
  });
});

describe("Tariff Arabic normalization and importer helpers", () => {
  it("normalizes Arabic diacritics, tatweel, alef forms, yaa, taa marbuta, and digits", () => {
    assert.equal(
      normalizeArabicForTariffSearch("أَجْهِزَة إِلكترونية مَصْرِيَّة ١٢٣ ـ أخرى"),
      "اجهزه الكترونيه مصريه 123 اخري",
    );
    assert.equal(isValidHsCodeFormat("84/71/30/00/00"), true);
    assert.equal(isValidHsCodeFormat("8471300000"), false);
    assert.equal(normalizeHsCode("8471300000"), "84/71/30/00/00");
    assert.equal(
      buildTariffSearchText("84/71/30/00/00", "حاسبات آلية محمولة"),
      "84/71/30/00/00 8471300000 حاسبات اليه محموله",
    );
  });

  it("validates lines, computes summary, and detects added/removed/rate-changed in diff", () => {
    const parsed = parseAndValidateTariffLines([
      {
        code: "84/71/30/00/00",
        description_ar: "أجهزة معالجة بيانات آلية محمولة",
        duty_rate_text: "2%",
      },
      {
        code: "87/03/23/11/00",
        description_ar: "سيارات ركوب",
        duty_rate_text: "135%",
        vat_rate_text: "14%",
        schedule_tax_rate_text: "15%",
      },
      {
        code: "01/01/21/00/00",
        description_ar: "خيول أصيلة",
        duty_rate_text: "",
      },
      {
        code: "17/01/14/00/00",
        description_ar: "سكر قصب خام",
        duty_rate_text: "25 جنيه / كجم",
        specific_unit_text: "25 جنيه / كجم",
      },
    ]);

    assert.equal(parsed.summary.totalLines, 4);
    assert.equal(parsed.summary.linesWithNoDutyEntry, 1);
    assert.equal(parsed.summary.linesWithNonPercentageDuty, 1);

    const diff = diffTariffLines(
      [
        {
          code: "84/71/30/00/00",
          duty_rate_text: "5%",
          duty_rate_pct: 5,
          vat_rate_text: null,
          schedule_tax_rate_text: null,
        },
        {
          code: "99/99/99/99/99",
          duty_rate_text: "10%",
          duty_rate_pct: 10,
          vat_rate_text: null,
          schedule_tax_rate_text: null,
        },
      ],
      parsed.lines,
    );

    assert.deepEqual(diff.added, ["01/01/21/00/00", "17/01/14/00/00", "87/03/23/11/00"]);
    assert.deepEqual(diff.removed, ["99/99/99/99/99"]);
    assert.deepEqual(diff.rateChanged, [
      { code: "84/71/30/00/00", oldRate: "5%", newRate: "2%" },
    ]);
  });

  it("parses compact customs.gov.eg JSON lines (c/ch/d/dn/vn/tx/ix) preserving 0% VAT, specific duties, table tax, chamber/health levies, agreements, and missing duty", () => {
    const parsed = parseAndValidateTariffLines([
      {
        c: "01/01/21/00/00",
        ch: "01",
        d: "خيول أصيلة للإنسال ، حية .",
        dn: 5.0,
        vn: 0.0,
        tx: [
          { t: "tax", le: "Import Duty", la: "ضريبة الوارد", r: "5%", rn: null },
          { t: "tax", le: "VAT", la: "ضريبة قيمه مضافه", r: "0%", rn: null },
          { t: "agreement", le: "MERCOSUR Agreement", la: "اتفاقية أمريكا اللاتينية الميركسور", r: "50% تخفيض", rn: null },
        ],
        ix: [{ c: "ق3034", t: "ترخيص بيطري" }],
      },
      {
        c: "24/01/10/00/10",
        ch: "24",
        d: "تبغ غير مصنوع",
        dn: 9,
        vn: 14,
        tx: [
          { t: "tax", le: "Import Duty", la: "ضريبة الوارد", r: "9 جنية لكل كيلو جرام صافى", rn: null },
          { t: "tax", le: "Table Tax", la: "ضريبة الجدول", r: "150%", rn: "من القيمة + ر.ض.جمركية" },
          { t: "tax", le: "Tobacco Chamber Fee", la: "رسم محصلة لحساب غرفة دخان", r: "0.5%", rn: null },
          { t: "tax", le: "Health Insurance Levy", la: "تامين صحى وزارة الصحة", r: "10%", rn: null },
        ],
      },
      {
        c: "27/10/19/00/00",
        ch: "27",
        d: "بند بدون ضريبة وارد محددة",
        dn: null,
        vn: null,
        tx: [],
      },
    ]);

    assert.equal(parsed.summary.totalLines, 3);
    assert.equal(parsed.summary.linesWithNoDutyEntry, 1);
    assert.equal(parsed.summary.linesWithNonPercentageDuty, 1);

    const horse = parsed.lines[0];
    assert.equal(horse.duty_rate_type, "ad_valorem");
    assert.equal(horse.duty_rate_pct, 5);
    assert.equal(horse.vat_rate_pct, 0);
    assert.equal(horse.vat_rate_text, "0%");
    assert.equal(horse.agreements.length, 1);
    assert.equal(horse.instructions.length, 1);

    const tobacco = parsed.lines[1];
    assert.equal(tobacco.duty_rate_type, "specific");
    assert.equal(tobacco.duty_rate_pct, 9);
    assert.equal(tobacco.specific_unit_text, "9 جنية لكل كيلو جرام صافى");
    assert.equal(tobacco.schedule_tax_rate_text, "150%");
    assert.equal(tobacco.chamber_fee_text, "0.5%");
    assert.equal(tobacco.health_insurance_text, "10%");

    const missingDuty = parsed.lines[2];
    assert.equal(missingDuty.duty_rate_type, "none");
    assert.equal(missingDuty.duty_rate_pct, null);
  });

  it("provides full Arabic country catalog with Arabic + ISO search and detects per-kg/litre weight requirement", () => {
    assert.ok(COUNTRIES_AR.length >= 240);
    assert.equal(findCountryByCode("cn")?.nameAr, "الصين");
    assert.equal(findCountryByNameOrCode("الصين")?.code, "CN");
    assert.equal(filterCountriesByQuery("صين")[0]?.code, "CN");
    assert.equal(filterCountriesByQuery("DE")[0]?.code, "DE");

    assert.equal(
      requiresNetWeightOrVolume({ duty_rate_type: "ad_valorem", duty_rate_text: "10%" }),
      false,
    );
    assert.equal(
      requiresNetWeightOrVolume({
        duty_rate_type: "specific",
        duty_rate_text: "9 جنية لكل كيلو جرام صافى",
      }),
      true,
    );
    assert.equal(
      requiresNetWeightOrVolume({
        duty_rate_type: "none",
        specific_unit_text: "15 جنية لكل لتر سائل",
      }),
      true,
    );
  });
});
