"use client";

import { useState, useTransition } from "react";
import { BadgePercent, Check } from "lucide-react";
import { formatINR } from "@/lib/format";
import { computeOrderTotals, type DiscountType } from "@/lib/order-totals";
import { cn } from "@/lib/cn";
import { updateDiscountAction } from "./actions";

const TYPES: { value: DiscountType; label: string }[] = [
  { value: "PERCENT", label: "%" },
  { value: "AMOUNT", label: "₹" },
];

export function DiscountEditor({
  orderId,
  subtotal,
  gstRate,
  shipping,
  currentType,
  currentValue,
}: {
  orderId: string;
  subtotal: number;
  gstRate: number;
  shipping: number;
  currentType: DiscountType | null;
  currentValue: number;
}) {
  const hasDiscount = currentType !== null && currentValue > 0;
  const [type, setType] = useState<DiscountType>(currentType ?? "PERCENT");
  const [value, setValue] = useState(hasDiscount ? String(currentValue) : "");
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const num = Number(value) || 0;
  const tooHigh =
    type === "PERCENT"
      ? num > 100
        ? "Discount cannot be more than 100%."
        : ""
      : num > subtotal
        ? `Discount cannot be more than the subtotal (${formatINR(subtotal)}).`
        : "";
  const message = tooHigh || error;
  const preview = computeOrderTotals({
    subtotal,
    gstRate,
    discountType: type,
    discountValue: num,
    shipping,
  });

  function changeType(next: DiscountType) {
    if (next === type) return;
    setType(next);
    // 10% must never silently turn into ₹10
    setValue(hasDiscount && next === currentType ? String(currentValue) : "");
    setSaved(false);
    setError("");
  }

  function save(nextValue: string) {
    setError("");
    startTransition(async () => {
      const fd = new FormData();
      fd.set("orderId", orderId);
      fd.set("discountType", type);
      fd.set("discountValue", nextValue || "0");
      try {
        const res = await updateDiscountAction(fd);
        if (res.error) {
          setError(res.error);
          return;
        }
        setValue(Number(nextValue) > 0 ? nextValue : "");
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      } catch {
        setError("Could not save the discount. Please try again.");
      }
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!tooHigh) save(value);
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex items-center gap-2">
        <div
          role="group"
          aria-label="Discount type"
          className="flex h-9 shrink-0 overflow-hidden rounded-lg border border-stone-200"
        >
          {TYPES.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={type === t.value}
              aria-label={t.value === "PERCENT" ? "Percentage" : "Amount in rupees"}
              disabled={isPending}
              onClick={() => changeType(t.value)}
              className={cn(
                "w-10 text-sm font-semibold transition-colors",
                type === t.value
                  ? "bg-admin-800 text-white"
                  : "bg-white text-stone-600 hover:bg-stone-50",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <input
          type="number"
          inputMode="decimal"
          min={0}
          step={0.01}
          value={value}
          disabled={isPending}
          onChange={(e) => {
            setValue(e.target.value);
            setSaved(false);
            setError("");
          }}
          placeholder="0"
          aria-label={type === "PERCENT" ? "Discount percentage" : "Discount amount"}
          aria-invalid={message !== ""}
          className="h-9 min-w-0 flex-1 rounded-lg border border-stone-200 px-3 text-sm outline-none focus:border-admin-800"
        />
        <button
          type="submit"
          disabled={isPending || tooHigh !== ""}
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-admin-800 px-3 py-2 text-xs font-semibold text-white hover:bg-admin-700 disabled:opacity-50"
        >
          {saved ? (
            <><Check className="h-3.5 w-3.5" /> Saved</>
          ) : (
            <><BadgePercent className="h-3.5 w-3.5" /> Set</>
          )}
        </button>
      </div>

      {message ? (
        <p role="alert" className="text-xs text-red-600">{message}</p>
      ) : num > 0 ? (
        <p className="text-xs text-stone-500">
          {formatINR(subtotal)} − {formatINR(preview.discountAmount)} ={" "}
          {formatINR(preview.taxable)} · Total {formatINR(preview.total)}
        </p>
      ) : null}

      {hasDiscount && (
        <button
          type="button"
          disabled={isPending}
          onClick={() => save("")}
          className="w-fit text-xs font-medium text-red-600 hover:underline disabled:opacity-50"
        >
          Remove discount
        </button>
      )}
    </form>
  );
}
