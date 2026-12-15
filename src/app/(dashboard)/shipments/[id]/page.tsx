import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { getAdminShipmentDetails } from "@/lib/shipments/queries";
import { getShipmentWhatsAppThread } from "@/lib/whatsapp/queries";
import { AdminShipmentDetails } from "@/components/shipments";
import { ShipmentWhatsAppPanel } from "@/components/whatsapp/shipment-whatsapp-panel";
import { ShipmentDetailsSkeleton } from "@/components/ui";

export const metadata: Metadata = {
  title: "تفاصيل طلب التخليص الجمركي",
  description: "مراجعة تفاصيل طلب التخليص الجمركي، العميل، الشركة، والمستندات.",
};

interface AdminShipmentDetailsPageProps {
  params: Promise<{
    id: string;
  }>;
}

export default async function AdminShipmentDetailsPage({
  params,
}: AdminShipmentDetailsPageProps) {
  await connection();
  const currentUser = await requireRole([
    "admin",
    "manager",
    "data_entry",
    "inspector",
    "scout",
  ]);

  const { id } = await params;

  const [details, whatsappThread] = await Promise.all([
    getAdminShipmentDetails(id),
    currentUser.role === "admin"
      ? getShipmentWhatsAppThread(id)
      : Promise.resolve(null),
  ]);

  if (!details) {
    notFound();
  }

  return (
    <div className="dashboard-content">
      <Suspense fallback={<ShipmentDetailsSkeleton />}>
        <AdminShipmentDetails
          shipment={details.shipment}
          company={details.company}
          customer={details.customer}
          documents={details.documents}
          pricing={details.pricing}
          pricingHistory={details.pricingHistory}
          invoiceReviews={details.invoiceReviews}
          acid={details.acid}
          acidHistory={details.acidHistory}
          documentReviews={details.documentReviews}
          stageHistory={details.stageHistory}
          externalOperations={details.externalOperations}
          journey={details.journey}
          financialSummary={details.financialSummary ?? null}
          customsObligations={details.customsObligations ?? []}
          financialTransactions={details.financialTransactions ?? []}
        />
        {whatsappThread && (
          <ShipmentWhatsAppPanel shipmentId={id} thread={whatsappThread} />
        )}
      </Suspense>
    </div>
  );
}
