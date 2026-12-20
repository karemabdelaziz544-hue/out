import type { ReactNode } from "react";
import { Star } from "lucide-react";

interface LandingBadgeProps {
  children: ReactNode;
}

export function LandingBadge({ children }: LandingBadgeProps) {
  return (
    <span className="landing-badge">
      <Star
        size={14}
        strokeWidth={1.75}
        className="landing-badge__icon"
        aria-hidden="true"
      />
      <span>{children}</span>
    </span>
  );
}
