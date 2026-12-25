"use server";

import { redirect } from "next/navigation";
import { revalidatePath, revalidateTag } from "next/cache";
import { after } from "next/server";
import { randomUUID } from "crypto";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatINR } from "@/lib/format";
import { notifyAllParties } from "@/lib/notifications";

const productSchema = z.object({
  name: z.string().min(1).max(200),
  sku: z.string().min(1).max(80),
  description: z.string().max(2000).optional(),
  categoryIds: z.array(z.string()).default([]),
  isActive: z.boolean().default(true),
  price: z.number().positive(),
  mrp: z.number().positive().optional(),
  colorName: z.string().trim().max(50).optional(),
  linkedProductIds: z.array(z.string().min(1)).max(50).default([]),
  imageUrls: z.array(z.string().url()).max(5).default([]),
  sizes: z.array(
    z.object({
      size: z.string().min(1),
      stockStatus: z
        .enum(["IN_STOCK", "MADE_TO_ORDER", "OUT_OF_STOCK"])
        .default("IN_STOCK"),
    }),
  ),
});

async function checkAdmin() {
  const session = await auth();
  if (session?.user.role !== "ADMIN") throw new Error("Unauthorized");
  return session;
}

/**
 * Makes `productId` + `linkedIds` exactly one color group:
 * - linked products join this product's group (moving out of any other group),
 * - products that were in this group but are no longer listed leave it,
 * - any group left with a single member is dissolved.
 */
async function syncColorGroup(
  tx: Prisma.TransactionClient,
  productId: string,
  linkedIds: string[],
) {
  const self = await tx.product.findUnique({
    where: { id: productId },
    select: { variantGroupId: true },
  });
  const currentGroup = self?.variantGroupId ?? null;

  const wanted = [...new Set(linkedIds)].filter((id) => id !== productId);
  const linked = wanted.length
    ? await tx.product.findMany({
        where: { id: { in: wanted }, deletedAt: null },
        select: { id: true, variantGroupId: true },
      })
    : [];
  const memberIds = [productId, ...linked.map((p) => p.id)];

  const touched = new Set<string>();
  if (currentGroup) touched.add(currentGroup);
  for (const p of linked) if (p.variantGroupId) touched.add(p.variantGroupId);

  if (currentGroup) {
    await tx.product.updateMany({
      where: { variantGroupId: currentGroup, id: { notIn: memberIds } },
      data: { variantGroupId: null },
    });
  }

  if (linked.length) {
    const groupId = currentGroup ?? randomUUID();
    await tx.product.updateMany({
      where: { id: { in: memberIds } },
      data: { variantGroupId: groupId },
    });
  } else if (currentGroup) {
    await tx.product.update({
      where: { id: productId },
      data: { variantGroupId: null },
    });
  }

  for (const g of touched) {
    const count = await tx.product.count({ where: { variantGroupId: g } });
    if (count === 1) {
      await tx.product.updateMany({
        where: { variantGroupId: g },
        data: { variantGroupId: null },
      });
    }
  }
}

export async function createProduct(formData: FormData): Promise<{ error: string } | void> {
  await checkAdmin();

  const raw = JSON.parse(formData.get("payload")?.toString() ?? "{}");
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const data = parsed.data;

  let product: { id: string };
  try {
    product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          name: data.name,
          sku: data.sku,
          description: data.description,
          colorName: data.colorName || null,
          categories: data.categoryIds.length
            ? { connect: data.categoryIds.map((id) => ({ id })) }
            : undefined,
          isActive: data.isActive,
          price: data.price,
          mrp: data.mrp ?? null,
          images: {
            create: data.imageUrls.map((url, i) => ({
              url,
              isMain: i === 0,
              sortOrder: i,
            })),
          },
          sizes: {
            create: data.sizes.map((s) => ({
              size: s.size,
              stockStatus: s.stockStatus,
            })),
          },
        },
      });
      await syncColorGroup(tx, created.id, data.linkedProductIds);
      return created;
    }, { timeout: 15000 });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { error: "A product with this SKU already exists. Please use a different SKU." };
    }
    throw err;
  }

  revalidateTag("products", "max");
  revalidatePath("/admin/products");
  redirect(`/admin/products/${product.id}`);
}

