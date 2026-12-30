// Pure helpers for matching a customer to a party by mobile number.
// No imports, so they can be used in the browser, on the server and in tests.

/** "+91 98765-43210", "098765 43210" and "9876543210" all become "9876543210". */
export function normalizeMobile(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) return digits.slice(1);
  return digits;
}

function mask(value: string, visible: number): string {
  const chars = Array.from(value.trim());
  // Never show more than half, so short values stay hidden too
  const shown = Math.min(visible, Math.floor(chars.length / 2));
  return `${chars.slice(0, shown).join("")}****`;
}

export const maskName = (name: string) => mask(name, 2);
export const maskAddress = (address: string) => mask(address, 4);
export const maskPincode = (pincode: string) =>
  `${pincode.trim().slice(0, 4)}**`;

export type PartyMatch = {
  id: string;
  isPrimary: boolean;
  isDeleted: boolean;
};

/**
 * Which party a number belongs to: a live party with it as main number, else the
 * only live party with it as alternate number, else a deleted one to restore.
 * `matches` must already be in order of preference.
 */
export function pickParty<T extends PartyMatch>(matches: T[]): T | null {
  const live = matches.filter((m) => !m.isDeleted);
  const primary = live.find((m) => m.isPrimary);
  if (primary) return primary;
  if (live.length === 1) return live[0];
  return matches.find((m) => m.isPrimary) ?? null;
}

type Place = { address: string | null; pincode: string | null };

/** Fill only what the party is missing, never mixing two different addresses. */
export function missingPlace(
  party: Place,
  typed: { address: string; pincode: string },
): Partial<{ address: string; pincode: string }> {
  const address = party.address?.trim() ?? "";
  const pincode = party.pincode?.trim() ?? "";
  if (!address && (!pincode || pincode === typed.pincode)) {
    return { address: typed.address, pincode: typed.pincode };
  }
  if (address && !pincode && address.toLowerCase() === typed.address.trim().toLowerCase()) {
    return { pincode: typed.pincode };
  }
  return {};
}
