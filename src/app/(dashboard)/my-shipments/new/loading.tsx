import { ShipmentFormSkeleton } from "@/components/ui";

export default function MyNewShipmentLoading() {
  return (
    <div className="dashboard-content" aria-busy="true">
      <ShipmentFormSkeleton />
    </div>
  );
}
