export type SelectableShipmentCategory = "agricultural" | "industrial";

export function getGoodsCategoryStorageKey(draftId?: string | null): string {
  return `out:new-shipment:goods-category:${draftId || "new"}`;
}

function resolveDefaultStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readPersistedGoodsCategory(
  draftId?: string | null,
  storage?: Pick<Storage, "getItem"> | null,
): SelectableShipmentCategory | "" {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return "";
  try {
    const raw = target.getItem(getGoodsCategoryStorageKey(draftId));
    if (raw === "agricultural" || raw === "industrial") {
      return raw;
    }
  } catch {
    // Ignore storage read failures in restricted environments
  }
  return "";
}

export function writePersistedGoodsCategory(
  value: SelectableShipmentCategory,
  draftId?: string | null,
  storage?: Pick<Storage, "setItem"> | null,
): void {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return;
  try {
    target.setItem(getGoodsCategoryStorageKey(draftId), value);
  } catch {
    // Ignore storage write failures in restricted environments
  }
}

export function clearPersistedGoodsCategory(
  draftId?: string | null,
  storage?: Pick<Storage, "removeItem"> | null,
): void {
  const target = storage === undefined ? resolveDefaultStorage() : storage;
  if (!target) return;
  try {
    target.removeItem(getGoodsCategoryStorageKey(draftId));
  } catch {
    // Ignore storage clear failures in restricted environments
  }
}
