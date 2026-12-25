import { notFound } from "next/navigation";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProductForm } from "../../ProductForm";
import { getCachedCategories, getCachedColorLinkOptions } from "@/lib/data-cache";

export const metadata = { title: "Edit product · Admin" };

export default async function EditProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const [product, categories, colorOptions] = await Promise.all([
    prisma.product
      .findUnique({
        where: { id },
        include: {
          categories: true,
          images: { orderBy: { sortOrder: "asc" } },
          sizes: { orderBy: { size: "asc" } },
        },
      })
      .catch(() => null),
    getCachedCategories().catch(() => []),
    getCachedColorLinkOptions().catch(() => []),
  ]);

  if (!product) notFound();

  const siblings = product.variantGroupId
    ? await prisma.product.findMany({
        where: {
          variantGroupId: product.variantGroupId,
          id: { not: product.id },
          deletedAt: null,
        },
        select: {
          id: true,
          sku: true,
          colorName: true,
          images: {
            select: { url: true },
            orderBy: [{ isMain: "desc" }, { sortOrder: "asc" }],
            take: 1,
          },
        },
        orderBy: { sku: "asc" },
      })
    : [];

  const initial = {
    id: product.id,
    name: product.name,
    sku: product.sku,
    description: product.description ?? "",
    categoryIds: product.categories.map((c) => c.id),
    isActive: product.isActive,
    price: product.price.toString(),
    mrp: product.mrp?.toString() ?? "",
    imageUrls: product.images.map((i) => i.url),
    sizes: product.sizes.map((s) => ({
      size: s.size,
      stockStatus: s.stockStatus,
    })),
    colorName: product.colorName ?? "",
    variantGroupId: product.variantGroupId,
    linkedColors: siblings.map((p) => ({
      id: p.id,
      sku: p.sku,
      colorName: p.colorName,
      image: p.images[0]?.url ?? null,
    })),
  };

  return (
    <div className="flex flex-col gap-4 max-w-2xl">
      <Link
        href={`/admin/products/${id}`}
        className="inline-flex w-fit items-center gap-1 text-sm text-stone-600"
      >
        <ChevronLeft className="h-4 w-4" /> Back
      </Link>
      <PageHeader title={`Edit: ${product.name}`} />
      <ProductForm categories={categories} colorOptions={colorOptions} initial={initial} />
    </div>
  );
}
