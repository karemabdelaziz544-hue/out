import { Skeleton } from "@/components/ui";

export default function HowItWorksLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <div className="public-stepper">
        <Skeleton width="100%" height="96px" />
        <Skeleton width="100%" height="96px" />
        <Skeleton width="100%" height="96px" />
        <Skeleton width="100%" height="96px" />
      </div>
    </div>
  );
}
