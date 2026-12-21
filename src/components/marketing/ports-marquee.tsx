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
        width={420}
        height={260}
        loading={loading}
        className="landing-marquee__img"
      />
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
