import type { CSSProperties } from "react";
import { Anchor } from "lucide-react";
import { landingPortImages, landingPortsCopy } from "@/config/landing";

type RevealStyle = CSSProperties & { "--reveal-delay"?: string };

function MarqueeItem({
  src,
  label,
  index,
  reveal,
}: {
  src: string;
  label: string;
  index: number;
  reveal: boolean;
}) {
  const revealProps = reveal
    ? {
        "data-reveal": "",
        style: { "--reveal-delay": `${Math.min(index * 70, 280)}ms` } as RevealStyle,
      }
    : {};

  return (
    <figure className="landing-marquee__item" dir="rtl" {...revealProps}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={label}
        width={320}
        height={200}
        loading="lazy"
        className="landing-marquee__img"
      />
      <figcaption className="landing-marquee__caption">
        <Anchor
          size={14}
          strokeWidth={1.75}
          className="landing-marquee__caption-icon"
          aria-hidden="true"
        />
        <span>{label}</span>
      </figcaption>
    </figure>
  );
}

export function PortsMarquee() {
  return (
    <section
      id="ports"
      className="landing-ports"
      aria-label={landingPortsCopy.sectionAriaLabel}
    >
      <div className="landing-container">
        <p className="landing-ports__caption">
          <Anchor
            size={14}
            strokeWidth={1.75}
            className="landing-ports__icon"
            aria-hidden="true"
          />
          <span>{landingPortsCopy.label}</span>
        </p>
      </div>

      <div className="landing-marquee">
        <div className="landing-marquee__track">
          <div className="landing-marquee__group">
            {landingPortImages.map((item, index) => (
              <MarqueeItem
                key={item.src}
                src={item.src}
                label={item.label}
                index={index}
                reveal
              />
            ))}
          </div>
          <div className="landing-marquee__group" aria-hidden="true">
            {landingPortImages.map((item, index) => (
              <MarqueeItem
                key={`dup-${item.src}`}
                src={item.src}
                label={item.label}
                index={index}
                reveal={false}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
