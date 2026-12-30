"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeMobile, partyMobile } from "@/lib/customer-details";
import { findMobileOwner, lockMobile, releaseDeletedMobiles } from "@/lib/party-accounts";

async function checkAdmin() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") throw new Error("Unauthorized");
}

export async function restoreProduct(id: string) {
  await checkAdmin();
  await prisma.product.update({ where: { id }, data: { deletedAt: null } });
  revalidateTag("products", "max");
  revalidatePath("/admin/products");
  revalidatePath("/admin/recycle-bin");
}

export async function permanentDeleteProduct(id: string) {
  await checkAdmin();
  await prisma.product.delete({ where: { id } });
  revalidatePath("/admin/recycle-bin");
}

export async function restoreOrder(id: string) {
  await checkAdmin();
  await prisma.order.update({ where: { id }, data: { deletedAt: null } });
  revalidateTag("orders", {});
  revalidateTag("admin-stats", {});
  revalidatePath("/admin/orders");
  revalidatePath("/admin/recycle-bin");
}

export async function permanentDeleteOrder(id: string) {
  await checkAdmin();
  await prisma.order.delete({ where: { id } });
  revalidatePath("/admin/recycle-bin");
}

export async function restoreParty(id: string): Promise<{ error: string } | undefined> {
  await checkAdmin();
  const error = await prisma.$transaction(async (tx) => {
    const party = await tx.party.findUniqueOrThrow({
      where: { id },
      select: { mobile: true },
    });
    const mobile = partyMobile(party.mobile);
    const key = normalizeMobile(mobile);
    await lockMobile(tx, key);
    // The customer may have ordered again since and have a new party
    const owner = await findMobileOwner(tx, key, id);
    if (owner) {
      return `Cannot restore: ${owner.ownerName} already has a party with ${owner.mobile}.`;
    }
    // Another deleted party may be holding the number
    await releaseDeletedMobiles(tx, key);
    await tx.party.update({ where: { id }, data: { deletedAt: null, mobile } });
    return null;
  });
  if (error) return { error };
  revalidateTag("admin-stats", {});
  revalidateTag("parties", {});
  revalidatePath("/admin/parties");
  revalidatePath("/admin/recycle-bin");
}

export async function permanentDeleteParty(id: string) {
  await checkAdmin();
  await prisma.party.delete({ where: { id } });
  revalidatePath("/admin/recycle-bin");
}
