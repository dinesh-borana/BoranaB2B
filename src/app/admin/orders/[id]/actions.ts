"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { notifyParty } from "@/lib/notifications";
import { computeOrderTotals } from "@/lib/order-totals";
import type { DiscountType, OrderStatus, Prisma } from "@prisma/client";

/**
 * Applies a shipping or discount change and recalculates the order. The row is
 * locked so two changes at the same moment cannot overwrite each other's total.
 */
async function recalculateOrder(
  orderId: string,
  change: { shipping?: number; discount?: { type: DiscountType | null; value: number } },
): Promise<{ error?: string }> {
  return prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: {
        subtotal: true,
        gstRate: true,
        shippingCharges: true,
        discountType: true,
        discountValue: true,
      },
    });
    if (!order) return { error: "Order not found." };

    const subtotal = Number(order.subtotal);
    const discountType = change.discount ? change.discount.type : order.discountType;
    const discountValue = change.discount ? change.discount.value : Number(order.discountValue);
    const shipping = change.shipping ?? Number(order.shippingCharges);

    if (change.discount?.type === "AMOUNT" && discountValue > subtotal) {
      return { error: "Discount cannot be more than the subtotal." };
    }

    const { discountAmount, gstAmount, total } = computeOrderTotals({
      subtotal,
      gstRate: Number(order.gstRate),
      discountType,
      discountValue,
      shipping,
    });

    await tx.order.update({
      where: { id: orderId },
      data: {
        shippingCharges: shipping,
        discountType,
        discountValue,
        discountAmount,
        gstAmount,
        total,
      },
    });
    return {};
  });
}

function refreshOrderPages(orderId: string) {
  revalidateTag("admin-stats", {});
  revalidateTag("orders", {});
  revalidatePath(`/admin/orders/${orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/dashboard");
}

export async function updateShippingAction(formData: FormData) {
  const session = await auth();
  if (session?.user.role !== "ADMIN") throw new Error("Unauthorized");

  const orderId = z.string().min(1).parse(formData.get("orderId"));
  const shipping = Math.max(0, Number(formData.get("shippingCharges")) || 0);

  const res = await recalculateOrder(orderId, { shipping });
  if (res.error) throw new Error(res.error);

  refreshOrderPages(orderId);
}

const discountSchema = z
  .object({
    orderId: z.string().min(1),
    discountType: z.enum(["PERCENT", "AMOUNT"]),
    discountValue: z.coerce
      .number({ error: "Enter a valid discount." })
      .min(0, "Discount cannot be negative.")
      .transform((n) => Math.round(n * 100) / 100),
  })
  .refine((d) => d.discountType !== "PERCENT" || d.discountValue <= 100, {
    message: "Discount cannot be more than 100%.",
  });

export async function updateDiscountAction(formData: FormData): Promise<{ error?: string }> {
  const session = await auth();
  if (session?.user.role !== "ADMIN") return { error: "Unauthorized." };

  const parsed = discountSchema.safeParse({
    orderId: formData.get("orderId"),
    discountType: formData.get("discountType"),
    discountValue: formData.get("discountValue"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { orderId, discountType, discountValue } = parsed.data;

  const res = await recalculateOrder(orderId, {
    discount: {
      type: discountValue > 0 ? discountType : null,
      value: discountValue,
    },
  });
  if (res.error) return res;

  refreshOrderPages(orderId);
  return {};
}

const schema = z.object({
  orderId: z.string(),
  status: z.enum([
    "PENDING",
    "CONFIRMED",
    "PACKING",
    "SHIPPED",
    "DELIVERED",
    "REJECTED",
    "CANCELLED",
  ]),
  note: z.string().max(500).optional(),
});

const statusMessages: Partial<Record<OrderStatus, { title: string; body: (num: string) => string }>> = {
  CONFIRMED:  { title: "✅ Order confirmed!",   body: (n) => `Great news! Your order #${n} has been confirmed by Borana Jewels. We'll start processing it shortly.` },
  PACKING:    { title: "📦 Order being packed", body: (n) => `Your order #${n} is being packed and will be shipped soon.` },
  SHIPPED:    { title: "🚚 Order shipped!",      body: (n) => `Your order #${n} is on its way! You'll receive it soon.` },
  DELIVERED:  { title: "🎉 Order delivered!",   body: (n) => `Your order #${n} has been delivered successfully. Thank you for ordering from Borana Jewels!` },
  REJECTED:   { title: "Order rejected",        body: (n) => `Your order #${n} was rejected. Please contact us for more details.` },
  CANCELLED:  { title: "Order cancelled",       body: (n) => `Your order #${n} has been cancelled.` },
};

export async function updateOrderStatus(formData: FormData) {
  const session = await auth();
  if (session?.user.role !== "ADMIN") throw new Error("Unauthorized");

  const parsed = schema.parse({
    orderId: formData.get("orderId"),
    status: formData.get("status"),
    note: formData.get("note") ?? "",
  });

  // Fetch order for partyId + orderNumber before updating
  const order = await prisma.order.findUnique({
    where: { id: parsed.orderId },
    select: { partyId: true, orderNumber: true },
  });

  await prisma.$transaction([
    prisma.order.update({
      where: { id: parsed.orderId },
      data: { status: parsed.status as OrderStatus },
    }),
    prisma.orderStatusHistory.create({
      data: {
        orderId: parsed.orderId,
        status: parsed.status as OrderStatus,
        note: parsed.note || null,
        changedBy: session.user.id,
      },
    }),
  ]);

  // Send notification to the party
  const msg = statusMessages[parsed.status as OrderStatus];
  if (msg && order?.partyId) {
    await notifyParty(
      order.partyId,
      "ORDER_STATUS",
      msg.title,
      msg.body(order.orderNumber),
      `/customer/orders/${parsed.orderId}`,
    );
  }

  revalidateTag("admin-stats", {});
  revalidateTag("orders", {});
  revalidatePath(`/admin/orders/${parsed.orderId}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin/dashboard");
}
