"use client";

import { useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { cdnImg, PRODUCT_PHOTO_WIDTH } from "@/lib/cdn";

// Large photos for the product page, fetched in the background two at a time so
// they never compete much with the catalog thumbnails. Holding on to the Image
// objects keeps the photos in memory, ready to paint sharp on the first frame.
const MAX_PARALLEL = 2;
const MAX_KEPT = 60;
const photos = new Map<string, HTMLImageElement>();
const queue: string[] = [];
let active = 0;

function load(src: string, priority: "high" | "low", done?: () => void) {
  const img = new Image();
  img.fetchPriority = priority;
  img.decoding = "async";
  img.onload = () => done?.();
  img.onerror = () => {
    photos.delete(src);
    done?.();
  };
  photos.set(src, img);
  if (photos.size > MAX_KEPT) photos.delete(photos.keys().next().value!);
  img.src = src;
}

function pump() {
  while (active < MAX_PARALLEL && queue.length > 0) {
    const src = queue.shift()!;
    if (photos.has(src)) continue;
    active++;
    load(src, "low", () => {
      active--;
      pump();
    });
  }
}

function dequeue(src: string) {
  const i = queue.indexOf(src);
  if (i !== -1) queue.splice(i, 1);
}

function dataSaverOn() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return c?.saveData === true;
}

/** Link to a product that preloads both its page and its large main photo. */
export function ProductLink({
  id,
  image,
  className,
  children,
}: {
  id: string;
  image: string | null | undefined;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  const src = image ? cdnImg(image, PRODUCT_PHOTO_WIDTH) : "";

  useEffect(() => {
    const el = ref.current;
    if (!el || !src || dataSaverOn()) return;

    let timer: number | undefined;
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer);
      if (entry.isIntersecting) {
        // Short wait: cards that are only scrolled past are not downloaded
        timer = window.setTimeout(() => {
          if (!photos.has(src) && !queue.includes(src)) queue.push(src);
          pump();
        }, 250);
      } else {
        dequeue(src);
      }
    });
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      dequeue(src);
    };
  }, [src]);

  return (
    <Link
      ref={ref}
      href={`/customer/catalog/${id}`}
      prefetch={true}
      // Finger/mouse down comes before the click: skip the queue for this one
      onPointerDown={() => {
        if (src && !photos.has(src)) load(src, "high");
      }}
      className={className}
    >
      {children}
    </Link>
  );
}
