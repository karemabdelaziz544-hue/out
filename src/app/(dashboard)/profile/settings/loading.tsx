import { Skeleton } from "@/components/ui";

export default function ProfileSettingsLoading() {
  return (
    <div
      className="ship-stack ship-stack--lg"
      style={{ maxWidth: "820px", margin: "0 auto", width: "100%" }}
      dir="rtl"
    >
      <div className="ship-stack ship-stack--sm">
        <Skeleton width="180px" height="20px" />
        <Skeleton width="100%" height="84px" />
      </div>
      <Skeleton width="100%" height="210px" />
      <Skeleton width="100%" height="220px" />
      <Skeleton width="100%" height="260px" />
    </div>
  );
}
