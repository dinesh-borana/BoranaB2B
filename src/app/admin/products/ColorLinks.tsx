"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff, Loader2, Plus, Search, X } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/Card";
import { cdnImg } from "@/lib/cdn";
import { searchProductsForColorLink, type ColorLinkCandidate } from "./actions";

export type LinkedColor = {
  id: string;
  sku: string;
  colorName: string | null;
  image: string | null;
};

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={cdnImg(src, 96)} alt={alt} className="h-10 w-10 shrink-0 rounded-lg object-cover" />
  ) : (
    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-stone-100 text-stone-400">
      <ImageOff className="h-4 w-4" />
    </div>
  );
}

export function ColorLinks({
  productId,
  groupId,
  colorName,
  onColorNameChange,
  linked,
  onLinkedChange,
}: {
  productId?: string;
  groupId?: string | null;
  colorName: string;
  onColorNameChange: (v: string) => void;
  linked: LinkedColor[];
  onLinkedChange: (next: LinkedColor[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ColorLinkCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const reqId = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onQueryChange(value: string) {
    setQuery(value);
    if (timer.current) clearTimeout(timer.current);
    const id = ++reqId.current;
    const term = value.trim();
    if (!term) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      try {
        const rows = await searchProductsForColorLink(term, productId);
        if (id === reqId.current) setResults(rows);
      } catch {
        if (id === reqId.current) setResults([]);
      } finally {
        if (id === reqId.current) setSearching(false);
      }
    }, 300);
  }

  const linkedIds = new Set(linked.map((l) => l.id));
  const visibleResults = results.filter((r) => !linkedIds.has(r.id));

  function add(r: ColorLinkCandidate) {
    onLinkedChange([
      ...linked,
      { id: r.id, sku: r.sku, colorName: r.colorName, image: r.image },
    ]);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Colors</CardTitle></CardHeader>
      <CardBody className="flex flex-col gap-4">
        <Input
          label="Color of this product (optional)"
          value={colorName}
          onChange={(e) => onColorNameChange(e.target.value)}
          placeholder="e.g. Gold, Rose gold, Silver"
          maxLength={50}
          hint="Shown to customers under the color option. If empty, the SKU is shown."
        />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-stone-700">
            Same design in other colors{" "}
            <span className="font-normal text-stone-400">
              (customers see these below the product)
            </span>
          </p>

          {linked.length === 0 ? (
            <p className="rounded-xl border border-dashed border-stone-200 px-3 py-3 text-xs text-stone-500">
              No other colors linked yet. Search by SKU below to add one.
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {linked.map((l) => (
                <li
                  key={l.id}
                  className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-2"
                >
                  <Thumb src={l.image} alt={l.sku} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-stone-900">{l.sku}</p>
                    <p className="truncate text-xs text-stone-500">
                      {l.colorName || "No color name set"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onLinkedChange(linked.filter((x) => x.id !== l.id))}
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Remove this color"
                    aria-label={`Remove ${l.sku}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <Input
            placeholder="Search product by SKU to add…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
            leftAdornment={<Search className="h-4 w-4" />}
            rightAdornment={
              searching ? <Loader2 className="h-4 w-4 animate-spin text-stone-400" /> : null
            }
          />

          {query.trim() && !searching && visibleResults.length === 0 && (
            <p className="px-1 text-xs text-stone-500">No matching products.</p>
          )}

          {visibleResults.length > 0 && (
            <ul className="flex flex-col divide-y divide-stone-100 overflow-hidden rounded-xl border border-stone-200 bg-white">
              {visibleResults.map((r) => {
                const inOtherGroup = !!r.variantGroupId && r.variantGroupId !== groupId;
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => add(r)}
                      className="flex w-full items-center gap-3 p-2 text-left hover:bg-stone-50"
                    >
                      <Thumb src={r.image} alt={r.sku} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-stone-900">{r.sku}</p>
                        <p className="truncate text-xs text-stone-500">
                          {r.colorName || "No color name set"}
                          {inOtherGroup && (
                            <span className="text-amber-700">
                              {" "}· linked to other colors — will move here
                            </span>
                          )}
                        </p>
                      </div>
                      <Plus className="h-4 w-4 shrink-0 text-admin-800" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <p className="text-xs text-stone-500">
            Links work both ways — every product in this list will also show the
            others. Changes are saved when you save this product.
          </p>
        </div>
      </CardBody>
    </Card>
  );
}
