"use client";

import React, { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { DynamicIcon } from "@/components/ui/icon";
import { Button } from "@/components/ui";

interface PdfInlineViewerProps {
  documentId: string;
  source: "shipment" | "company";
  downloadUrl?: string | null;
  title?: string;
  fileName?: string | null;
  minHeight?: number;
}

const MIN_SCALE = 0.6;
const MAX_SCALE = 2.2;
const SCALE_STEP = 0.2;

export function PdfInlineViewer({
  documentId,
  source,
  downloadUrl,
  title,
  fileName,
  minHeight = 440,
}: PdfInlineViewerProps) {
  const previewUrl = `/api/documents/${documentId}/preview?source=${source}`;
  const fallbackHref = downloadUrl || previewUrl;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(0);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.1);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  // Load and parse the PDF bytes from the authenticated same-origin endpoint
  useEffect(() => {
    let cancelled = false;
    let activeTask: { destroy: () => Promise<void> } | null = null;
    const abortController = new AbortController();

    async function loadPdf() {
      setIsLoadingDoc(true);
      setErrorMessage(null);
      setPdfDoc(null);
      setNumPages(0);
      setPageNumber(1);

      try {
        const res = await fetch(previewUrl, {
          credentials: "same-origin",
          signal: abortController.signal,
        });

        if (!res.ok) {
          let detail = `رمز الاستجابة ${res.status}`;
          try {
            const body = (await res.json()) as { error?: string };
            if (body?.error) detail = body.error;
          } catch {
            // Non-JSON response body
          }
          throw new Error(detail);
        }

        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        if (!buffer || buffer.byteLength === 0) {
          throw new Error("ملف PDF فارغ ولا يحتوي على بيانات صالحة.");
        }

        const pdfjs = await import("pdfjs-dist");
        if (cancelled) return;

        if (pdfjs.GlobalWorkerOptions.workerSrc !== "/pdf.worker.min.mjs") {
          pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        }

        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(buffer),
        });
        activeTask = loadingTask;

        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy().catch(() => {});
          return;
        }

        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNumber(1);
      } catch (err) {
        if (cancelled || abortController.signal.aborted) return;
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "تعذر قراءة أو عرض ملف PDF.";
        console.error("[PdfInlineViewer] Failed to load PDF:", err);
        setErrorMessage(`تعذر عرض ملف PDF داخل المتصفح (${msg}). يمكنك تحميله مباشرة أدناه.`);
      } finally {
        if (!cancelled) {
          setIsLoadingDoc(false);
        }
      }
    }

    loadPdf();

    return () => {
      cancelled = true;
      abortController.abort();
      if (activeTask) {
        activeTask.destroy().catch(() => {});
      }
    };
  }, [previewUrl, reloadNonce]);

  // Render the active page onto the HiDPI canvas
  useEffect(() => {
    if (!pdfDoc) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function renderCurrentPage() {
      if (!pdfDoc || !canvas) return;
      setIsRenderingPage(true);

      try {
        const safePage = Math.max(1, Math.min(pageNumber, pdfDoc.numPages));
        const page = await pdfDoc.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale });
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2.5) : 1;
        const scaledViewport = page.getViewport({ scale: scale * dpr });

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("تعذر تهيئة مساحة الرسم للمعاينة.");
        }

        canvas.width = Math.max(1, Math.floor(scaledViewport.width));
        canvas.height = Math.max(1, Math.floor(scaledViewport.height));
        canvas.style.width = `${Math.floor(baseViewport.width)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height)}px`;

        renderTask = page.render({
          canvas,
          canvasContext: ctx,
          viewport: scaledViewport,
        });

        await renderTask.promise;
      } catch (err) {
        if (cancelled) return;
        const name = (err as { name?: string })?.name || "";
        if (name === "RenderingCancelledException") return;
        console.error("[PdfInlineViewer] Failed to render PDF page:", err);
        setErrorMessage("تعذر رسم صفحة PDF. يمكنك تحميل الملف أو فتحه في نافذة جديدة.");
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    }

    renderCurrentPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore already completed render tasks
        }
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  const zoomPercent = Math.round(scale * 100);

  return (
    <div
      data-testid="pdf-inline-viewer"
      style={{
        width: "100%",
        height: "100%",
        minHeight: `${minHeight}px`,
        display: "flex",
        flexDirection: "column",
        backgroundColor: "var(--color-surface)",
        borderRadius: "var(--radius-md)",
        overflow: "hidden",
      }}
    >
      {/* Viewer Controls Toolbar */}
      <div
        dir="rtl"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.5rem",
          padding: "0.5rem 0.75rem",
          borderBottom: "1px solid var(--color-border)",
          backgroundColor: "var(--color-surface-raised)",
          fontSize: "var(--font-size-xs)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isLoadingDoc || pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
          >
            السابق
          </Button>
          <span
            style={{
              padding: "0 0.5rem",
              fontWeight: 600,
              color: "var(--color-text-primary)",
              whiteSpace: "nowrap",
            }}
          >
            {numPages > 0 ? `صفحة ${pageNumber} من ${numPages}` : "جاري التحميل..."}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isLoadingDoc || pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
          >
            التالي
          </Button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.375rem" }}>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="تصغير"
            disabled={isLoadingDoc || scale <= MIN_SCALE}
            onClick={() =>
              setScale((s) => Math.max(MIN_SCALE, Number((s - SCALE_STEP).toFixed(2))))
            }
          >
            -
          </Button>
          <span
            dir="ltr"
            className="ship-ltr"
            style={{
              minWidth: "46px",
              textAlign: "center",
              fontWeight: 600,
              color: "var(--color-text-secondary)",
            }}
          >
            {zoomPercent}%
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label="تكبير"
            disabled={isLoadingDoc || scale >= MAX_SCALE}
            onClick={() =>
              setScale((s) => Math.min(MAX_SCALE, Number((s + SCALE_STEP).toFixed(2))))
            }
          >
            +
          </Button>
          <a
            href={fallbackHref}
            target="_blank"
            rel="noreferrer"
            className="btn btn-secondary btn-sm"
            style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
          >
            <DynamicIcon name="ExternalLink" size={13} />
            <span>فتح / تحميل</span>
          </a>
        </div>
      </div>

      {/* Scrollable Canvas Viewport */}
      <div
        dir="ltr"
        style={{
          flex: 1,
          minHeight: `${Math.max(300, minHeight - 52)}px`,
          maxHeight: "62vh",
          overflow: "auto",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: isLoadingDoc || errorMessage ? "center" : "flex-start",
          padding: "1rem",
          backgroundColor: "var(--color-surface-raised)",
          position: "relative",
        }}
      >
        {errorMessage ? (
          <div
            dir="rtl"
            style={{
              textAlign: "center",
              maxWidth: "420px",
              padding: "1.5rem",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-danger-border)",
              backgroundColor: "var(--color-danger-bg)",
              color: "var(--color-text-primary)",
            }}
          >
            <DynamicIcon
              name="AlertTriangle"
              size={34}
              style={{ color: "var(--color-danger)", marginBottom: "0.75rem" }}
            />
            <p style={{ fontSize: "var(--font-size-sm)", fontWeight: 600, marginBottom: "0.5rem" }}>
              {title || fileName || "معاينة المستند"}
            </p>
            <p style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
              {errorMessage}
            </p>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setReloadNonce((n) => n + 1)}
              >
                إعادة المحاولة
              </Button>
              <a
                href={fallbackHref}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary btn-sm"
                style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}
              >
                <DynamicIcon name="Download" size={14} />
                <span>تحميل ملف PDF</span>
              </a>
            </div>
          </div>
        ) : (
          <>
            {isLoadingDoc && (
              <div
                dir="rtl"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: "0.75rem",
                  color: "var(--color-text-muted)",
                  padding: "2rem",
                }}
              >
                <DynamicIcon name="Loader2" size={28} className="animate-spin" />
                <span style={{ fontSize: "var(--font-size-sm)" }}>جاري تجهيز معاينة PDF...</span>
              </div>
            )}
            <canvas
              ref={canvasRef}
              aria-label={title || fileName || "معاينة ملف PDF"}
              style={{
                display: isLoadingDoc ? "none" : "block",
                maxWidth: "100%",
                height: "auto",
                backgroundColor: "var(--color-surface)",
                boxShadow: "var(--shadow-md)",
                borderRadius: "var(--radius-sm)",
                opacity: isRenderingPage ? 0.7 : 1,
                transition: "opacity 150ms ease",
              }}
            />
          </>
        )}
      </div>
    </div>
  );
}
