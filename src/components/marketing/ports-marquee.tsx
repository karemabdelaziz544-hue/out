import { Anchor } from "lucide-react";
import { landingPortImages, landingPortsCopy } from "@/config/landing";

function MarqueeItem({
  src,
  label,
  loading,
}: {
  src: string;
  label: string;
  loading: "eager" | "lazy";
}) {
  return (
    <figure className="landing-marquee__item" dir="rtl">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={label}
        width={320}
        height={200}
        loading={loading}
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

      <div className="landing-marquee" dir="ltr">
        <div className="landing-marquee__track">
          <div className="landing-marquee__group">
            {landingPortImages.map((item) => (
              <MarqueeItem
                key={item.src}
                src={item.src}
                label={item.label}
                loading="eager"
              />
            ))}
          </div>
          <div className="landing-marquee__group" aria-hidden="true">
            {landingPortImages.map((item) => (
              <MarqueeItem
                key={`dup-${item.src}`}
                src={item.src}
                label={item.label}
                loading="lazy"
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
