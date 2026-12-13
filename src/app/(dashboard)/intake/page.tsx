import { Suspense } from "react";
import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/guards";
import { getWhatsAppIntakeQueue } from "@/lib/whatsapp/queries";
import { IntakeQueueTable } from "@/components/whatsapp/intake-queue-table";

export const metadata: Metadata = {
  title: "طلبات واتساب | مراجعة الاستقبال",
  description: "قائمة طلبات التخليص الواردة عبر قناة واتساب للمراجعة والتحويل إلى مسودات شحنات",
};

interface IntakePageProps {
  searchParams: Promise<{ status?: string }>;
}

async function IntakeQueueContent({ searchParams }: IntakePageProps) {
  await requireRole(["admin", "manager"]);
  const resolved = await searchParams;
  const activeStatus = resolved.status || "all";
  const { items, counts } = await getWhatsAppIntakeQueue(
    activeStatus === "all" ? undefined : activeStatus,
  );

  return (
    <IntakeQueueTable
      items={items}
      counts={counts}
      activeStatus={activeStatus}
    />
  );
}

export default function IntakePage(props: IntakePageProps) {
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
        <IntakeQueueContent {...props} />
      </Suspense>
    </div>
  );
}
