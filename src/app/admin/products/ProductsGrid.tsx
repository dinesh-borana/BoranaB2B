"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Package, Check, Tag, X, CheckSquare, Square, Trash2, AlertTriangle, Layers, IndianRupee } from "lucide-react";
import { formatINR } from "@/lib/format";
import { cdnImg } from "@/lib/cdn";
import { Card, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { bulkAssignCategories, bulkDeleteProducts, bulkLinkColors } from "./actions";
import { saveBulkPriceSelection } from "./bulk-price/selection";

export type GridProduct = {
  id: string;
  sku: string;
  name: string;
  price: string;
  isActive: boolean;
  variantGroupId: string | null;
  categories: { id: string; name: string }[];
  images: { url: string }[];
  _count: { sizes: number };
};

type Category = { id: string; name: string; slug: string };

export function ProductsGrid({
  products,
  categories,
}: {
  products: GridProduct[];
  categories: Category[];
}) {
  const router = useRouter();
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  // Only products currently shown count as selected — a search that hides a
  // selected product must never let a bulk action touch it.
  const selected = useMemo(() => {
    const visible = new Set(products.map((p) => p.id));
    return new Set([...rawSelected].filter((id) => visible.has(id)));
  }, [rawSelected, products]);
  const [showPicker, setShowPicker] = useState(false);
  const [pickedCatIds, setPickedCatIds] = useState<Set<string>>(new Set());
  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<{ kind: "assign" | "delete" | "variant"; count: number } | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showVariantConfirm, setShowVariantConfirm] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);

  function toggleSelect(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll() {
    setSelected(new Set(products.map((p) => p.id)));
  }

  function clearAll() {
    setSelected(new Set());
    setToast(null);
  }

  function toggleCat(id: string) {
    setPickedCatIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleAssign() {
    setAssignError(null);
    startTransition(async () => {
      const res = await bulkAssignCategories(
        Array.from(selected),
        Array.from(pickedCatIds),
      );
      if (res.error) {
        setAssignError(res.error);
      } else {
        setToast({ kind: "assign", count: selected.size });
        setSelected(new Set());
        setPickedCatIds(new Set());
        setShowPicker(false);
      }
    });
  }

  function handleDelete() {
    setDeleteError(null);
    startTransition(async () => {
      const res = await bulkDeleteProducts(Array.from(selected));
      if (res.error) {
        setDeleteError(res.error);
      } else {
        setToast({ kind: "delete", count: selected.size });
        setSelected(new Set());
        setShowDeleteConfirm(false);
      }
    });
  }

  function openBulkPrice() {
    saveBulkPriceSelection(Array.from(selected));
    router.push("/admin/products/bulk-price");
  }

  function openVariantConfirm() {
    setVariantError(null);
    setShowVariantConfirm(true);
  }

  function handleLinkColors() {
    setVariantError(null);
    startTransition(async () => {
      const res = await bulkLinkColors(Array.from(selected));
      if (res.error) {
        setVariantError(res.error);
      } else {
        setToast({ kind: "variant", count: res.count ?? selected.size });
        setSelected(new Set());
        setShowVariantConfirm(false);
      }
    });
  }

  const selectedAlreadyLinked = products.some(
    (p) => selected.has(p.id) && p.variantGroupId,
  );

  const allSelected = products.length > 0 && selected.size === products.length;

  return (
    <>
      {/* ── Selection info bar ── */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-admin-200 bg-admin-50 px-4 py-2.5">
          <span className="text-sm font-semibold text-admin-800">
            {selected.size} of {products.length} selected
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={openBulkPrice}
              className="flex items-center gap-1.5 rounded-lg border border-admin-800 bg-white px-3 py-1.5 text-xs font-semibold text-admin-800 hover:bg-admin-50"
            >
              <IndianRupee className="h-3.5 w-3.5" />
              Change price
            </button>
            <button
              type="button"
              onClick={openVariantConfirm}
              className="flex items-center gap-1.5 rounded-lg bg-admin-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-admin-700"
            >
              <Layers className="h-3.5 w-3.5" />
              Add variant
            </button>
            <button
              type="button"
              onClick={allSelected ? clearAll : selectAll}
              className="flex items-center gap-1.5 text-xs font-medium text-admin-700 hover:text-admin-900"
            >
              {allSelected ? (
                <><CheckSquare className="h-3.5 w-3.5" /> Deselect all</>
              ) : (
                <><Square className="h-3.5 w-3.5" /> Select all {products.length}</>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ── Success toast ── */}
      {toast && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
          <span className="text-sm font-medium text-emerald-800">
            <Check className="inline h-3.5 w-3.5 mr-1" />
            {toast.kind === "assign" ? (
              <>Categories assigned to {toast.count} product{toast.count !== 1 ? "s" : ""}</>
            ) : toast.kind === "variant" ? (
              <>{toast.count} products are now color variants of each other</>
            ) : (
              <>
                {toast.count} product{toast.count !== 1 ? "s" : ""} moved to{" "}
                <Link href="/admin/recycle-bin" className="underline underline-offset-2">
                  Recycle bin
                </Link>
              </>
            )}
          </span>
          <button type="button" onClick={() => setToast(null)} className="text-emerald-600 hover:text-emerald-800">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* ── Product grid ── */}
      <div className="grid gap-3 sm:grid-cols-2">
        {products.map((p) => {
          const img = p.images[0]?.url;
          const isSelected = selected.has(p.id);
          return (
            <div key={p.id} className="relative">
              {/* Checkbox — positioned over the card, stops link navigation */}
              <button
                type="button"
                aria-label={isSelected ? "Deselect" : "Select"}
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleSelect(p.id); }}
                className={`absolute left-2 top-2 z-10 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 shadow-sm transition-colors
                  ${isSelected
                    ? "border-admin-800 bg-admin-800"
                    : "border-stone-300 bg-white/90 hover:border-admin-600"
                  }`}
              >
                {isSelected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
              </button>

              <Link href={`/admin/products/${p.id}`} tabIndex={isSelected ? -1 : undefined}>
                <Card
                  className={`flex h-full flex-row overflow-hidden transition-all duration-200
                    ${isSelected
                      ? "border-admin-800 ring-1 ring-admin-800/30 bg-admin-50/40"
                      : "hover:border-brand-200 hover:shadow-sm"
                    }`}
                >
                  <div className="h-24 w-24 shrink-0 bg-stone-100">
                    {img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={cdnImg(img, 192)}
                        alt={p.sku}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-stone-300">
                        <Package className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <CardBody className="flex flex-col justify-center gap-1 !py-2 pl-6">
                    <p className="text-[10px] uppercase tracking-wider text-stone-400">
                      {p.categories.map((c) => c.name).join(", ") || "—"}
                    </p>
                    <p className="font-semibold leading-tight tracking-wide text-stone-900">
                      {p.sku}
                    </p>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-brand-700">
                        {formatINR(p.price)}
                      </span>
                      <Badge tone="neutral">
                        {p._count.sizes} size{p._count.sizes !== 1 ? "s" : ""}
                      </Badge>
                      {!p.isActive && <Badge tone="danger">Inactive</Badge>}
                    </div>
                  </CardBody>
                </Card>
              </Link>
            </div>
          );
        })}
      </div>

      {/* ── Fixed bottom action bar ── */}
      {selected.size > 0 && (
        <div
          className="fixed inset-x-0 bottom-16 z-40 md:bottom-0"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <div className="mx-auto max-w-2xl px-4 pb-3 md:pb-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-admin-800 bg-admin-800 px-4 py-3 shadow-2xl">
              <span className="shrink-0 text-sm font-semibold text-white">
                {selected.size} product{selected.size !== 1 ? "s" : ""} selected
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={clearAll}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-admin-200 hover:bg-admin-700"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={openBulkPrice}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-admin-800 hover:bg-admin-50"
                >
                  <IndianRupee className="h-3.5 w-3.5" />
                  Change price
                </button>
                <button
                  type="button"
                  onClick={openVariantConfirm}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-admin-800 hover:bg-admin-50"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Add variant
                </button>
                <button
                  type="button"
                  onClick={() => { setDeleteError(null); setShowDeleteConfirm(true); }}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => { setPickedCatIds(new Set()); setShowPicker(true); }}
                  className="flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-admin-800 hover:bg-admin-50"
                >
                  <Tag className="h-3.5 w-3.5" />
                  Assign category
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Category picker bottom sheet ── */}
      {showPicker && (
        <div
          className="fixed inset-0 z-50 flex items-end"
          onClick={() => setShowPicker(false)}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative w-full rounded-t-2xl bg-white px-5 pb-8 pt-5 shadow-2xl"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-stone-200" />
            <div className="mb-4 flex items-start justify-between">
              <div>
                <h3 className="text-base font-semibold text-stone-900">
                  Assign to category
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  Adds {selected.size} selected product{selected.size !== 1 ? "s" : ""} to the chosen categories
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="grid h-8 w-8 place-items-center rounded-lg text-stone-400 hover:bg-stone-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {categories.length === 0 ? (
              <p className="py-4 text-center text-sm text-stone-400">
                No categories yet — add them in Settings.
              </p>
            ) : (
              <div className="flex flex-col gap-2 max-h-64 overflow-y-auto">
                {categories.map((c) => {
                  const checked = pickedCatIds.has(c.id);
                  return (
                    <label
                      key={c.id}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 transition-colors
                        ${checked
                          ? "border-admin-800 bg-admin-50"
                          : "border-stone-200 bg-white hover:border-stone-300"
                        }`}
                    >
                      <div
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors
                          ${checked ? "border-admin-800 bg-admin-800" : "border-stone-300"}`}
                      >
                        {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                      </div>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => toggleCat(c.id)}
                      />
                      <span className="text-sm font-medium text-stone-800">{c.name}</span>
                    </label>
                  );
                })}
              </div>
            )}

            {assignError && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {assignError}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={handleAssign}
                disabled={pickedCatIds.size === 0 || isPending}
                className="flex-1 rounded-xl bg-admin-800 py-3 text-sm font-semibold text-white hover:bg-admin-700 disabled:opacity-50"
              >
                {isPending
                  ? "Assigning…"
                  : `Assign to ${pickedCatIds.size} categor${pickedCatIds.size === 1 ? "y" : "ies"}`}
              </button>
              <button
                type="button"
                onClick={() => setShowPicker(false)}
                className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirmation bottom sheet ── */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-end"
          onClick={() => !isPending && setShowDeleteConfirm(false)}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative w-full rounded-t-2xl bg-white px-5 pb-8 pt-5 shadow-2xl"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-stone-200" />
            <div className="mb-4 flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-stone-900">
                  Delete {selected.size} product{selected.size !== 1 ? "s" : ""}?
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  They move to the Recycle bin and are hidden from customers. You can restore them later.
                </p>
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
              <ul className="flex flex-col gap-1.5">
                {products
                  .filter((p) => selected.has(p.id))
                  .map((p) => (
                    <li key={p.id} className="text-sm tracking-wide text-stone-700">
                      {p.sku}
                    </li>
                  ))}
              </ul>
            </div>

            {deleteError && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={handleDelete}
                disabled={isPending}
                className="flex-1 rounded-xl bg-rose-600 py-3 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
              >
                {isPending
                  ? "Deleting…"
                  : `Delete ${selected.size} product${selected.size !== 1 ? "s" : ""}`}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isPending}
                className="rounded-xl border border-stone-200 px-5 py-3 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add variant confirmation bottom sheet ── */}
      {showVariantConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-end"
          onClick={() => !isPending && setShowVariantConfirm(false)}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative w-full rounded-t-2xl bg-white px-5 pb-8 pt-5 shadow-2xl"
            style={{ paddingBottom: "calc(2rem + env(safe-area-inset-bottom))" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-stone-200" />
            <div className="mb-4 flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-admin-50 text-admin-800">
                <Layers className="h-4 w-4" />
              </span>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-stone-900">
                  {selected.size < 2
                    ? "Select at least 2 products"
                    : `Add ${selected.size} products as variants?`}
                </h3>
                <p className="mt-0.5 text-xs text-stone-500">
                  {selected.size < 2
                    ? "Pick 2 or more products of the same design to link them as color variants."
                    : "Customers will see these products as color options of each other."}
                  {selected.size >= 2 && selectedAlreadyLinked &&
                    " Colors already linked to any of these will be included too."}
                </p>
              </div>
            </div>

            {selected.size > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
                <ul className="flex flex-col gap-1.5">
                  {products
                    .filter((p) => selected.has(p.id))
                    .map((p) => (
                      <li key={p.id} className="text-sm tracking-wide text-stone-700">
                        {p.sku}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {variantError && (
              <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {variantError}
              </div>
            )}

            <div className="mt-5 flex gap-3">
              <button
                type="button"
                onClick={handleLinkColors}
                disabled={isPending || selected.size < 2}
                className="flex-1 rounded-xl bg-admin-800 py-3 text-sm font-semibold text-white hover:bg-admin-700 disabled:opacity-50"
              >
                {isPending ? "Adding…" : "Add variant"}
              </button>
              <button
                type="button"
                onClick={() => setShowVariantConfirm(false)}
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
