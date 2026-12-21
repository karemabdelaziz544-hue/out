import { Skeleton } from "@/components/ui";

export default function FaqLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <Skeleton width="100%" height="68px" />
      <Skeleton width="100%" height="68px" />
      <Skeleton width="100%" height="68px" />
      <Skeleton width="100%" height="68px" />
      <Skeleton width="100%" height="68px" />
    </div>
  );
}
