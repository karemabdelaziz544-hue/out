import { Skeleton, TableSkeleton } from "@/components/ui";

export default function AdminShipmentsLoading() {
  return (
    <div className="dashboard-content ship-stack--md" aria-busy="true">
      <div className="ship-card ship-stack--xs">
        <Skeleton width="220px" height="26px" />
        <Skeleton width="350px" height="16px" />
      </div>
      <TableSkeleton rows={8} cols={6} />
    </div>
  );
}
