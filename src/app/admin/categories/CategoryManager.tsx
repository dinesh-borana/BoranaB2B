"use client";

import { useEffect, useRef, useState } from "react";
import { GripVertical, ImageIcon, Plus, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Card, CardBody } from "@/components/ui/Card";
import { cdnImg } from "@/lib/cdn";
import {
  createCategory,
  updateCategory,
  deleteCategory,
  reorderCategories,
  type CategoryRow,
} from "./actions";

type Drag = { from: number; to: number; dy: number; shift: number };

const ROW_GAP = 8; // matches gap-2 on the list
const EDGE = 70; // px from the scroll area's edge where auto-scroll starts
const GENERIC_ERROR = "Something went wrong. Please check your connection and try again.";

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

function move<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

function toFormData(name: string, slug: string, imageUrl: string) {
  const fd = new FormData();
  fd.set("name", name);
  fd.set("slug", slug);
  fd.set("imageUrl", imageUrl);
  return fd;
}

export function CategoryManager({ initial }: { initial: CategoryRow[] }) {
  const [categories, setCategories] = useState<CategoryRow[]>(initial);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [newImage, setNewImage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editSlug, setEditSlug] = useState("");
  const [editImage, setEditImage] = useState("");
  const [loading, setLoading] = useState(false);
  const [createError, setCreateError] = useState("");
  const [editError, setEditError] = useState("");
  const [listError, setListError] = useState("");
  const [drag, setDrag] = useState<Drag | null>(null);

  // The page can be refreshed in the background: take over the newer list,
  // unless this screen is in the middle of its own change.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (initial !== seenInitial) {
    setSeenInitial(initial);
    if (!loading && !drag) setCategories(initial);
  }

  const listRef = useRef<HTMLDivElement>(null);
  const stopDragRef = useRef<(() => void) | null>(null);

  useEffect(() => () => stopDragRef.current?.(), []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setCreateError("");
    try {
      const res = await createCategory(toFormData(newName, newSlug, newImage));
      if (res.category) {
        const created = res.category;
        setCategories((prev) => [...prev, created]);
        setNewName("");
        setNewSlug("");
        setNewImage("");
      } else {
        setCreateError(res.error);
      }
    } catch {
      setCreateError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function handleUpdate(e: React.FormEvent, id: string) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setEditError("");
    try {
      const res = await updateCategory(id, toFormData(editName, editSlug, editImage));
      if (res.category) {
        const saved = res.category;
        setCategories((prev) => prev.map((c) => (c.id === id ? saved : c)));
        setEditingId(null);
      } else {
        setEditError(res.error);
      }
    } catch {
      setEditError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this category? Products in this category will lose their category.")) return;
    setLoading(true);
    setListError("");
    try {
      const res = await deleteCategory(id);
      if (res.error) setListError(res.error);
      else setCategories((prev) => prev.filter((c) => c.id !== id));
    } catch {
      setListError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function saveOrder(from: number, to: number) {
    if (from === to) return;
    const previous = categories;
    const next = move(categories, from, to).map((c, i) => ({ ...c, sortOrder: i + 1 }));
    setCategories(next);
    setLoading(true);
    setListError("");
    try {
      const res = await reorderCategories(next.map((c) => c.id));
      if (res.error) {
        setCategories(previous);
        setListError(res.error);
      }
    } catch {
      setCategories(previous);
      setListError(GENERIC_ERROR);
    } finally {
      setLoading(false);
    }
  }

  // Pointer events cover mouse and touch. Rows only move visually (transform)
  // while dragging; the list itself is reordered once, on drop.
  function startDrag(e: React.PointerEvent, from: number) {
    if (loading || stopDragRef.current || e.button !== 0 || !listRef.current) return;
    e.preventDefault();

    const rows = Array.from(listRef.current.children).map((el) => el.getBoundingClientRect());
    const own = rows[from];
    const scroller = listRef.current.closest("main");
    const startScroll = scroller?.scrollTop ?? 0;
    const pointerId = e.pointerId;
    const startY = e.clientY;
    let clientY = startY;
    let to = from;
    let frame = 0;

    const update = () => {
      const scrolled = (scroller?.scrollTop ?? 0) - startScroll;
      const minDy = rows[0].top - own.top;
      const maxDy = rows[rows.length - 1].bottom - own.bottom;
      const dy = Math.min(maxDy, Math.max(minDy, clientY - startY + scrolled));
      to = from;
      rows.forEach((r, i) => {
        const mid = r.top + r.height / 2;
        if (i > from && own.bottom + dy > mid) to = Math.max(to, i);
        if (i < from && own.top + dy < mid) to = Math.min(to, i);
      });
      setDrag({ from, to, dy, shift: own.height + ROW_GAP });
    };

    const autoScroll = () => {
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        const before = scroller.scrollTop;
        if (clientY < box.top + EDGE) scroller.scrollTop -= 8;
        else if (clientY > box.bottom - EDGE) scroller.scrollTop += 8;
        if (scroller.scrollTop !== before) update();
      }
      frame = requestAnimationFrame(autoScroll);
    };

    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      clientY = ev.clientY;
      update();
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      stopDragRef.current = null;
      setDrag(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      stop();
      void saveOrder(from, to);
    };
    const onCancel = (ev: PointerEvent) => {
      if (ev.pointerId === pointerId) stop();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    stopDragRef.current = stop;
    update();
    frame = requestAnimationFrame(autoScroll);
  }

  function handleGripKey(e: React.KeyboardEvent, index: number) {
    const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : null;
    if (to === null) return;
    e.preventDefault();
    if (loading || drag || to < 0 || to >= categories.length) return;
    void saveOrder(index, to);
  }

  function rowStyle(i: number): React.CSSProperties | undefined {
    if (!drag) return undefined;
    if (i === drag.from) {
      return { transform: `translateY(${drag.dy}px)`, position: "relative", zIndex: 10 };
    }
    let y = 0;
    if (i > drag.from && i <= drag.to) y = -drag.shift;
    if (i < drag.from && i >= drag.to) y = drag.shift;
    return { transform: `translateY(${y}px)`, transition: "transform 150ms ease" };
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardBody>
          <form onSubmit={handleCreate} className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                placeholder="Category name"
                aria-label="Category name"
                className="min-w-0"
                value={newName}
                onChange={(e) => {
                  // Keep the slug in step with the name until it is edited by hand.
                  if (newSlug === slugify(newName)) setNewSlug(slugify(e.target.value));
                  setNewName(e.target.value);
                }}
                required
              />
              <Input
                placeholder="slug"
                aria-label="Slug"
                className="min-w-0"
                value={newSlug}
                onChange={(e) => setNewSlug(slugify(e.target.value))}
                required
              />
            </div>
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <Input
                placeholder="Image URL (https://...)"
                aria-label="Image URL"
                className="min-w-0"
                value={newImage}
                onChange={(e) => setNewImage(e.target.value)}
              />
              <Button type="submit" variant="admin" size="md" disabled={loading}>
                <Plus className="h-4 w-4" />
                Add
              </Button>
            </div>
            {createError && <p role="alert" className="text-sm text-rose-600">{createError}</p>}
          </form>
        </CardBody>
      </Card>

      {categories.length > 1 && (
        <p className="text-xs text-stone-500">
          Drag the handle on the left to change the order. Customers see the same order.
        </p>
      )}
      {listError && <p role="alert" className="text-sm text-rose-600">{listError}</p>}

      <div ref={listRef} className="flex flex-col gap-2">
        {categories.map((c, i) => (
          <div key={c.id} style={rowStyle(i)}>
            <Card className={drag?.from === i ? "border-admin-700 shadow-md" : undefined}>
              <CardBody className="flex items-center gap-3">
                {editingId === c.id ? (
                  <form
                    onSubmit={(e) => handleUpdate(e, c.id)}
                    className="flex min-w-0 flex-1 flex-col gap-2"
                  >
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="min-w-0"
                        placeholder="Name"
                        aria-label="Category name"
                        required
                      />
                      <Input
                        value={editSlug}
                        onChange={(e) => setEditSlug(e.target.value)}
                        className="min-w-0"
                        placeholder="Slug"
                        aria-label="Slug"
                        required
                      />
                    </div>
                    <Input
                      value={editImage}
                      onChange={(e) => setEditImage(e.target.value)}
                      className="min-w-0"
                      placeholder="Image URL (https://...)"
                      aria-label="Image URL"
                    />
                    {editError && <p role="alert" className="text-sm text-rose-600">{editError}</p>}
                    <div className="flex gap-2">
                      <Button type="submit" variant="admin" size="sm" disabled={loading}>
                        <Save className="h-4 w-4" /> {loading ? "Saving..." : "Save"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={loading}
                        onClick={() => setEditingId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      onPointerDown={(e) => startDrag(e, i)}
                      onKeyDown={(e) => handleGripKey(e, i)}
                      aria-label={`Move ${c.name}. Drag, or use the up and down arrow keys.`}
                      className="-ml-2 grid h-11 w-9 shrink-0 cursor-grab touch-none select-none place-items-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-700 active:cursor-grabbing"
                    >
                      <GripVertical className="h-5 w-5" />
                    </button>
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-stone-100">
                      {c.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={cdnImg(c.imageUrl, 160)}
                          alt={c.name}
                          draggable={false}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-stone-300">
                          <ImageIcon className="h-5 w-5" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-stone-900">{c.name}</p>
                      <p className="truncate text-xs text-stone-500">
                        /{c.slug}
                        {c.imageUrl && <span className="ml-1 text-green-600">· image set</span>}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={loading}
                      onClick={() => {
                        setEditingId(c.id);
                        setEditName(c.name);
                        setEditSlug(c.slug);
                        setEditImage(c.imageUrl ?? "");
                        setEditError("");
                      }}
                    >
                      Edit
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      disabled={loading}
                      aria-label={`Delete ${c.name}`}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </CardBody>
            </Card>
          </div>
        ))}
        {categories.length === 0 && (
          <p className="text-sm text-stone-500">
            No categories yet. Add one above.
          </p>
        )}
      </div>
    </div>
  );
}
