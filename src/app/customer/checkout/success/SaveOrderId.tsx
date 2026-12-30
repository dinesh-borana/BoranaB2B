"use client";

import { useEffect } from "react";
import { useCart } from "@/lib/cart-store";

export function SaveOrderId({ orderId }: { orderId: string }) {
  const { clear } = useCart();

  useEffect(() => {
    try {
      const existing: string[] = JSON.parse(
        localStorage.getItem("borana-orders") ?? "[]",
      );
      // Already handled: opening this page again must not empty a new cart
      if (existing.includes(orderId)) return;
      localStorage.setItem(
        "borana-orders",
        JSON.stringify([orderId, ...existing].slice(0, 50)),
      );
    } catch {
      // ignore storage errors
    }
    clear();
  }, [orderId, clear]);

  return null;
}
