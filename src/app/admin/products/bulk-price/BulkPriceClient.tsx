"use client";

import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, Package, Search, X } from "lucide-react";
import { formatINR, formatINRWithPaise } from "@/lib/format";
import { cdnImg } from "@/lib/cdn";
import { bulkUpdatePrices } from "../actions";

type Row = {
  id: string;
  sku: string;
  name: string;
  price: string;
  mrp: string | null;
  isActive: boolean;
  categoryIds: string[];
  image: string | null;
};

type Category = { id: string; name: string };

const PRICE_RE = /^\d{1,8}(\.\d{1,2})?$/;
const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
// Compare money in paise so 176 and 176.00 count as the same price.
const paise = (v: string) => Math.round(Number(v) * 100);
const money = (v: string | number) =>
  Number.isInteger(Number(v)) ? formatINR(v) : formatINRWithPaise(v);

// Keep only digits and a single dot with max 2 decimals while typing.
function cleanPriceInput(v: string): string {
  let out = v.replace(/[^0-9.]/g, "");
  const dot = out.indexOf(".");
  if (dot !== -1) {
    out = out.slice(0, dot + 1) + out.slice(dot + 1).replace(/\./g, "").slice(0, 2);
  }
  return out;
}

function isValidPrice(v: string) {
  return PRICE_RE.test(v) && Number(v) > 0;
}

