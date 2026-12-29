export type DiscountType = "PERCENT" | "AMOUNT";

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * The one place order money is worked out:
 *   subtotal − discount → + GST on what is left → + full shipping = total
 * Shipping is never discounted and never taxed.
 */
export function computeOrderTotals({
  subtotal,
  gstRate,
  discountType = null,
  discountValue = 0,
  shipping = 0,
}: {
  subtotal: number;
  gstRate: number;
  discountType?: DiscountType | null;
  discountValue?: number;
  shipping?: number;
}) {
  const raw =
    discountType === "PERCENT"
      ? (subtotal * discountValue) / 100
      : discountType === "AMOUNT"
        ? discountValue
        : 0;
  // Never below zero or above the subtotal (items can be removed later)
  const discountAmount = round2(Math.min(Math.max(raw, 0), subtotal));
  const taxable = round2(subtotal - discountAmount);
  const gstAmount = round2((taxable * gstRate) / 100);
  const total = round2(taxable + gstAmount + shipping);
  return { discountAmount, taxable, gstAmount, total };
}

/** "Discount (10%)" for a percentage, plain "Discount" for a fixed amount. */
export function discountLabel(type: string | null, value: number | string | { toString(): string }) {
  return type === "PERCENT" ? `Discount (${Number(value.toString())}%)` : "Discount";
}
