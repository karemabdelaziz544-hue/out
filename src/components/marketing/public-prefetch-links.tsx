/**
 * Server-rendered prefetch hints for public marketing navigation.
 *
 * Emits standard `<link rel="prefetch">` hints plus Chromium Speculation Rules
 * directly in the initial HTML payload so public routes warm up before client
 * hydration finishes.
 */

export const PUBLIC_PREFETCH_ROUTES = [
  "/",
  "/services",
  "/how-it-works",
  "/faq",
  "/about",
  "/contact",
  "/track",
  "/quote",
] as const;

const SPECULATION_RULES_JSON = JSON.stringify({
  prefetch: [
    {
      source: "list",
      urls: [...PUBLIC_PREFETCH_ROUTES],
      eagerness: "eager",
    },
  ],
});

export function PublicPrefetchLinks() {
  return (
    <>
      {PUBLIC_PREFETCH_ROUTES.map((href) => (
        <link key={href} rel="prefetch" href={href} />
      ))}
      <script
        type="speculationrules"
        dangerouslySetInnerHTML={{ __html: SPECULATION_RULES_JSON }}
      />
    </>
  );
}
