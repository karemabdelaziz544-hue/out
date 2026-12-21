"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import {
  overrideDutyEstimateAction,
  saveDutyEstimateAction,
  searchTariffLinesAction,
} from "@/lib/tariff/actions";
import {
  calculateEgyptianCustomsDuty,
  requiresNetWeightOrVolume,
} from "@/lib/tariff/calc";
import { findCountryByCode, findCountryByNameOrCode } from "@/config/countries";
import { CountryOriginSelect } from "./country-origin-select";
import { DutyEstimateCard, type DutyEstimateCardData } from "./duty-estimate-card";
import type {
  DutyEstimateWarning,
  ShipmentDutyEstimate,
  TariffLineSearchResult,
} from "@/types";

export interface DraftDutyEstimatePayload {
  tariff_line_id: string | null;
  classification_status: "confirmed" | "pending_review";
  goods_value: string;
  goods_currency: string;
  fx_rate: string;
  fx_rate_date: string;
  freight_amount: string;
  insurance_amount: string;
  net_weight_kg: string;
  origin_country: string;
  origin_country_code: string;
  notes: string;
}

interface DutyEstimateFormProps {
  mode: "standalone" | "shipment" | "override" | "draft_embed";
  shipmentId?: string;
  initialEstimate?: ShipmentDutyEstimate | null;
  defaultFxDate: string;
  defaultOrigin?: string;
  defaultNetWeight?: string;
  onSaved?: (estimate: ShipmentDutyEstimate) => void;
  onDraftChange?: (payload: DraftDutyEstimatePayload | null) => void;
  onCancel?: () => void;
}

interface FieldErrors {
  tariffLine?: string;
  goodsValue?: string;
  fxRate?: string;
  origin?: string;
  netWeight?: string;
}

