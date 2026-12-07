"use client";

/**
 * Documents Pagination Component
 *
 * Displays total document count and allows navigating across all pages
 * while preserving active search, type, and status filters.
 */

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useTransition } from "react";
import { DynamicIcon } from "@/components/ui/icon";

interface DocumentsPaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export function DocumentsPagination({
  page,
  pageSize,
  totalCount,
  totalPages,
}: DocumentsPaginationProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();

  if (totalCount === 0) return null;

  const from = Math.min((page - 1) * pageSize + 1, totalCount);
  const to = Math.min(page * pageSize, totalCount);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || newPage === page) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("page", String(newPage));

    startTransition(() => {
      router.replace(`${pathname}?${params.toString()}`);
    });
  };

  return (
    <div className="customers-pagination-bar" aria-label="التنقل بين صفحات المستندات">
      <div>
        عرض <strong style={{ color: "var(--color-text-primary)" }}>{from}</strong> إلى{" "}
        <strong style={{ color: "var(--color-text-primary)" }}>{to}</strong> من إجمالي{" "}
        <strong style={{ color: "var(--color-text-primary)" }}>{totalCount}</strong> مستند
      </div>

      <div className="customers-pagination-nav">
        <button
          type="button"
          onClick={() => handlePageChange(page - 1)}
          disabled={page <= 1}
          className="pagination-btn"
          aria-label="الصفحة السابقة"
        >
          <DynamicIcon name="ChevronRight" size={16} />
          <span>السابق</span>
        </button>

        <span style={{ paddingInline: "0.5rem" }}>
          الصفحة {page} من {totalPages}
        </span>

        <button
          type="button"
          onClick={() => handlePageChange(page + 1)}
          disabled={page >= totalPages}
          className="pagination-btn"
          aria-label="الصفحة التالية"
        >
          <span>التالي</span>
          <DynamicIcon name="ChevronLeft" size={16} />
        </button>
      </div>
    </div>
  );
}
