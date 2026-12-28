"use client";

import { Dialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { Boxes, CornerDownLeft, Factory, FlaskConical, LoaderCircle, Search, ShieldCheck, Sparkles, Truck, type LucideIcon } from "lucide-react";
import { useDeferredValue, useEffect, useState } from "react";
import { useGet } from "@/hooks/use-api";
import { NAV_ITEMS } from "@/lib/nav";
import { cn } from "@/lib/utils";
import type { SearchHit } from "@/types";
import { t } from "@/lib/i18n";

const ICONS: Record<string, LucideIcon> = { batch: Factory, material: Boxes, lot: Boxes, product: FlaskConical, supplier: Truck, inspection: ShieldCheck, nc: ShieldCheck };

export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[13px] text-ink-3 shadow-card hover:border-edge sm:w-64">
        <Search className="size-4" />
        <span className="hidden truncate sm:inline">{t("Search records")}</span>
        <kbd className="ml-auto hidden shrink-0 rounded whitespace-nowrap border border-line bg-canvas px-1.5 font-sans text-[11px] sm:inline">{t("Ctrl K")}</kbd>
        <span className="sr-only sm:hidden">{t("Search")}</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/35 backdrop-blur-[2px] animate-in fade-in-0" />
        <Dialog.Content aria-describedby={undefined} className="fixed top-[12vh] left-1/2 z-50 w-[calc(100vw-32px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-2xl bg-surface shadow-pop animate-in fade-in-0">
          <Dialog.Title className="sr-only">{t("Search records")}</Dialog.Title>
          {open && <SearchBody close={() => setOpen(false)} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function SearchBody({ close }: { close: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [index, setIndex] = useState(0);
  const query = useDeferredValue(text.trim());
  const { data, isFetching } = useGet<SearchHit[]>(query.length >= 2 ? "/search" : null, { q: query });
  const lower = text.trim().toLowerCase();
  const pages = NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(lower)).map((n) => ({ key: n.href, title: n.label, subtitle: t("Page"), href: n.href, icon: n.icon }));
  const hits = query.length >= 2 ? (data ?? []).map((h) => ({ key: h.href + h.title, title: h.title, subtitle: h.subtitle, href: h.href, icon: ICONS[h.type] ?? Search })) : [];
  const ask = lower.length > 5 ? [{ key: "ask", title: t("Ask the copilot: “{0}”", text.trim()), subtitle: t("AI Copilot"), href: `/ai-copilot?q=${encodeURIComponent(text.trim())}`, icon: Sparkles }] : [];
  const items = [...hits, ...(lower ? pages.slice(0, 3) : pages), ...ask];
  const go = (href: string) => { close(); router.push(href); };
  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-4">
        {isFetching ? <LoaderCircle className="size-4 animate-spin text-ink-3" /> : <Search className="size-4 text-ink-3" />}
        <input autoFocus aria-label={t("Search records")} value={text} placeholder={t("Batch, lot, material, product, supplier…")} className="h-13 flex-1 bg-transparent text-[15px] outline-none"
          onChange={(e) => { setText(e.target.value); setIndex(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setIndex((i) => Math.min(i + 1, items.length - 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
            if (e.key === "Enter" && items[index]) go(items[index].href);
          }} />
      </div>
      <ul className="thin-scroll max-h-[50vh] overflow-y-auto p-2">
        {items.map((item, i) => (
          <li key={item.key}>
            <button type="button" onClick={() => go(item.href)} onMouseMove={() => setIndex(i)} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left", i === index && "bg-sage-soft")}>
              <item.icon className="size-4 shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              <span className="max-w-[45%] truncate text-[13px] text-ink-3">{item.subtitle}</span>
              {i === index && <CornerDownLeft className="size-3.5 shrink-0 text-ink-3" />}
            </button>
          </li>
        ))}
        {!items.length && <li className="px-3 py-8 text-center text-ink-3">{t("No record matches “")}{text}”.</li>}
      </ul>
    </>
  );
}
