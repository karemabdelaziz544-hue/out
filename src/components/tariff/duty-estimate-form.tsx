"use client";

import React, { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import {
  overrideDutyEstimateAction,
  previewDutyEstimateAction,
  saveDutyEstimateAction,
  searchTariffLinesAction,
} from "@/lib/tariff/actions";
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
  const [isSearching, startSearchTransition] = useTransition();
  const [isSubmitting, startSubmitTransition] = useTransition();

  const [searchQuery, setSearchQuery] = useState(
    initialEstimate?.hs_code || initialEstimate?.hs_description_ar || "",
  );
  const [searchResults, setSearchResults] = useState<TariffLineSearchResult[]>([]);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);

  const [selectedLine, setSelectedLine] = useState<TariffLineSearchResult | null>(
    initialEstimate?.tariff_line_id && initialEstimate.hs_code
      ? {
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
        }
      : null,
  );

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
  const [originCountry, setOriginCountry] = useState(
    initialEstimate?.origin_country || defaultOrigin,
  );
  const [notes, setNotes] = useState(initialEstimate?.notes || "");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [previewData, setPreviewData] = useState<DutyEstimateCardData | null>(null);
  const [previewWarnings, setPreviewWarnings] = useState<DutyEstimateWarning[]>([]);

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
      origin_country: overrides?.origin_country ?? originCountry,
      notes: overrides?.notes ?? notes,
    });
  }

  function runSearch() {
    setSearchMessage(null);
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      setSearchResults([]);
      setSearchMessage("اكتب وصف السلعة بالعربية أو كود البند الجمركي للبحث.");
      return;
    }
    startSearchTransition(async () => {
      const res = await searchTariffLinesAction(trimmed);
      if (res.success) {
        setSearchResults(res.lines);
        if (res.lines.length === 0) {
          setSearchMessage("لا توجد بنود مطابقة لبحثك؛ جرب كلمات أبسط أو اختر «مش عارف الصنف».");
        }
      } else {
        setSearchMessage(res.error || "تعذر البحث حاليًا.");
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
    if (originCountry.trim()) fd.set("origin_country", originCountry);
    if (notes.trim()) fd.set("notes", notes);
    return fd;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "draft_embed") return;

    setFeedback(null);
    const fd = buildFormData();

    startSubmitTransition(async () => {
      if (mode === "standalone") {
        const res = await previewDutyEstimateAction(fd);
        if (res.success && res.preview) {
          setPreviewData(res.preview);
          setPreviewWarnings(res.warnings || []);
        } else {
          setFeedback({
            type: "error",
            text: res.error || "تعذر حساب التقدير الجمركي.",
          });
        }
        return;
      }

      const actionFn =
        mode === "override" ? overrideDutyEstimateAction : saveDutyEstimateAction;
      const res = await actionFn(fd);
      if (res.success && res.estimate) {
        setFeedback({
          type: "success",
          text: res.message || "تم حفظ التقدير الجمركي بنجاح.",
        });
        setPreviewWarnings(res.warnings || []);
        onSaved?.(res.estimate);
      } else {
        setFeedback({
          type: "error",
          text: res.error || "تعذر حفظ التقدير الجمركي.",
        });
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

      {/* Tariff Classification Search & "مش عارف الصنف" toggle */}
      <div
        style={{
          padding: "var(--space-3) var(--space-4)",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--color-border)",
          backgroundColor: "var(--color-surface-raised)",
        }}
        className="ship-stack ship-stack--sm"
      >
        <div className="ship-row ship-row--between ship-row--wrap">
          <strong style={{ fontSize: "var(--font-size-sm)" }}>
            1. التصنيف الجمركي (البند / الوصف)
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
                onClick={runSearch}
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
                  padding: "var(--space-2) var(--space-3)",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-accent-subtle)",
                  border: "1px solid var(--color-accent-border)",
                  fontSize: "var(--font-size-xs)",
                }}
                className="ship-row ship-row--between ship-row--wrap"
              >
                <div>
                  <strong dir="ltr" className="ship-ltr">
                    {selectedLine.code}
                  </strong>{" "}
                  — {selectedLine.description_ar}{" "}
                  <span style={{ color: "var(--color-text-secondary)" }}>
                    ({selectedLine.duty_rate_text || "بدون فئة"})
                  </span>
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
                        <div className="ship-row" style={{ gap: "0.5rem" }}>
                          <strong
                            dir="ltr"
                            className="ship-ltr"
                            style={{ fontFamily: "var(--font-family-mono)", fontSize: "var(--font-size-xs)" }}
                          >
                            {line.code}
                          </strong>
                          <span className="ship-badge">
                            {line.duty_rate_text || "بدون فئة"}
                          </span>
                          {line.vat_rate_pct != null && (
                            <span className="ship-label-muted">
                              ق.م: {line.vat_rate_pct}%
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-primary)", marginTop: "0.2rem" }}>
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
      </div>

      {/* Valuation & Logistics Inputs */}
      <div className="ship-grid ship-grid--3">
        <div className="ship-field">
          <label className="ship-label" htmlFor={`goods-val-${mode}`}>
            قيمة البضاعة
          </label>
          <input
            id={`goods-val-${mode}`}
            type="number"
            min="0"
            step="0.01"
            className="ship-input ship-ltr"
            dir="ltr"
            value={goodsValue}
            onChange={(e) => {
              setGoodsValue(e.target.value);
              notifyDraft({ goods_value: e.target.value });
            }}
            placeholder="مثال: 25000"
            disabled={isSubmitting}
          />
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
              if (nextCurr === "EGP") setFxRate("1");
              else if (fxRate === "1") setFxRate("50");
              notifyDraft({ goods_currency: nextCurr });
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
            سعر الصرف (بالجنيه)
          </label>
          <input
            id={`fx-rate-${mode}`}
            type="number"
            min="0.000001"
            step="0.0001"
            className="ship-input ship-ltr"
            dir="ltr"
            value={goodsCurrency === "EGP" ? "1" : fxRate}
            onChange={(e) => {
              setFxRate(e.target.value);
              notifyDraft({ fx_rate: e.target.value });
            }}
            disabled={goodsCurrency === "EGP" || isSubmitting}
          />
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
            الوزن الصافي (كجم — مطلوب للرسم النوعي)
          </label>
          <input
            id={`net-weight-${mode}`}
            type="number"
            min="0"
            step="0.001"
            className="ship-input ship-ltr"
            dir="ltr"
            value={netWeightKg}
            onChange={(e) => {
              setNetWeightKg(e.target.value);
              notifyDraft({ net_weight_kg: e.target.value });
            }}
            placeholder="مثال: 500"
            disabled={isSubmitting}
          />
        </div>

        <div className="ship-field">
          <label className="ship-label" htmlFor={`origin-${mode}`}>
            بلد المنشأ
          </label>
          <input
            id={`origin-${mode}`}
            type="text"
            className="ship-input"
            value={originCountry}
            onChange={(e) => {
              setOriginCountry(e.target.value);
              notifyDraft({ origin_country: e.target.value });
            }}
            placeholder="مثال: الصين"
            disabled={isSubmitting}
          />
        </div>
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

      {mode === "draft_embed" ? (
        <div className="ship-row ship-row--between ship-row--wrap">
          <span className="ship-label-muted">
            سيُحسب التقدير ويُحفظ تلقائيًا عند إنشاء أو حفظ الشحنة (اختياري بالكامل).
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
              notifyDraft({ clear: true });
            }}
          >
            مسح بيانات التقدير
          </Button>
        </div>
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
              {mode === "standalone"
                ? "احسب التقدير الجمركي"
                : mode === "override"
                  ? "اعتماد وتحديث التقدير"
                  : "حفظ التقدير الجمركي"}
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
    return fieldsBody;
  }

  return (
    <div className="ship-stack ship-stack--md">
      <form noValidate onSubmit={handleSubmit} className="ship-card ship-stack ship-stack--md">
        {fieldsBody}
      </form>

      {mode === "standalone" && previewData && (
        <DutyEstimateCard estimate={previewData} warnings={previewWarnings} />
      )}
    </div>
  );
}
