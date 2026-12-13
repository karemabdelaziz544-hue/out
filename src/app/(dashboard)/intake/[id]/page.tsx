import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getWhatsAppIntakeDetail } from "@/lib/whatsapp/queries";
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

  return <IntakeDetailView detail={detail} />;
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