export function BulkPriceClient({
  products,
  categories,
}: {
  products: Row[];
  categories: Category[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [catId, setCatId] = useState<string>("");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [applyAll, setApplyAll] = useState("");
  const [showReview, setShowReview] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [result, setResult] = useState<{ updated: number; skipped: string[] } | null>(null);
  const [isPending, startTransition] = useTransition();

  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const filtered = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    const normTerm = normalize(term);
    const inCat = catId ? products.filter((p) => p.categoryIds.includes(catId)) : products;
    if (!term) return inCat;
    const starts: Row[] = [];
    const contains: Row[] = [];
    for (const p of inCat) {
      const sku = p.sku.toLowerCase();
      const name = p.name.toLowerCase();
      if (sku.startsWith(term) || name.startsWith(term)) starts.push(p);
      else if (
        sku.includes(term) ||
        name.includes(term) ||
        (normTerm !== "" &&
          (normalize(sku).includes(normTerm) || normalize(name).includes(normTerm)))
      )
        contains.push(p);
    }
    return [...starts, ...contains];
  }, [deferredQuery, catId, products]);

  // Every typed price across all products (also ones hidden by the filter).
  const { changes, invalidCount } = useMemo(() => {
    const changes: { row: Row; newPrice: string }[] = [];
    let invalidCount = 0;
    for (const [id, raw] of Object.entries(edits)) {
      const v = raw.trim();
      const row = byId.get(id);
      if (!row || v === "") continue;
      if (!isValidPrice(v)) {
        invalidCount++;
        continue;
      }
      if (paise(v) !== paise(row.price)) changes.push({ row, newPrice: v });
    }
    changes.sort((a, b) => a.row.sku.localeCompare(b.row.sku));
    return { changes, invalidCount };
  }, [edits, byId]);

  function setEdit(id: string, value: string) {
    setResult(null);
    setEdits((prev) => {
      const next = { ...prev };
      if (value === "") delete next[id];
      else next[id] = value;
      return next;
    });
  }

  function applyToShown() {
    const v = applyAll.trim();
    if (!isValidPrice(v)) return;
    setResult(null);
    setEdits((prev) => {
      const next = { ...prev };
      for (const p of filtered) next[p.id] = v;
      return next;
    });
    setApplyAll("");
  }

  function focusNext(current: HTMLInputElement) {
    const inputs = Array.from(
      document.querySelectorAll<HTMLInputElement>("input[data-price-input]"),
    );
    const i = inputs.indexOf(current);
    if (i !== -1 && inputs[i + 1]) inputs[i + 1].focus();
    else current.blur();
  }

  function handleSave() {
    setSaveError(null);
    const payload = changes.map((c) => ({
      id: c.row.id,
      oldPrice: c.row.price,
      newPrice: c.newPrice,
    }));
    startTransition(async () => {
      const res = await bulkUpdatePrices(payload);
      if (res.error) {
        setSaveError(res.error);
        return;
      }
      const skipped = (res.skippedIds ?? []).map((id) => byId.get(id)?.sku ?? id);
      setResult({ updated: res.updatedIds?.length ?? 0, skipped });
      setEdits({});
      setShowReview(false);
      router.refresh(); // reload the page data so "old price" shows the saved values
    });
  }

  const applyValid = isValidPrice(applyAll.trim());
  const term = query.trim();

  return (
    <>
      {/* ── Result banner ── */}
      {result && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-2.5 ${
            result.skipped.length
              ? "border-amber-200 bg-amber-50"
              : "border-emerald-200 bg-emerald-50"
          }`}
        >
          <div className="text-sm">
            {result.updated > 0 && (
              <p className="font-medium text-emerald-800">
                <Check className="mr-1 inline h-3.5 w-3.5" />
                {result.updated} price{result.updated !== 1 ? "s" : ""} updated
              </p>
            )}
            {result.skipped.length > 0 && (
              <p className="mt-0.5 text-amber-800">
                Not updated (price was changed elsewhere or product deleted — the
                latest prices are now shown): {result.skipped.join(", ")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => setResult(null)}
            className="text-stone-500 hover:text-stone-700"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Search ── */}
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
        <p className="px-1 text-xs text-stone-500">
          Showing {filtered.length} of {products.length} products
          {term && <> matching “{term}”</>}
        </p>
      </div>

      {/* ── Category filter ── */}
      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setCatId("")}
            className={`h-8 shrink-0 rounded-full px-3 text-sm font-medium ${!catId ? "bg-admin-800 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
          >
            All
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCatId(c.id)}
              className={`h-8 shrink-0 rounded-full px-3 text-sm font-medium ${catId === c.id ? "bg-admin-800 text-white" : "border border-stone-200 bg-white text-stone-700"}`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* ── Same price for all shown ── */}
      <div className="flex flex-col gap-2 rounded-xl border border-stone-200 bg-white p-3 sm:flex-row sm:items-center">
        <p className="text-sm text-stone-700 sm:flex-1">
          Same new price for all {filtered.length} shown products
        </p>
        <div className="flex gap-2">
          <div className="flex h-10 w-36 items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 focus-within:border-admin-800">
            <span className="text-sm text-stone-400">₹</span>
            <input
              type="text"
              inputMode="decimal"
              value={applyAll}
              onChange={(e) => setApplyAll(cleanPriceInput(e.target.value))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  applyToShown();
                }
              }}
              placeholder="New price"
              aria-label="New price for all shown products"
              className="h-full w-full bg-transparent text-[16px] outline-none sm:text-sm"
            />
          </div>
          <button
            type="button"
            onClick={applyToShown}
            disabled={!applyValid || filtered.length === 0}
            className="rounded-lg bg-admin-800 px-4 text-sm font-semibold text-white hover:bg-admin-700 disabled:opacity-50"
          >
            Apply
          </button>
        </div>
      </div>

      {/* ── Product rows ── */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-200 bg-white px-6 py-12 text-center text-sm text-stone-500">
          No matching products.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-stone-200 bg-white">
          <div className="hidden grid-cols-[1fr_8rem_9rem] gap-3 border-b border-stone-100 bg-stone-50 px-3 py-2 text-xs font-medium text-stone-500 sm:grid">
            <span>Product</span>
            <span className="text-right">Old price</span>
            <span>New price</span>
          </div>
          <ul className="divide-y divide-stone-100">
            {filtered.map((p) => {
              const raw = edits[p.id] ?? "";
              const v = raw.trim();
              const invalid = v !== "" && !isValidPrice(v);
              const changed = v !== "" && !invalid && paise(v) !== paise(p.price);
              const diff = changed ? Number(v) - Number(p.price) : 0;
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 px-3 py-2 sm:grid sm:grid-cols-[1fr_8rem_9rem] ${
                    changed ? "bg-admin-50/60" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                      {p.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cdnImg(p.image, 96)}
                          alt={p.sku}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-stone-300">
                          <Package className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold tracking-wide text-stone-900">
                        {p.sku}
                      </p>
                      <p className="text-xs text-stone-500 sm:hidden">
                        Old: {money(p.price)}
                      </p>
                      {(p.mrp || !p.isActive) && (
                        <p className="text-[11px] text-stone-400">
                          {p.mrp && <>MRP {money(p.mrp)}</>}
                          {p.mrp && !p.isActive && " · "}
                          {!p.isActive && "Inactive"}
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="hidden text-right text-sm font-medium text-stone-700 sm:block">
                    {money(p.price)}
                  </p>

                  <div className="w-32 shrink-0 sm:w-auto">
                    <div
                      className={`flex h-10 items-center gap-1 rounded-lg border bg-white px-2.5 ${
                        invalid
                          ? "border-rose-400"
                          : changed
                            ? "border-admin-800"
                            : "border-stone-200 focus-within:border-admin-800"
                      }`}
                    >
                      <span className="text-sm text-stone-400">₹</span>
                      <input
                        data-price-input
                        type="text"
                        inputMode="decimal"
                        enterKeyHint="next"
                        value={raw}
                        onChange={(e) => setEdit(p.id, cleanPriceInput(e.target.value))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            focusNext(e.currentTarget);
                          }
                        }}
                        placeholder={p.price}
                        aria-label={`New price for ${p.sku}`}
                        className="h-full w-full bg-transparent text-[16px] outline-none placeholder:text-stone-300 sm:text-sm"
                      />
                    </div>
                    {invalid && (
                      <p className="mt-0.5 text-[11px] text-rose-600">Invalid price</p>
                    )}
                    {changed && (
                      <p
                        className={`mt-0.5 text-[11px] font-medium ${diff > 0 ? "text-emerald-700" : "text-rose-600"}`}
                      >
                        {diff > 0 ? "+" : "−"}
                        {money(Math.abs(+diff.toFixed(2)))}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* spacer so the fixed bar never covers the last rows */}
      {(changes.length > 0 || invalidCount > 0) && <div className="h-24" />}

      {/* ── Fixed bottom bar ── */}
      {(changes.length > 0 || invalidCount > 0) && (
        <div
          className="fixed inset-x-0 bottom-16 z-40 md:bottom-0"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto max-w-2xl px-4 pb-3 md:pb-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-admin-800 bg-admin-800 px-4 py-3 shadow-2xl">
              <div className="text-sm text-white">
                <p className="font-semibold">
                  {changes.length} price{changes.length !== 1 ? "s" : ""} changed
                </p>
                {invalidCount > 0 && (
                  <p className="text-xs text-rose-200">
                    Fix {invalidCount} invalid price{invalidCount !== 1 ? "s" : ""} first
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEdits({});
                    setResult(null);
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-admin-200 hover:bg-admin-700"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSaveError(null);
                    setShowReview(true);
                  }}
                  disabled={changes.length === 0 || invalidCount > 0}
                  className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-admin-800 hover:bg-admin-50 disabled:opacity-50"
                >
                  Review &amp; save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Review sheet ── */}
      {showReview && (
        <div
          className="fixed inset-0 z-50 flex items-end"
          onClick={() => !isPending && setShowReview(false)}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative w-full rounded-t-2xl bg-white px-5 pb-8 pt-5 shadow-2xl"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-stone-200" />
            <div className="mb-4">
              <h3 className="text-base font-semibold text-stone-900">
                Update {changes.length} price{changes.length !== 1 ? "s" : ""}?
              </h3>
              <p className="mt-0.5 text-xs text-stone-500">
                Customers will see the new prices right away.
              </p>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-stone-200">
              <ul className="divide-y divide-stone-100">
                {changes.map((c) => (
                  <li key={c.row.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="truncate font-medium tracking-wide text-stone-800">
                      {c.row.sku}
                    </span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-stone-400 line-through">{money(c.row.price)}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-stone-400" />
                      <span className="font-semibold text-admin-800">{money(c.newPrice)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {changes.some((c) => c.row.mrp && paise(c.newPrice) >= paise(c.row.mrp)) && (
              <p className="mt-3 flex items-start gap-1.5 text-xs text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                Where the new price is equal to or above the MRP, the discount will be removed.
              </p>
            )}

            {saveError && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {saveError}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={handleSave}
                disabled={isPending}
                className="flex-1 rounded-xl bg-admin-800 py-3 text-sm font-semibold text-white hover:bg-admin-700 disabled:opacity-50"
              >
                {isPending ? "Saving…" : `Save ${changes.length} price${changes.length !== 1 ? "s" : ""}`}
              </button>
              <button
                type="button"
                onClick={() => setShowReview(false)}
                disabled={isPending}
                className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
