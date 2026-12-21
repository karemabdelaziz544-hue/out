import { Skeleton } from "@/components/ui";

export default function AboutLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <Skeleton width="100%" height="96px" />
      <div className="public-features-grid">
        <Skeleton width="100%" height="180px" />
        <Skeleton width="100%" height="180px" />
        <Skeleton width="100%" height="180px" />
        <Skeleton width="100%" height="180px" />
      </div>
      <Skeleton width="100%" height="220px" />
    </div>
  );
}
