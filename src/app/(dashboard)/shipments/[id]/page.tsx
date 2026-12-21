import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/guards";
import { routes } from "@/config/app";
import { getAdminShipmentDetails, shipmentExistsById } from "@/lib/shipments/queries";
import { resolveMissingShipmentOutcome } from "@/lib/shipments/access-outcome";
import { getContactWhatsAppThread } from "@/lib/whatsapp/queries";
import { getAssignableStaff } from "@/lib/team/queries";
import { getCurrentDutyEstimateForShipment } from "@/lib/tariff/queries";
import { AdminShipmentDetails, ScoutShipmentDetails } from "@/components/shipments";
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

  if (currentUser.role === "scout") {
    const details = await getAdminShipmentDetails(id);
    if (!details) {
      const outcome = resolveMissingShipmentOutcome(await shipmentExistsById(id));
      if (outcome === "unauthorized") {
        redirect(routes.unauthorized);
      }
      notFound();
    }

    return (
      <div className="dashboard-content">
        <Suspense fallback={<ShipmentDetailsSkeleton />}>
          <ScoutShipmentDetails
            shipment={details.shipment}
            company={details.company}
            customer={details.customer}
            documents={details.documents}
            acid={details.acid}
            invoiceReviews={details.invoiceReviews}
            stageHistory={details.stageHistory}
            journey={details.journey}
            currentUserId={currentUser.id}
          />
        </Suspense>
      </div>
    );
  }

  const [details, whatsappThread, assignableStaff, dutyEstimate] = await Promise.all([
    getAdminShipmentDetails(id),
    currentUser.role === "admin"
      ? getContactWhatsAppThread(id)
      : Promise.resolve(null),
    currentUser.role === "admin"
      ? getAssignableStaff()
      : Promise.resolve([]),
    getCurrentDutyEstimateForShipment(id),
  ]);

  if (!details) {
    const outcome = resolveMissingShipmentOutcome(await shipmentExistsById(id));
    if (outcome === "unauthorized") {
      redirect(routes.unauthorized);
    }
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
          currentUserRole={currentUser.role}
          assignableStaff={assignableStaff}
          dutyEstimate={dutyEstimate}
        />
        {whatsappThread && (
          <div className="no-print">
            <ShipmentWhatsAppPanel shipmentId={id} thread={whatsappThread} />
          </div>
        )}
      </Suspense>
    </div>
  );
}
