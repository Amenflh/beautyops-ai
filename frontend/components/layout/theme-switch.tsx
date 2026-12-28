"use client";

import { Moon, Sun } from "lucide-react";
import { setTheme, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

/** `onDark`: placed on a panel that is dark in both themes. */
export function ThemeSwitch({ onDark, className }: { onDark?: boolean; className?: string }) {
  const dark = useTheme() === "dark";
  const text = dark ? t("Switch to the light theme") : t("Switch to the dark theme");
  return (
    <button type="button" aria-label={text} title={text} className={cn("grid size-9 place-items-center rounded-lg", onDark ? "text-white hover:bg-white/10 focus-visible:outline-white" : "text-ink-2 hover:bg-track", className)}
      onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setTheme(dark ? "light" : "dark", { x: box.x + box.width / 2, y: box.y + box.height / 2 }); }}>
      <Moon className="size-[18px] dark:hidden" /><Sun className="hidden size-[18px] dark:block" />
    </button>
  );
}
