import { notFound } from "next/navigation";
import Link from "next/link";
import { unstable_cache } from "next/cache";
import { ChevronLeft } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { formatINR } from "@/lib/format";
import { sortSizes } from "@/lib/size";
import { Badge } from "@/components/ui/Badge";
import { VariantPicker } from "./VariantPicker";
import { ImageCarousel } from "@/components/ImageCarousel";
import { cdnImg } from "@/lib/cdn";
import { cn } from "@/lib/cn";

// Static per product (ISR): built on the first visit, then served from the CDN so
// catalog links can prefetch the whole page. Expires with the "products" tag.
export const revalidate = 300;
export function generateStaticParams() {
  return [];
}

// Cached — repeat visits to the same product skip the DB round-trip entirely.
// Invalidated instantly on admin edit/delete via revalidateTag("products").
const getCachedProduct = unstable_cache(
  async (id: string) => {
    const product = await prisma.product.findUnique({
      where: { id, isActive: true, deletedAt: null },
      include: {
        images: { orderBy: { sortOrder: "asc" } },
        sizes: { orderBy: { size: "asc" } },
      },
    });
    if (!product) return null;

    // Other colors of the same design (linked by admin), incl. this one so the
    // strip keeps a stable order and highlights the current product.
    const colors = product.variantGroupId
      ? await prisma.product.findMany({
          where: {
            variantGroupId: product.variantGroupId,
            isActive: true,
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

    return {
      ...product,
      colors: colors.map((c) => ({
        id: c.id,
        label: c.colorName || c.sku,
        image: c.images[0]?.url ?? null,
      })),
    };
  },
  ["product-detail"],
  { revalidate: 300, tags: ["products"] },
);

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Let DB errors throw: catching them here would cache a 404 for a real product.
  const product = await getCachedProduct(id);

  if (!product) notFound();

  const mainImage =
    product.images.find((i) => i.isMain)?.url ?? product.images[0]?.url ?? null;

  const pickerProduct = {
    id: product.id,
    name: product.sku,
    image: mainImage,
    price: Number(product.price.toString()),
    mrp: product.mrp ? Number(product.mrp.toString()) : undefined,
    sizes: sortSizes(
      product.sizes.map((s) => ({ id: s.id, size: s.size, stockStatus: s.stockStatus }))
    ),
  };

  return (
    <div className="animate-fade-up flex flex-col gap-4" style={{ paddingBottom: "calc(160px + env(safe-area-inset-bottom))" }}>
      <Link
        href="/customer/catalog"
        className="tap-scale inline-flex w-fit items-center gap-1 text-sm font-medium text-stone-600"
      >
        <ChevronLeft className="h-4 w-4" /> Back to catalog
      </Link>

      <div className="overflow-hidden rounded-2xl shadow-[0_2px_10px_rgba(0,0,0,0.04),0_16px_36px_-18px_rgba(139,26,46,0.22)]">
        <ImageCarousel images={product.images} alt={product.name} />
      </div>

      <div>
        <h1 className="mt-1 text-xl font-extrabold tracking-wide text-stone-900">
          {product.sku}
        </h1>
        <div className="mt-1.5 flex items-center gap-2 flex-wrap">
          <span className="text-2xl font-extrabold text-brand-700">
            {formatINR(product.price)}
          </span>
          {product.mrp && Number(product.mrp) > Number(product.price) && (
            <>
              <span className="text-sm text-stone-400 line-through">
                {formatINR(product.mrp)}
              </span>
              <span className="rounded-md bg-rose-600 px-1.5 py-0.5 text-xs font-bold text-white shadow-sm">
                -{Math.round(((Number(product.mrp) - Number(product.price)) / Number(product.mrp)) * 100)}% off
              </span>
            </>
          )}
        </div>
      </div>

      {product.colors.length > 1 && (
        <div>
          <p className="mb-2 text-sm font-semibold text-stone-800">
            Available in {product.colors.length} colors
            {product.colorName && (
              <span className="font-normal text-stone-500"> · {product.colorName}</span>
            )}
          </p>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {product.colors.map((c) => {
              const current = c.id === product.id;
              return (
                <Link
                  key={c.id}
                  href={`/customer/catalog/${c.id}`}
                  replace
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "tap-scale flex w-20 shrink-0 flex-col items-center gap-1 rounded-xl border-2 bg-white p-1.5",
                    current
                      ? "border-brand-700"
                      : "border-stone-200 hover:border-brand-400",
                  )}
                >
                  {c.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={cdnImg(c.image, 160)}
                      alt={c.label}
                      loading="lazy"
                      className="aspect-square w-full rounded-lg object-cover"
                    />
                  ) : (
                    <div className="aspect-square w-full rounded-lg bg-stone-100" />
                  )}
                  <span
                    className={cn(
                      "w-full truncate text-center text-[11px] leading-tight",
                      current ? "font-semibold text-brand-700" : "text-stone-600",
                    )}
                  >
                    {c.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <VariantPicker key={product.id} product={pickerProduct} />
    </div>
  );
}
