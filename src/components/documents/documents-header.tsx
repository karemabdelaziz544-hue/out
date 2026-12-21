"use client";

/**
 * Documents Header Component
 *
 * Displays the page title, concise description, and refresh action button.
 */

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import type { AdminCustomerOption } from "@/lib/documents/queries";
import { DocumentUploadModal } from "./document-upload-modal";

interface DocumentsHeaderProps {
  customers?: AdminCustomerOption[];
}

export function DocumentsHeader({ customers }: DocumentsHeaderProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [isUploadOpen, setIsUploadOpen] = useState(false);

  const handleRefresh = () => {
    startTransition(() => {
      router.refresh();
    });
  };

  return (
    <div className="customers-header">
      <div>
        <h1 className="customers-title">المستندات</h1>
        <p className="customers-subtitle">
          إدارة ومتابعة المستندات المرتبطة بالعملاء والشحنات
        </p>
      </div>

      <div className="customers-header-actions">
        {customers && (
          <button
            type="button"
            onClick={() => setIsUploadOpen(true)}
            className="customers-btn customers-btn--primary"
          >
            <DynamicIcon name="Upload" size={16} />
            <span>رفع مستند لعميل</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleRefresh}
          disabled={isPending}
          className="customers-btn customers-btn--secondary"
          title="تحديث البيانات"
          aria-label="تحديث البيانات"
        >
          <span
            style={{
              display: "inline-flex",
              animation: isPending ? "spin 1s linear infinite" : "none",
            }}
          >
            <DynamicIcon name="RotateCw" size={16} />
          </span>
          <span>تحديث</span>
        </button>
      </div>

      {customers && (
        <DocumentUploadModal
          isOpen={isUploadOpen}
          onClose={() => setIsUploadOpen(false)}
          customers={customers}
          onSuccess={(msg) => {
            toast.success(msg);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
