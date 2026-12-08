import { Skeleton, TableSkeleton } from "@/components/ui";

export default function MyShipmentsLoading() {
  return (
    <div className="dashboard-content ship-stack--md" aria-busy="true">
      <div className="ship-card ship-stack--xs">
        <Skeleton width="200px" height="24px" />
        <Skeleton width="320px" height="16px" />
      </div>
      <TableSkeleton rows={5} cols={5} />
    </div>
  );
}
