import { Skeleton } from "@/components/ui";

export default function ContactLoading() {
  return (
    <div className="landing-container public-loading">
      <Skeleton width="100%" height="240px" />
      <div className="public-contact-layout">
        <div className="public-contact-cards">
          <Skeleton width="100%" height="88px" />
          <Skeleton width="100%" height="88px" />
          <Skeleton width="100%" height="88px" />
          <Skeleton width="100%" height="88px" />
          <Skeleton width="100%" height="88px" />
        </div>
        <Skeleton width="100%" height="460px" />
      </div>
    </div>
  );
}
