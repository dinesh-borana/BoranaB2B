"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";

const SECTIONS = [
  "/admin/dashboard",
  "/admin/orders",
  "/admin/products",
  "/admin/parties",
  "/admin/categories",
  "/admin/reports",
  "/admin/settings",
  "/admin/admins",
  "/admin/recycle-bin",
];

const TOP_UP_INTERVAL = 60_000;
const MAX_AGE = 30_000;

/**
 * Keeps every sidebar page fully loaded (data included) in the background, so a
 * click shows it at once instead of a skeleton. When the page shown may be older
 * than MAX_AGE it is also refreshed quietly after the click, so admins never
 * keep looking at old orders.
 */
export function AdminNavPreloader() {
  const router = useRouter();
  const pathname = usePathname();
  const loadedAt = useRef(0);
  const prevPathname = useRef(pathname);

  useEffect(() => {
    let timer: number | undefined;

    // Pages that are still loaded are skipped by Next, so calling this often is cheap
    const preload = () => {
      timer = undefined;
      if (document.visibilityState !== "visible") return;
      for (const href of SECTIONS) {
        router.prefetch(href, { kind: PrefetchKind.FULL, onInvalidate: schedule });
      }
    };
    // Saving something drops the preloaded pages: load them again, once
    const schedule = () => {
      if (timer === undefined) timer = window.setTimeout(preload, 0);
    };

    loadedAt.current = Date.now();
    schedule();
    const interval = window.setInterval(schedule, TOP_UP_INTERVAL);
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [router]);

  useEffect(() => {
    if (prevPathname.current === pathname) return;
    prevPathname.current = pathname;
    if (!SECTIONS.includes(pathname)) return;
    if (Date.now() - loadedAt.current < MAX_AGE) return;
    loadedAt.current = Date.now();
    router.refresh();
  }, [pathname, router]);

  return null;
}
