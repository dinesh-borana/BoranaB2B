// Hands the products selected on /admin/products to the bulk price page.
// sessionStorage (per tab) instead of the URL: a large selection would make
// the URL too long.
export const BULK_PRICE_STORAGE_KEY = "borana.bulkPriceIds";

export function saveBulkPriceSelection(ids: string[]) {
  sessionStorage.setItem(BULK_PRICE_STORAGE_KEY, JSON.stringify(ids));
}

export function readBulkPriceSelectionRaw(): string | null {
  try {
    return sessionStorage.getItem(BULK_PRICE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function parseBulkPriceSelection(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
