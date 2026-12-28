"use client";

import { lang, switchLang, t, type Lang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LangSwitch({ dark }: { dark?: boolean }) {
  return (
    <div role="group" aria-label={t("Language")} className={cn("inline-flex rounded-lg p-0.5 text-[13px] font-medium", dark ? "bg-white/10" : "border border-line bg-surface")}>
      {(["fr", "en"] as Lang[]).map((l) => (
        <button key={l} type="button" lang={l} aria-pressed={lang === l} aria-label={l === "fr" ? "Français" : "English"} onClick={() => l !== lang && switchLang(l)}
          className={cn("h-7.5 rounded-md px-2.5 uppercase", lang === l ? (dark ? "bg-white text-navy" : "bg-sage text-emerald-deep") : dark ? "text-white hover:bg-white/10" : "text-ink-2 hover:text-ink")}>{l}</button>
      ))}
    </div>
  );
}
