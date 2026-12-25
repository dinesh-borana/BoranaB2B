import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCachedCategories } from "@/lib/data-cache";
import { BulkPriceClient } from "./BulkPriceClient";

export const metadata = { title: "Bulk price change · Products · Admin" };
export const dynamic = "force-dynamic";

export default async function BulkPricePage() {
  // Read prices fresh from the DB (no cache) — the "old price" must be exact.
  const [products, categories] = await Promise.all([
    prisma.product.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        sku: true,
        name: true,
        price: true,
        mrp: true,
        isActive: true,
        categories: { select: { id: true } },
        images: {
          select: { url: true },
          orderBy: [{ isMain: "desc" }, { sortOrder: "asc" }],
          take: 1,
        },
      },
      orderBy: { sku: "asc" },
    }),
    getCachedCategories().catch(() => []),
  ]);

  const rows = products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    price: p.price.toString(),
    mrp: p.mrp?.toString() ?? null,
    isActive: p.isActive,
    categoryIds: p.categories.map((c) => c.id),
    image: p.images[0]?.url ?? null,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div>
        <Link
          href="/admin/products"
          className="mb-3 flex items-center gap-1 text-xs text-stone-500 hover:text-stone-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Products
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight text-stone-900">
          Bulk price change
        </h1>
        <p className="mt-1 text-sm text-stone-500">
          Type a new price next to any product, review, and save all at once.
        </p>
      </div>

      <BulkPriceClient
        products={rows}
        categories={categories.map((c) => ({ id: c.id, name: c.name }))}
      />
    </div>
  );
}
