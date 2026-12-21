import { Skeleton } from "@/components/ui";

export default function ServicesLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <div className="public-services-grid">
        <Skeleton width="100%" height="290px" />
        <Skeleton width="100%" height="290px" />
        <Skeleton width="100%" height="290px" />
        <Skeleton width="100%" height="290px" />
      </div>
    </div>
  );
}
