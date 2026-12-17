import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getWhatsAppIntakeDetail } from "@/lib/whatsapp/queries";
import { tryExtractPreliminaryInvoiceAmount } from "@/lib/tariff/invoice-amount";
import { IntakeDetailView } from "@/components/whatsapp/intake-detail-view";

export const metadata: Metadata = {
  title: "مراجعة طلب واتساب",
  description: "مراجعة بيانات ومستندات طلب الشحنة الوارد عبر واتساب وتحويله إلى مسودة شحنة",
};

interface IntakeDetailPageProps {
  params: Promise<{ id: string }>;
}

async function IntakeDetailContent({ params }: IntakeDetailPageProps) {
  await requireRole(["admin", "manager"]);
  const { id } = await params;
  const detail = await getWhatsAppIntakeDetail(id);

  if (!detail) {
    notFound();
  }

  const prelimDoc = detail.documents.find(
    (d) =>
      d.document_type === "preliminary_invoice" ||
      d.document_type === "commercial_invoice" ||
      (d.original_file_name || "").toLowerCase().includes("invoice"),
  );

  const initialInvoiceAmount = prelimDoc
    ? await tryExtractPreliminaryInvoiceAmount(prelimDoc.storage_path, prelimDoc.mime_type)
    : null;

  return <IntakeDetailView detail={detail} initialInvoiceAmount={initialInvoiceAmount} />;
}

export default function IntakeDetailPage(props: IntakeDetailPageProps) {
  return (
    <div className="dashboard-content">
      <Suspense
        fallback={
          <div className="ship-card ship-stack ship-stack--md">
            <div className="skeleton skeleton--title" />
            <div className="skeleton skeleton--block" />
          </div>
        }
      >
        <IntakeDetailContent {...props} />
      </Suspense>
    </div>
  );
}