export function DutyEstimateForm({
  mode,
  shipmentId,
  initialEstimate = null,
  defaultFxDate,
  defaultOrigin = "",
  defaultNetWeight = "",
  onSaved,
  onDraftChange,
  onCancel,
}: DutyEstimateFormProps) {
  const toast = useToast();
  const [isSearching, startSearchTransition] = useTransition();
  const [isSubmitting, startSubmitTransition] = useTransition();

  const initialMatchedOrigin = useMemo(
    () =>
      findCountryByCode(initialEstimate?.origin_country_code) ||
      findCountryByNameOrCode(initialEstimate?.origin_country) ||
      findCountryByNameOrCode(defaultOrigin),
    [initialEstimate?.origin_country_code, initialEstimate?.origin_country, defaultOrigin],
  );

  const initialLine: TariffLineSearchResult | null = useMemo(() => {
    if (initialEstimate?.tariff_line) {
      return initialEstimate.tariff_line;
    }
    if (initialEstimate?.tariff_line_id && initialEstimate.hs_code) {
      return {
        id: initialEstimate.tariff_line_id,
        import_id: initialEstimate.tariff_import_id || "",
        code: initialEstimate.hs_code,
        chapter: initialEstimate.hs_code.slice(0, 2),
        description_ar: initialEstimate.hs_description_ar || "",
        duty_rate_text: initialEstimate.duty_rate_text || "",
        duty_rate_pct: null,
        duty_rate_type: "ad_valorem",
        specific_unit_text: null,
        vat_rate_text: `${initialEstimate.vat_rate_pct}%`,
        vat_rate_pct: initialEstimate.vat_rate_pct,
        schedule_tax_rate_text: initialEstimate.schedule_tax_rate_text,
        schedule_tax_note: null,
        chamber_fee_text: null,
        health_insurance_text: null,
      };
    }
    return null;
  }, [initialEstimate]);

  const [searchQuery, setSearchQuery] = useState(
    initialEstimate?.hs_code || initialEstimate?.hs_description_ar || "",
  );
  const [searchResults, setSearchResults] = useState<TariffLineSearchResult[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  const [selectedLine, setSelectedLine] = useState<TariffLineSearchResult | null>(initialLine);
  const [unknownClassification, setUnknownClassification] = useState(
    initialEstimate?.classification_status === "pending_review",
  );

  const [goodsValue, setGoodsValue] = useState(
    initialEstimate?.goods_value != null ? String(initialEstimate.goods_value) : "",
  );
  const [goodsCurrency, setGoodsCurrency] = useState(
    initialEstimate?.goods_currency || "USD",
  );
  const [fxRate, setFxRate] = useState(
    initialEstimate?.fx_rate != null ? String(initialEstimate.fx_rate) : "50",
  );
  const [fxRateDate, setFxRateDate] = useState(
    initialEstimate?.fx_rate_date || defaultFxDate,
  );
  const [freightAmount, setFreightAmount] = useState(
    initialEstimate?.freight_amount != null ? String(initialEstimate.freight_amount) : "",
  );
  const [insuranceAmount, setInsuranceAmount] = useState(
    initialEstimate?.insurance_amount != null ? String(initialEstimate.insurance_amount) : "",
  );
  const [netWeightKg, setNetWeightKg] = useState(
    initialEstimate?.net_weight_kg != null
      ? String(initialEstimate.net_weight_kg)
      : defaultNetWeight,
  );
  const [originCountryName, setOriginCountryName] = useState(
    initialMatchedOrigin?.nameAr || initialEstimate?.origin_country || "",
  );
  const [originCountryCode, setOriginCountryCode] = useState(
    initialMatchedOrigin?.code || initialEstimate?.origin_country_code || "",
  );
  const [notes, setNotes] = useState(initialEstimate?.notes || "");

  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Debounced input snapshot so numeric edits recompute automatically without UI stutter
  const [debouncedKeyInput, setDebouncedKeyInput] = useState({
    goodsValue,
    fxRate,
    freightAmount,
    insuranceAmount,
    netWeightKg,
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyInput({
        goodsValue,
        fxRate,
        freightAmount,
        insuranceAmount,
        netWeightKg,
      });
    }, 140);
    return () => clearTimeout(timer);
  }, [goodsValue, fxRate, freightAmount, insuranceAmount, netWeightKg]);

  const needsWeight =
    !unknownClassification && requiresNetWeightOrVolume(selectedLine);

  function computeFieldErrors(requireOrigin: boolean): FieldErrors {
    const errs: FieldErrors = {};
    if (!unknownClassification && !selectedLine?.id) {
      errs.tariffLine = "يرجى اختيار بند التعريفة الجمركية أو تفعيل خيار «مش عارف الصنف».";
    }
    const gNum = Number(goodsValue.trim());
    if (!goodsValue.trim() || !Number.isFinite(gNum) || gNum <= 0) {
      errs.goodsValue = "يرجى إدخال قيمة البضاعة (رقم أكبر من صفر).";
    }
    if (goodsCurrency !== "EGP") {
      const fNum = Number(fxRate.trim());
      if (!fxRate.trim() || !Number.isFinite(fNum) || fNum <= 0) {
        errs.fxRate = "يرجى إدخال سعر صرف صالح أكبر من صفر.";
      }
    }
    if (requireOrigin && (!originCountryName.trim() || !originCountryCode.trim())) {
      errs.origin = "يرجى اختيار بلد المنشأ من القائمة.";
    }
    if (needsWeight) {
      const wNum = Number(netWeightKg.trim());
      if (!netWeightKg.trim() || !Number.isFinite(wNum) || wNum <= 0) {
        errs.netWeight =
          "هذا البند مُسعّر بالكيلوجرام أو اللتر؛ يرجى إدخال الوزن الصافي لحساب الرسم النوعي.";
      }
    }
    return errs;
  }

  const visibleErrors: FieldErrors = useMemo(() => {
    if (!hasAttemptedSubmit) return {};
    return computeFieldErrors(mode !== "standalone");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hasAttemptedSubmit,
    unknownClassification,
    selectedLine?.id,
    goodsValue,
    goodsCurrency,
    fxRate,
    originCountryName,
    originCountryCode,
    netWeightKg,
    needsWeight,
    mode,
  ]);

  // Live automatic calculation via pure calc.ts (recomputed whenever debounced inputs or selected line change)
  const liveCalcState: {
    card: DutyEstimateCardData | null;
    warnings: DutyEstimateWarning[];
    error: string | null;
  } = useMemo(() => {
    const hasClassification = unknownClassification || Boolean(selectedLine);
    const valNum = Number(debouncedKeyInput.goodsValue.trim());
    if (!hasClassification || !debouncedKeyInput.goodsValue.trim() || !Number.isFinite(valNum) || valNum <= 0) {
      return { card: null, warnings: [], error: null };
    }

    const effectiveFx = goodsCurrency === "EGP" ? "1" : debouncedKeyInput.fxRate.trim();
    const fxNum = Number(effectiveFx);
    if (!effectiveFx || !Number.isFinite(fxNum) || fxNum <= 0) {
      return { card: null, warnings: [], error: null };
    }

    const res = calculateEgyptianCustomsDuty({
      goods_value: debouncedKeyInput.goodsValue.trim(),
      goods_currency: goodsCurrency,
      fx_rate: effectiveFx,
      freight_amount: debouncedKeyInput.freightAmount.trim() || "0",
      insurance_amount: debouncedKeyInput.insuranceAmount.trim() || "0",
      net_weight_kg: debouncedKeyInput.netWeightKg.trim() || null,
      duty_rate_type: unknownClassification ? "none" : selectedLine!.duty_rate_type,
      duty_rate_pct: unknownClassification ? null : selectedLine!.duty_rate_pct,
      duty_rate_text: unknownClassification ? null : selectedLine!.duty_rate_text,
      specific_unit_text: unknownClassification ? null : selectedLine!.specific_unit_text,
      vat_rate_pct: unknownClassification ? null : selectedLine!.vat_rate_pct,
      schedule_tax_rate_text: unknownClassification
        ? null
        : selectedLine!.schedule_tax_rate_text,
      chamber_fee_text: unknownClassification ? null : selectedLine!.chamber_fee_text,
      health_insurance_text: unknownClassification
        ? null
        : selectedLine!.health_insurance_text,
    });

    if (!res.ok) {
      return { card: null, warnings: [], error: res.error };
    }

    const c = res.data;
    return {
      error: null,
      warnings: c.warnings,
      card: {
        hs_code: selectedLine?.code ?? null,
        hs_description_ar:
          selectedLine?.description_ar ??
          (unknownClassification ? "قيد المراجعة والتصنيف الجمركي" : null),
        classification_status: unknownClassification ? "pending_review" : "confirmed",
        goods_value: c.goods_value,
        goods_currency: c.goods_currency,
        fx_rate: c.fx_rate,
        fx_rate_date: fxRateDate,
        freight_amount: c.freight_amount,
        insurance_amount: c.insurance_amount,
        cif_egp: c.cif_egp,
        net_weight_kg: c.net_weight_kg,
        duty_rate_text: selectedLine?.duty_rate_text ?? null,
        duty_amount: c.duty_amount,
        schedule_tax_rate_text: selectedLine?.schedule_tax_rate_text ?? null,
        schedule_tax_note: selectedLine?.schedule_tax_note ?? null,
        schedule_tax_amount: c.schedule_tax_amount,
        vat_rate_text: selectedLine?.vat_rate_text ?? null,
        vat_rate_pct: c.vat_rate_pct,
        vat_amount: c.vat_amount,
        chamber_fee_text: selectedLine?.chamber_fee_text ?? null,
        chamber_fee_amount: c.chamber_fee_amount,
        health_insurance_text: selectedLine?.health_insurance_text ?? null,
        health_insurance_amount: c.health_insurance_amount,
        withholding_1pct_amount: c.withholding_1pct_amount,
        service_fees_min: c.service_fees_min,
        service_fees_max: c.service_fees_max,
        total_estimated_cash_at_release: c.total_estimated_cash_at_release,
        total_estimated_cost: c.total_estimated_cost,
        origin_country: originCountryName || null,
        origin_country_code: originCountryCode || null,
        notes: notes || null,
      },
    };
  }, [
    unknownClassification,
    selectedLine,
    debouncedKeyInput,
    goodsCurrency,
    fxRateDate,
    originCountryName,
    originCountryCode,
    notes,
  ]);

  function notifyDraft(
    overrides?: Partial<DraftDutyEstimatePayload> & { clear?: boolean },
  ) {
    if (mode !== "draft_embed" || !onDraftChange) return;
    if (overrides?.clear) {
      onDraftChange(null);
      return;
    }

    const nextGoodsValue = overrides?.goods_value ?? goodsValue;
    const nextLineId: string | null =
      overrides && "tariff_line_id" in overrides
        ? overrides.tariff_line_id ?? null
        : selectedLine?.id ?? null;
    const nextStatus =
      overrides?.classification_status ??
      (unknownClassification ? "pending_review" : "confirmed");

    if (!nextGoodsValue.trim() && !nextLineId && nextStatus !== "pending_review") {
      onDraftChange(null);
      return;
    }

    onDraftChange({
      tariff_line_id: nextStatus === "pending_review" ? null : nextLineId,
      classification_status: nextStatus,
      goods_value: nextGoodsValue,
      goods_currency: overrides?.goods_currency ?? goodsCurrency,
      fx_rate:
        (overrides?.goods_currency ?? goodsCurrency) === "EGP"
          ? "1"
          : overrides?.fx_rate ?? fxRate,
      fx_rate_date: overrides?.fx_rate_date ?? fxRateDate,
      freight_amount: overrides?.freight_amount ?? freightAmount,
      insurance_amount: overrides?.insurance_amount ?? insuranceAmount,
      net_weight_kg: overrides?.net_weight_kg ?? netWeightKg,
      origin_country: overrides?.origin_country ?? originCountryName,
      origin_country_code: overrides?.origin_country_code ?? originCountryCode,
      notes: overrides?.notes ?? notes,
    });
  }

  function runSearch(overrideQuery?: string) {
    setSearchMessage(null);
    const trimmed = (overrideQuery ?? searchQuery).trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchMessage("اكتب وصف السلعة بالعربية أو كود البند الجمركي للبحث.");
      return;
    }
    startSearchTransition(async () => {
      try {
        const res = await searchTariffLinesAction(trimmed);
        if (res.success) {
          setSearchResults(res.lines);
          if (res.lines.length === 0) {
            setSearchMessage("لا توجد بنود مطابقة لبحثك؛ جرب كلمات أبسط أو اختر «مش عارف الصنف».");
          }
        } else {
          const msg = res.error || "تعذر البحث حاليًا.";
          setSearchMessage(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر البحث في التعريفة الجمركية حاليًا.");
        setSearchMessage(msg);
        toast.error(msg);
      }
    });
  }

  function buildFormData(): FormData {
    const fd = new FormData();
    if (shipmentId) fd.set("shipment_id", shipmentId);
    fd.set(
      "classification_status",
      unknownClassification ? "pending_review" : "confirmed",
    );
    if (!unknownClassification && selectedLine?.id) {
      fd.set("tariff_line_id", selectedLine.id);
    }
    fd.set("goods_value", goodsValue);
    fd.set("goods_currency", goodsCurrency);
    fd.set("fx_rate", goodsCurrency === "EGP" ? "1" : fxRate);
    fd.set("fx_rate_date", fxRateDate);
    if (freightAmount.trim()) fd.set("freight_amount", freightAmount);
    if (insuranceAmount.trim()) fd.set("insurance_amount", insuranceAmount);
    if (netWeightKg.trim()) fd.set("net_weight_kg", netWeightKg);
    if (originCountryName.trim()) fd.set("origin_country", originCountryName.trim());
    if (originCountryCode.trim()) fd.set("origin_country_code", originCountryCode.trim());
    if (notes.trim()) fd.set("notes", notes);
    return fd;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "draft_embed" || mode === "standalone") return;

    setHasAttemptedSubmit(true);
    setFeedback(null);

    const validation = computeFieldErrors(true);
    if (Object.keys(validation).length > 0) {
      const msg = "يرجى استكمال الحقول الإلزامية المحددة قبل حفظ التقدير الجمركي.";
      setFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }

    const fd = buildFormData();
    startSubmitTransition(async () => {
      try {
        const actionFn =
          mode === "override" ? overrideDutyEstimateAction : saveDutyEstimateAction;
        const res = await actionFn(fd);
        if (res.success && res.estimate) {
          toast.success(res.message || "تم حفظ التقدير الجمركي بنجاح.");
          onSaved?.(res.estimate);
        } else {
          const msg = res.error || "تعذر حفظ التقدير الجمركي.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حفظ التقدير الجمركي.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  const fieldsBody = (
    <div className="ship-stack ship-stack--md" dir="rtl">
      {feedback && (
        <div
          role="alert"
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            backgroundColor:
              feedback.type === "success"
                ? "var(--color-success-bg)"
                : "var(--color-danger-bg)",
            border: `1px solid ${
              feedback.type === "success"
                ? "var(--color-success-border)"
                : "var(--color-danger-border)"
            }`,
            color:
              feedback.type === "success"
                ? "var(--color-success)"
                : "var(--color-danger)",
            fontSize: "var(--font-size-xs)",
            fontWeight: 700,
          }}
        >
          {feedback.text}
        </div>
      )}

      {/* 1. Tariff Classification Search & Immediate Rates Snapshot */}
      <div
        style={{
          padding: "var(--space-3) var(--space-4)",
          borderRadius: "var(--radius-md)",
          border: `1px solid ${
            visibleErrors.tariffLine ? "var(--color-danger)" : "var(--color-border)"
          }`,
          backgroundColor: "var(--color-surface-raised)",
        }}
        className="ship-stack ship-stack--sm"
      >
        <div className="ship-row ship-row--between ship-row--wrap">
          <strong style={{ fontSize: "var(--font-size-sm)" }}>
            1. التصنيف الجمركي (البند / الوصف){" "}
            <span style={{ color: "var(--color-danger)" }}>*</span>
          </strong>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              fontSize: "var(--font-size-xs)",
              fontWeight: 700,
              cursor: "pointer",
              color: unknownClassification
                ? "var(--color-warning)"
                : "var(--color-text-secondary)",
            }}
          >
            <input
              type="checkbox"
              checked={unknownClassification}
              onChange={(e) => {
                const checked = e.target.checked;
                setUnknownClassification(checked);
                if (checked) setSelectedLine(null);
                notifyDraft({
                  classification_status: checked ? "pending_review" : "confirmed",
                  tariff_line_id: checked ? null : selectedLine?.id ?? null,
                });
              }}
              disabled={isSubmitting}
            />
            <span>مش عارف الصنف (طلب مراجعة البند)</span>
          </label>
        </div>

        {!unknownClassification ? (
          <>
            <div className="ship-row ship-row--wrap" style={{ gap: "0.5rem" }}>
              <input
                type="text"
                className="ship-input"
                style={{ flex: "1 1 240px" }}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    runSearch();
                  }
                }}
                placeholder="ابحث بالوصف بالعربي (مثل: حاسبات، قطع غيار) أو كود البند..."
                aria-label="البحث عن البند الجمركي"
                disabled={isSubmitting}
              />
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => runSearch()}
                isLoading={isSearching}
                disabled={isSubmitting}
              >
                <DynamicIcon name="Search" size={16} />
                <span>بحث في التعريفة</span>
              </Button>
            </div>

            {selectedLine && (
              <div
                style={{
                  padding: "var(--space-3)",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-accent-subtle)",
                  border: "1px solid var(--color-accent-border)",
                  fontSize: "var(--font-size-xs)",
                }}
                className="ship-stack ship-stack--sm"
              >
                <div className="ship-row ship-row--between ship-row--wrap">
                  <div>
                    <strong dir="ltr" className="ship-ltr">
                      {selectedLine.code}
                    </strong>{" "}
                    — {selectedLine.description_ar}
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setSelectedLine(null);
                      notifyDraft({ tariff_line_id: null });
                    }}
                  >
                    تغيير
                  </Button>
                </div>

                {/* Printed tariff rates immediately visible upon picking a line */}
                <div className="ship-grid ship-grid--3">
                  <div
                    style={{
                      padding: "0.4rem 0.6rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <span className="ship-label-muted" style={{ display: "block" }}>
                      ضريبة الوارد المطبوعة
                    </span>
                    <strong>{selectedLine.duty_rate_text || "غير محددة"}</strong>
                  </div>
                  <div
                    style={{
                      padding: "0.4rem 0.6rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <span className="ship-label-muted" style={{ display: "block" }}>
                      ضريبة القيمة المضافة
                    </span>
                    <strong>
                      {selectedLine.vat_rate_text ||
                        (selectedLine.vat_rate_pct != null
                          ? `${selectedLine.vat_rate_pct}%`
                          : "14% (السعر العام)")}
                    </strong>
                  </div>
                  <div
                    style={{
                      padding: "0.4rem 0.6rem",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                    }}
                  >
                    <span className="ship-label-muted" style={{ display: "block" }}>
                      ضريبة الجدول / الرسوم الإضافية
                    </span>
                    <strong>
                      {selectedLine.schedule_tax_rate_text || "لا يوجد"}
                      {selectedLine.chamber_fee_text
                        ? ` • غرفة: ${selectedLine.chamber_fee_text}`
                        : ""}
                      {selectedLine.health_insurance_text
                        ? ` • تأمين صحي: ${selectedLine.health_insurance_text}`
                        : ""}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {searchMessage && (
              <p className="ship-label-muted" style={{ margin: 0 }}>
                {searchMessage}
              </p>
            )}

            {searchResults.length > 0 && (
              <div
                style={{
                  maxHeight: "220px",
                  overflowY: "auto",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-surface)",
                }}
              >
                {searchResults.map((line) => {
                  const isSelected = selectedLine?.id === line.id;
                  return (
                    <div
                      key={line.id}
                      style={{
                        padding: "0.6rem 0.75rem",
                        borderBottom: "1px solid var(--color-border)",
                        backgroundColor: isSelected
                          ? "var(--color-accent-subtle)"
                          : "transparent",
                      }}
                      className="ship-row ship-row--between ship-row--wrap"
                    >
                      <div style={{ flex: "1 1 240px" }}>
                        <div className="ship-row ship-row--wrap" style={{ gap: "0.45rem" }}>
                          <strong
                            dir="ltr"
                            className="ship-ltr"
                            style={{
                              fontFamily: "var(--font-family-mono)",
                              fontSize: "var(--font-size-xs)",
                            }}
                          >
                            {line.code}
                          </strong>
                          <span className="ship-badge">
                            وارد: {line.duty_rate_text || "بدون فئة"}
                          </span>
                          <span className="ship-label-muted">
                            ق.م: {line.vat_rate_text || (line.vat_rate_pct != null ? `${line.vat_rate_pct}%` : "14%")}
                          </span>
                          {line.schedule_tax_rate_text && (
                            <span className="ship-label-muted">
                              جدول: {line.schedule_tax_rate_text}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: "var(--font-size-xs)",
                            color: "var(--color-text-primary)",
                            marginTop: "0.2rem",
                          }}
                        >
                          {line.description_ar}
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant={isSelected ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => {
                          setSelectedLine(line);
                          setSearchResults([]);
                          notifyDraft({
                            classification_status: "confirmed",
                            tariff_line_id: line.id,
                          });
                        }}
                      >
                        {isSelected ? "مختار ✓" : "اختيار"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        ) : (
          <p className="ship-label-muted" style={{ margin: 0 }}>
            سيتم حفظ التقدير بحالة <strong>قيد مراجعة البند (pending_review)</strong> لحين
            تحديد البند الجمركي من فريق التخليص.
          </p>
        )}

        {visibleErrors.tariffLine && (
          <p
            role="alert"
            style={{
              margin: 0,
              fontSize: "var(--font-size-xs)",
              color: "var(--color-danger)",
              fontWeight: 600,
            }}
          >
            {visibleErrors.tariffLine}
          </p>
        )}
      </div>

      {/* 2. Valuation, FX Rate, Origin & Optional Logistics Inputs */}
      <div className="ship-grid ship-grid--3">
        <div className="ship-field">
          <label className="ship-label" htmlFor={`goods-val-${mode}`}>
            قيمة البضاعة <span style={{ color: "var(--color-danger)" }}>*</span>
          </label>
          <input
            id={`goods-val-${mode}`}
            type="number"
            min="0"
            step="0.01"
            className={
              visibleErrors.goodsValue
                ? "ship-input ship-input--error ship-ltr"
                : "ship-input ship-ltr"
            }
            dir="ltr"
            aria-invalid={Boolean(visibleErrors.goodsValue)}
            value={goodsValue}
            onChange={(e) => {
              setGoodsValue(e.target.value);
              notifyDraft({ goods_value: e.target.value });
            }}
            placeholder="مثال: 25000"
            disabled={isSubmitting}
          />
          {visibleErrors.goodsValue && (
            <p
              role="alert"
              style={{
                marginTop: "0.3rem",
                marginBottom: 0,
                fontSize: "var(--font-size-xs)",
                color: "var(--color-danger)",
                fontWeight: 600,
              }}
            >
              {visibleErrors.goodsValue}
            </p>
          )}
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`goods-curr-${mode}`}>
            العملة
          </label>
          <select
            id={`goods-curr-${mode}`}
            className="ship-select"
            value={goodsCurrency}
            onChange={(e) => {
              const nextCurr = e.target.value;
              setGoodsCurrency(nextCurr);
              const nextFx =
                nextCurr === "EGP" ? "1" : fxRate === "1" ? "50" : fxRate;
              setFxRate(nextFx);
              notifyDraft({ goods_currency: nextCurr, fx_rate: nextFx });
            }}
            disabled={isSubmitting}
          >
            <option value="USD">دولار أمريكي (USD)</option>
            <option value="EUR">يورو (EUR)</option>
            <option value="EGP">جنيه مصري (EGP)</option>
            <option value="SAR">ريال سعودي (SAR)</option>
            <option value="AED">درهم إماراتي (AED)</option>
            <option value="CNY">يوان صيني (CNY)</option>
          </select>
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`fx-rate-${mode}`}>
            سعر الصرف (بالجنيه){" "}
            {goodsCurrency !== "EGP" && (
              <span style={{ color: "var(--color-danger)" }}>*</span>
            )}
          </label>
          <input
            id={`fx-rate-${mode}`}
            type="number"
            min="0.000001"
            step="0.0001"
            className={
              visibleErrors.fxRate
                ? "ship-input ship-input--error ship-ltr"
                : "ship-input ship-ltr"
            }
            dir="ltr"
            aria-invalid={Boolean(visibleErrors.fxRate)}
            value={goodsCurrency === "EGP" ? "1" : fxRate}
            onChange={(e) => {
              setFxRate(e.target.value);
              notifyDraft({ fx_rate: e.target.value });
            }}
            disabled={goodsCurrency === "EGP" || isSubmitting}
          />
          {visibleErrors.fxRate && (
            <p
              role="alert"
              style={{
                marginTop: "0.3rem",
                marginBottom: 0,
                fontSize: "var(--font-size-xs)",
                color: "var(--color-danger)",
                fontWeight: 600,
              }}
            >
              {visibleErrors.fxRate}
            </p>
          )}
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`fx-date-${mode}`}>
            تاريخ سعر الصرف
          </label>
          <input
            id={`fx-date-${mode}`}
            type="date"
            className="ship-input ship-ltr"
            dir="ltr"
            value={fxRateDate}
            onChange={(e) => {
              setFxRateDate(e.target.value);
              notifyDraft({ fx_rate_date: e.target.value });
            }}
            disabled={isSubmitting}
          />
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`freight-${mode}`}>
            تكلفة الشحن (بنفس العملة)
          </label>
          <input
            id={`freight-${mode}`}
            type="number"
            min="0"
            step="0.01"
            className="ship-input ship-ltr"
            dir="ltr"
            value={freightAmount}
            onChange={(e) => {
              setFreightAmount(e.target.value);
              notifyDraft({ freight_amount: e.target.value });
            }}
            placeholder="0"
            disabled={isSubmitting}
          />
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`insurance-${mode}`}>
            التأمين (بنفس العملة)
          </label>
          <input
            id={`insurance-${mode}`}
            type="number"
            min="0"
            step="0.01"
            className="ship-input ship-ltr"
            dir="ltr"
            value={insuranceAmount}
            onChange={(e) => {
              setInsuranceAmount(e.target.value);
              notifyDraft({ insurance_amount: e.target.value });
            }}
            placeholder="0"
            disabled={isSubmitting}
          />
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`net-weight-${mode}`}>
            {needsWeight ? (
              <>
                الوزن الصافي (كجم / لتر){" "}
                <span style={{ color: "var(--color-danger)" }}>*</span>
              </>
            ) : (
              "الوزن الصافي (اختياري)"
            )}
          </label>
          <input
            id={`net-weight-${mode}`}
            type="number"
            min="0"
            step="0.001"
            className={
              visibleErrors.netWeight
                ? "ship-input ship-input--error ship-ltr"
                : "ship-input ship-ltr"
            }
            dir="ltr"
            aria-invalid={Boolean(visibleErrors.netWeight)}
            value={netWeightKg}
            onChange={(e) => {
              setNetWeightKg(e.target.value);
              notifyDraft({ net_weight_kg: e.target.value });
            }}
            placeholder="مثال: 500"
            disabled={isSubmitting}
          />
          {visibleErrors.netWeight && (
            <p
              role="alert"
              style={{
                marginTop: "0.3rem",
                marginBottom: 0,
                fontSize: "var(--font-size-xs)",
                color: "var(--color-danger)",
                fontWeight: 600,
              }}
            >
              {visibleErrors.netWeight}
            </p>
          )}
        </div>

        <CountryOriginSelect
          id={`origin-country-${mode}`}
          valueCode={originCountryCode}
          valueName={originCountryName}
          required={mode !== "standalone"}
          error={visibleErrors.origin || null}
          disabled={isSubmitting}
          onChange={(country) => {
            const nextName = country?.nameAr || "";
            const nextCode = country?.code || "";
            setOriginCountryName(nextName);
            setOriginCountryCode(nextCode);
            notifyDraft({
              origin_country: nextName,
              origin_country_code: nextCode,
            });
          }}
        />
      </div>

      <div className="ship-field">
        <label className="ship-label" htmlFor={`notes-${mode}`}>
          ملاحظات إضافية (اختياري)
        </label>
        <textarea
          id={`notes-${mode}`}
          rows={2}
          className="ship-textarea"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            notifyDraft({ notes: e.target.value });
          }}
          placeholder="أي تفاصيل حول التقييم أو الفاتورة..."
          disabled={isSubmitting}
        />
      </div>

      {liveCalcState.error && (
        <div
          role="alert"
          style={{
            padding: "var(--space-2) var(--space-3)",
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--color-warning-bg)",
            border: "1px solid var(--color-warning-border)",
            color: "var(--color-warning)",
            fontSize: "var(--font-size-xs)",
            fontWeight: 600,
          }}
        >
          {liveCalcState.error}
        </div>
      )}

      {mode === "draft_embed" ? (
        <div className="ship-row ship-row--between ship-row--wrap">
          <span className="ship-label-muted">
            يُحدَّث التقدير تلقائيًا وتُحفظ نتيجته عند حفظ أو إرسال الشحنة (اختياري بالكامل).
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedLine(null);
              setUnknownClassification(false);
              setGoodsValue("");
              setFreightAmount("");
              setInsuranceAmount("");
              setNotes("");
              setOriginCountryName("");
              setOriginCountryCode("");
              notifyDraft({ clear: true });
            }}
          >
            مسح بيانات التقدير
          </Button>
        </div>
      ) : mode === "standalone" ? (
        <p className="ship-label-muted" style={{ margin: 0 }}>
          يتم التحديث والحساب تلقائيًا فور اختيار البند وإدخال قيمة البضاعة وسعر الصرف دون الحاجة لأي خطوة إضافية.
        </p>
      ) : (
        <div className="ship-row ship-row--wrap" style={{ gap: "0.75rem" }}>
          <Button
            type="submit"
            variant="primary"
            size="md"
            isLoading={isSubmitting}
            disabled={isSubmitting}
          >
            <DynamicIcon name="Calculator" size={16} />
            <span>
              {mode === "override" ? "اعتماد وتحديث التقدير" : "حفظ التقدير الجمركي"}
            </span>
          </Button>
          {onCancel && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onCancel}
              disabled={isSubmitting}
            >
              إلغاء
            </Button>
          )}
        </div>
      )}
    </div>
  );

  if (mode === "draft_embed") {
    return (
      <div className="ship-stack ship-stack--md">
        {fieldsBody}
        {liveCalcState.card && (
          <DutyEstimateCard
            estimate={liveCalcState.card}
            warnings={liveCalcState.warnings}
          />
        )}
      </div>
    );
  }

  return (
    <div className="ship-stack ship-stack--md">
      <form noValidate onSubmit={handleSubmit} className="ship-card ship-stack ship-stack--md">
        {fieldsBody}
      </form>

      {liveCalcState.card && (
        <DutyEstimateCard
          estimate={liveCalcState.card}
          warnings={liveCalcState.warnings}
        />
      )}
    </div>
  );
}
