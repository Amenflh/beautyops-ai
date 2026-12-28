"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";

/** Filters live in the URL: they survive a reload, the back button works and a view can be shared. */
export function useUrlState() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>, push = false) => {
      const next = new URLSearchParams(window.location.search);
      for (const [key, value] of Object.entries(patch)) {
        if (value === null || value === undefined || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      const query = next.toString();
      router[push ? "push" : "replace"](query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [router, pathname],
  );
  const get = (key: string) => params.get(key) ?? "";
  return { get, set, page: Math.max(1, Number(params.get("page")) || 1) };
}

/** Search box bound to the URL, written after a short pause. */
export function useSearchBox(url: ReturnType<typeof useUrlState>, key = "q"): [string, (v: string) => void] {
  const [text, setText] = useState(url.get(key));
  const { set } = url;
  const current = url.get(key);
  useEffect(() => {
    if (text === current) return;
    const timer = setTimeout(() => set({ [key]: text, page: null }), 250);
    return () => clearTimeout(timer);
  }, [text, current, key, set]);
  return [text, setText];
}
