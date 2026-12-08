import { ShipmentFormSkeleton } from "@/components/ui";

export default function NewShipmentLoading() {
  return (
    <div className="dashboard-content" aria-busy="true">
      <ShipmentFormSkeleton />
    </div>
  );
}
