import type { CSSProperties } from "react";
import { landingStagesCopy } from "@/config/landing";
import { LandingBadge } from "@/components/marketing/landing-badge";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

export function StagesSection() {
  return (
    <section
      id="how-it-works"
      className="landing-band landing-stages"
      aria-labelledby="landing-stages-title"
    >
      <div className="landing-container">
        <div className="landing-section__head" data-reveal="">
          <LandingBadge>{landingStagesCopy.eyebrow}</LandingBadge>
          <h2 id="landing-stages-title" className="landing-section__title">
            {landingStagesCopy.title}
            {landingStagesCopy.titleTail && (
              <>
                {" "}
                <span className="landing-section__title-tail">
                  {landingStagesCopy.titleTail}
                </span>
              </>
            )}
          </h2>
          <p className="landing-section__lead">{landingStagesCopy.lead}</p>
        </div>

        <div className="landing-stages__grid">
          {landingStagesCopy.stages.map((stage, index) => {
            const revealStyle: RevealStyle = {
              "--reveal-delay": `${Math.min(index * 70, 280)}ms`,
            };
            return (
              <div
                key={stage.key}
                className="landing-stage"
                data-reveal=""
                style={revealStyle}
              >
                <span className="landing-stage__number" dir="ltr">
                  {stage.number}
                </span>
                <div className="landing-stage__body">
                  <h3 className="landing-stage__title">{stage.title}</h3>
                  {stage.shortDescription && (
                    <p className="landing-stage__desc">{stage.shortDescription}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