export async function updateProduct(productId: string, formData: FormData): Promise<{ error: string } | void> {
  await checkAdmin();

  const raw = JSON.parse(formData.get("payload")?.toString() ?? "{}");
  const parsed = productSchema.safeParse(raw);
  if (!parsed.success) {
    return { error: parsed.error.issues.map((i) => i.message).join(", ") };
  }
  const data = parsed.data;

  // Fetch old state before updating to detect discount changes
  const oldProduct = await prisma.product.findUnique({
    where: { id: productId },
    select: { mrp: true, price: true },
  });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.productImage.deleteMany({ where: { productId } });
      await tx.productSize.deleteMany({ where: { productId } });

      await tx.product.update({
        where: { id: productId },
        data: {
          name: data.name,
          sku: data.sku,
          description: data.description,
          colorName: data.colorName || null,
          categories: { set: data.categoryIds.map((id) => ({ id })) },
          isActive: data.isActive,
          price: data.price,
          mrp: data.mrp ?? null,
          images: {
            create: data.imageUrls.map((url, i) => ({
              url,
              isMain: i === 0,
              sortOrder: i,
            })),
          },
          sizes: {
            create: data.sizes.map((s) => ({
              size: s.size,
              stockStatus: s.stockStatus,
            })),
          },
        },
      });
      await syncColorGroup(tx, productId, data.linkedProductIds);
    }, { timeout: 15000 });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      return { error: "A product with this SKU already exists. Please use a different SKU." };
    }
    throw err;
  }

  // Send DISCOUNT notification only when a genuine discount is newly added or increased.
  const oldPrice = oldProduct?.price ? Number(oldProduct.price.toString()) : null;
  const oldMrp   = oldProduct?.mrp  ? Number(oldProduct.mrp.toString())   : null;

  const oldHasDiscount = oldMrp !== null && oldPrice !== null && oldMrp > oldPrice;
  const newHasDiscount = data.mrp !== undefined && data.mrp > data.price;

  if (newHasDiscount) {
    const newPct = Math.round(((data.mrp! - data.price) / data.mrp!) * 100);
    const oldPct = oldHasDiscount && oldMrp && oldPrice
      ? Math.round(((oldMrp - oldPrice) / oldMrp) * 100)
      : 0;

    const discountJustAdded  = !oldHasDiscount;
    const discountIncreased  = oldHasDiscount && newPct > oldPct;

    if (discountJustAdded || discountIncreased) {
      after(() =>
        notifyAllParties(
          "DISCOUNT",
          `🎉 ${newPct}% off on ${data.name}!`,
          `Now only ${formatINR(data.price)} — was ${formatINR(data.mrp!)}. Tap to order.`,
          `/customer/catalog/${productId}`,
        ).catch(() => {}),
      );
    }
  }

  revalidateTag("products", "max");
  revalidateTag(`product-${productId}`, {});
  revalidatePath("/admin/products");
  revalidatePath(`/admin/products/${productId}`);
  redirect(`/admin/products/${productId}`);
}

export async function deleteProduct(productId: string) {
  await checkAdmin();
  await prisma.product.update({ where: { id: productId }, data: { deletedAt: new Date() } });
  revalidateTag("products", "max");
  revalidateTag(`product-${productId}`, {});
  revalidatePath("/admin/products");
  redirect("/admin/products");
}

export async function bulkDeleteProducts(
  productIds: string[],
): Promise<{ error?: string }> {
  await checkAdmin();
  if (!productIds.length) return {};

  try {
    await prisma.product.updateMany({
      where: { id: { in: productIds } },
      data: { deletedAt: new Date() },
    });
  } catch (err) {
    console.error("bulkDeleteProducts error:", err);
    return { error: "Failed to delete products. Please try again." };
  }

  revalidateTag("products", "max");
  revalidatePath("/admin/products");
  return {};
}

/**
 * Links the selected products as colors of each other. Additive only: if a
 * selected product is already linked to other colors, those join the same
 * group too — nothing gets unlinked.
 */
export async function bulkLinkColors(
  productIds: string[],
): Promise<{ error?: string; count?: number }> {
  await checkAdmin();
  const ids = [...new Set(productIds)];
  if (ids.length < 2) return { error: "Select at least 2 products to add as variants." };

  try {
    const count = await prisma.$transaction(async (tx) => {
      const rows = await tx.product.findMany({
        where: { id: { in: ids }, deletedAt: null },
        select: { id: true, variantGroupId: true },
      });
      if (rows.length < 2) return 0;

      const existingGroups = [
        ...new Set(rows.map((r) => r.variantGroupId).filter((g): g is string => !!g)),
      ];
      const groupId = existingGroups[0] ?? randomUUID();

      await tx.product.updateMany({
        where: {
          OR: [
            { id: { in: rows.map((r) => r.id) } },
            ...(existingGroups.length ? [{ variantGroupId: { in: existingGroups } }] : []),
          ],
        },
        data: { variantGroupId: groupId },
      });

      return tx.product.count({ where: { variantGroupId: groupId, deletedAt: null } });
    }, { timeout: 15000 });

    if (count < 2) return { error: "Select at least 2 products to add as variants." };

    revalidateTag("products", "max");
    revalidatePath("/admin/products");
    return { count };
  } catch (err) {
    console.error("bulkLinkColors error:", err);
    return { error: "Failed to add variants. Please try again." };
  }
}

export async function bulkAssignCategories(
  productIds: string[],
  categoryIds: string[],
): Promise<{ error?: string }> {
  await checkAdmin();
  if (!productIds.length || !categoryIds.length) return {};

  try {
    // Single round trip: a per-product update loop inside an interactive
    // transaction blows past Prisma's 5s timeout at ~25+ products (P2028).
    await prisma.$executeRaw`
      INSERT INTO "_CategoryToProduct" ("A", "B")
      SELECT c, p
      FROM unnest(${categoryIds}::text[]) AS c
      CROSS JOIN unnest(${productIds}::text[]) AS p
      ON CONFLICT DO NOTHING
    `;
  } catch (err) {
    console.error("bulkAssignCategories error:", err);
    return { error: "Failed to assign categories. Please try again." };
  }

  revalidateTag("products", "max");
  revalidatePath("/admin/products");
  return {};
}
