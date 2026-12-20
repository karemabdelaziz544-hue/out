import { Anchor } from "lucide-react";
import { landingPorts, landingPortsCopy } from "@/config/landing";

export function PortsStrip() {
  return (
    <section
      id="ports"
      className="landing-ports"
      aria-label={landingPortsCopy.sectionAriaLabel}
    >
      <div className="landing-container">
        <div className="landing-ports__row">
          <span className="landing-ports__label">
            <Anchor
              size={16}
              strokeWidth={1.75}
              className="landing-ports__icon"
              aria-hidden="true"
            />
            <span>{landingPortsCopy.label}</span>
          </span>

          {landingPorts.map((port) => (
            <span key={port} className="landing-chip">
              {port}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
