"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Package, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { ProductsGrid, type GridProduct } from "./ProductsGrid";

type Category = { id: string; name: string; slug: string };

// "2-7048" and "27048" should find each other: compare letters/digits only.
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function ProductsBrowser({
  products,
  categories,
  cat,
  initialQuery,
}: {
  products: GridProduct[];
  categories: Category[];
  cat?: string;
  initialQuery: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  // Filtering runs in the browser on the already-loaded list — instant.
  const deferredQuery = useDeferredValue(query);

  // Keep ?q= in the address bar (no server request) so refresh/back keep it.
  useEffect(() => {
    const url = new URL(window.location.href);
    const term = deferredQuery.trim();
    if (term) url.searchParams.set("q", term);
    else url.searchParams.delete("q");
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, "", url.href);
    }
  }, [deferredQuery]);

  const filtered = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    if (!term) return products;
    const normTerm = normalize(term);
    const starts: GridProduct[] = [];
    const contains: GridProduct[] = [];
    for (const p of products) {
      const sku = p.sku.toLowerCase();
      const name = p.name.toLowerCase();
      if (sku.startsWith(term) || name.startsWith(term)) {
        starts.push(p);
      } else if (
        sku.includes(term) ||
        name.includes(term) ||
        (normTerm !== "" &&
          (normalize(sku).includes(normTerm) || normalize(name).includes(normTerm)))
      ) {
        contains.push(p);
      }
    }
    return [...starts, ...contains];
  }, [deferredQuery, products]);

  const term = query.trim();

  return (
    <>
      <div className="flex flex-col gap-1.5">
        <div className="flex h-10 items-center gap-2 rounded-lg border border-stone-200 bg-white px-3 focus-within:border-admin-800">
          <Search className="h-4 w-4 shrink-0 text-stone-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            placeholder="Search by SKU or name…"
            aria-label="Search products"
            autoComplete="off"
            className="h-full flex-1 bg-transparent text-[16px] outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="text-stone-400 hover:text-stone-600"
              aria-label="Clear search"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {term && (
          <p className="px-1 text-xs text-stone-500">
            {filtered.length} of {products.length} products match “{term}”
          </p>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto">
        <Link
          href={{ pathname: "/admin/products", query: term ? { q: term } : {} }}
          className={`h-8 shrink-0 rounded-full px-3 text-sm font-medium leading-8 ${!cat ? "bg-admin-800 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
        >
          All
        </Link>
        {categories.map((c) => (
          <Link
            key={c.id}
            href={{
              pathname: "/admin/products",
              query: term ? { q: term, cat: c.slug } : { cat: c.slug },
            }}
            className={`h-8 shrink-0 rounded-full px-3 text-sm font-medium leading-8 ${cat === c.slug ? "bg-admin-800 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
          >
            {c.name}
          </Link>
        ))}
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title="No products found"
          description="Add your first product to get started."
          action={
            <Link href="/admin/products/new">
              <Button variant="admin" size="sm">
                <Plus className="h-4 w-4" /> Add product
              </Button>
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No matching products"
          description={`Nothing matches “${term}”. Try a shorter SKU or name.`}
        />
      ) : (
        <ProductsGrid products={filtered} categories={categories} />
      )}
    </>
  );
}
