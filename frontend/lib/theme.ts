"use client";

import { useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { THEME_COOKIE, type Theme } from "./theme-cookie";

const listeners = new Set<() => void>();
const read = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export const useTheme = () => useSyncExternalStore((notify) => { listeners.add(notify); return () => listeners.delete(notify); }, read, () => "light" as Theme);

/** The server reads the cookie, so the next page opens in the right theme without a flash. */
export function setTheme(theme: Theme, from?: { x: number; y: number }) {
  const apply = () => {
    document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
    document.documentElement.dataset.theme = theme;
    flushSync(() => listeners.forEach((notify) => notify()));
  };
  if (!from || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
  document.documentElement.style.setProperty("--lamp-x", `${from.x}px`);
  document.documentElement.style.setProperty("--lamp-y", `${from.y}px`);
  document.startViewTransition(apply);
}
