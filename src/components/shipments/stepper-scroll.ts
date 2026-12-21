/**
 * Stepper Horizontal Auto-Center Helpers
 *
 * Keeps the active/selected step centered inside horizontal scrollable
 * stepper tracks (especially mobile 390px viewports in RTL mode).
 */

export function computeCenteredScrollLeft(params: {
  currentScrollLeft: number;
  containerLeft: number;
  containerWidth: number;
  itemLeft: number;
  itemWidth: number;
}): number {
  const itemCenter = params.itemLeft + params.itemWidth / 2;
  const containerCenter = params.containerLeft + params.containerWidth / 2;
  return params.currentScrollLeft + (itemCenter - containerCenter);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollStepperItemIntoCenter(
  container: HTMLElement | null,
  item: HTMLElement | null,
  options: { instant?: boolean } = {},
): boolean {
  if (!container || !item) return false;
  if (container.scrollWidth <= container.clientWidth + 1) return false;

  const containerRect = container.getBoundingClientRect();
  const itemRect = item.getBoundingClientRect();
  if (containerRect.width <= 0 || itemRect.width <= 0) return false;

  const targetLeft = computeCenteredScrollLeft({
    currentScrollLeft: container.scrollLeft,
    containerLeft: containerRect.left,
    containerWidth: containerRect.width,
    itemLeft: itemRect.left,
    itemWidth: itemRect.width,
  });

  const useInstant = options.instant || prefersReducedMotion();
  container.scrollTo({
    left: targetLeft,
    behavior: useInstant ? "auto" : "smooth",
  });
  return true;
}
