import { Skeleton } from "@/components/ui";

export default function PrivacyLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <Skeleton width="100%" height="64px" />
      <Skeleton width="100%" height="360px" />
    </div>
  );
}
