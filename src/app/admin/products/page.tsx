import Link from "next/link";
import { Plus, Upload, Tag, IndianRupee } from "lucide-react";
import { getCachedCategories, getCachedProductsList } from "@/lib/data-cache";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { ProductsBrowser } from "./ProductsBrowser";

export const metadata = { title: "Products · Admin" };

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cat?: string }>;
}) {
  const { q, cat } = await searchParams;

  const [products, categories] = await Promise.all([
    // Search (q) is filtered instantly in the browser; only category is server-side.
    getCachedProductsList(undefined, cat).catch(() => []),
    getCachedCategories().catch(() => []),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Products"
        description={`${products.length} products`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/admin/products/bulk-assign">
              <Button variant="secondary" size="sm">
                <Tag className="h-4 w-4" /> Bulk assign
              </Button>
            </Link>
            <Link href="/admin/products/bulk-price">
              <Button variant="secondary" size="sm">
                <IndianRupee className="h-4 w-4" /> Bulk price
              </Button>
            </Link>
            <Link href="/admin/products/bulk-upload">
              <Button variant="secondary" size="sm">
                <Upload className="h-4 w-4" /> Bulk upload
              </Button>
            </Link>
            <Link href="/admin/products/new">
              <Button variant="admin" size="sm">
                <Plus className="h-4 w-4" /> Add product
              </Button>
            </Link>
          </div>
        }
      />

      <ProductsBrowser
        products={products}
        categories={categories}
        cat={cat}
        initialQuery={q ?? ""}
      />
    </div>
  );
}
