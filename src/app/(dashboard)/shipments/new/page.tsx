import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { requireRole } from "@/lib/auth/guards";
import {
  getCustomerCompany,
  getSelectableCompaniesForStaff,
} from "@/lib/company/queries";
import { getCairoTodayIso } from "@/lib/company/expiry";
import { getShipmentById, getShipmentDocuments } from "@/lib/shipments/queries";
import { CreateShipmentForm } from "@/components/shipments";
import { DynamicIcon } from "@/components/ui/icon";
import type { Shipment, DocumentItem } from "@/types";

export const instant = false;

export const metadata: Metadata = {
  title: "إنشاء طلب تخليص شحنة",
  description:
    "أدخل البيانات الأولية للشحنة وارفع الفاتورة المبدئية لمراجعة الطلب وتقديم عرض السعر.",
};

interface CreateShipmentPageProps {
  searchParams: Promise<{
    draftId?: string;
  }>;
}

export default async function CreateShipmentPage({
  searchParams,
}: CreateShipmentPageProps) {
  await connection();
  const currentUser = await requireRole(["customer", "admin", "data_entry"]);
  const isStaffCreator =
    currentUser.role === "admin" || currentUser.role === "data_entry";

  const { draftId } = await searchParams;
  const todayCairoIso = getCairoTodayIso();

  let initialDraft: Shipment | null = null;
  let existingDocuments: DocumentItem[] = [];

  if (draftId) {
    const draft = await getShipmentById(draftId);
    if (draft && draft.status === "draft") {
      initialDraft = draft;
      existingDocuments = await getShipmentDocuments(draft.id);
    }
  }

  if (isStaffCreator) {
    const selectableCompanies = await getSelectableCompaniesForStaff();

    if (selectableCompanies.length === 0) {
      return (
        <div className="dashboard-content">
          <div
            className="card"
            style={{
              padding: "2.5rem 1.5rem",
              textAlign: "center",
              maxWidth: "680px",
              margin: "2rem auto",
              border: "1px solid var(--color-border)",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div
              style={{
                width: "56px",
                height: "56px",
                borderRadius: "50%",
                backgroundColor: "var(--color-accent-subtle)",
                color: "var(--color-warning)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "0 auto 1.25rem",
              }}
            >
              <DynamicIcon name="Building2" size={28} />
            </div>
            <h2
              style={{
                fontSize: "var(--font-size-xl)",
                fontWeight: "var(--font-weight-bold)",
                color: "var(--color-text-primary)",
                marginBottom: "0.75rem",
              }}
            >
              لا توجد شركات مسجلة بعد
            </h2>
            <p
              style={{
                fontSize: "var(--font-size-base)",
                color: "var(--color-text-secondary)",
                lineHeight: 1.6,
                marginBottom: "1.75rem",
              }}
            >
              لا توجد شركات عملاء مرتبطة في النظام حالياً. يرجى تسجيل أو ربط شركة عميل أولاً من صفحة العملاء ثم المحاولة مرة أخرى.
            </p>
            <Link
              href="/customers"
              className="btn btn--primary"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.75rem 1.75rem",
                fontSize: "var(--font-size-base)",
                textDecoration: "none",
              }}
            >
              <DynamicIcon name="Users" size={18} />
              <span>الانتقال إلى صفحة العملاء</span>
            </Link>
          </div>
        </div>
      );
    }

    return (
      <div className="dashboard-content">
        <CreateShipmentForm
          isStaffCreator
          selectableCompanies={selectableCompanies}
          todayCairoIso={todayCairoIso}
          initialDraft={initialDraft}
          existingDocuments={existingDocuments}
        />
      </div>
    );
  }

  const company = await getCustomerCompany();

  return (
    <div className="dashboard-content">
      <CreateShipmentForm
        company={company}
        todayCairoIso={todayCairoIso}
        initialDraft={initialDraft}
        existingDocuments={existingDocuments}
      />
    </div>
  );
}
