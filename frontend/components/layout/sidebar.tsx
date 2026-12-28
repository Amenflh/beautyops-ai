"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PanelLeftClose, PanelLeftOpen, Presentation } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Hint } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { NAV } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { t } from "@/lib/i18n";

/* Heights in rem. They never change when the menu opens or closes, so the selection tile is placed by calculation and always covers its item. */
const ITEM = 2.25, GAP = 0.25, TITLE = 1.5, GROUP = 0.75;
const TOP = new Map<string, number>();
let y = 0;
for (const { items } of NAV) {
  y += TITLE;
  for (const { href } of items) { TOP.set(href, y); y += ITEM + GAP; }
  y += GROUP - GAP;
}

const ROW = "flex h-9 items-center gap-3 overflow-hidden rounded-lg px-[9px] whitespace-nowrap";

export function Sidebar({ collapsed, onToggle, drawer, onNavigate }: { collapsed: boolean; onToggle?: () => void; drawer?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const nav = useRef<HTMLElement>(null);
  // The tile leaves at the click, without waiting for the next page.
  const [going, setGoing] = useState<{ from: string; to: string } | null>(null);
  if (going && going.from !== pathname) setGoing(null);
  const here = going?.to ?? pathname;
  const current = [...TOP.keys()].find((href) => here === href || here.startsWith(`${href}/`));
  const { data: automation } = useGet<{ pending: number }>("/automation/pending", undefined, { live: 30_000 });
  useEffect(() => { void nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" }); }, [pathname]);
  // Tablet shows icons only; from 1024 px the full labels unless collapsed.
  const text = cn("transition-opacity duration-200", drawer ? "" : collapsed ? "opacity-0" : "opacity-0 lg:opacity-100");
  return (
    <div className="side flex h-full flex-col overflow-hidden text-ink-2 shadow-[inset_-1px_0_0_var(--color-line)]">
      <Link href="/dashboard" onClick={onNavigate} className="flex h-16 shrink-0 items-center gap-3 overflow-hidden px-4 whitespace-nowrap text-ink">
        <Logo className="size-8 shrink-0" />
        <span className={cn("text-[16px] font-semibold tracking-tight", text)}>{t("BeautyOps AI")}</span>
      </Link>
      <nav ref={nav} aria-label={t("Main")} className="side-scroll flex-1 overflow-x-hidden overflow-y-auto px-3.5 py-3">
        <div className="relative">
          {current && <span aria-hidden className="absolute inset-x-0 top-0 h-9 rounded-lg bg-emerald transition-transform duration-300 ease-slide motion-reduce:transition-none" style={{ transform: `translateY(${TOP.get(current)}rem)` }} />}
          {NAV.map(({ group, items }) => (
            <div key={group} className="mb-3 last:mb-0">
              <p className="relative flex h-6 items-start text-xs whitespace-nowrap text-ink-3">
                <span className={cn("px-[9px]", text)}>{group}</span>
                <span aria-hidden className={cn("absolute top-2 left-[9px] h-px w-[18px] bg-edge transition-opacity duration-200", drawer ? "opacity-0" : !collapsed && "lg:opacity-0")} />
              </p>
              <ul className="space-y-1">
                {items.map(({ href, label, icon: Icon }) => {
                  const active = href === current;
                  return (
                    <li key={href}>
                      <Hint side="right" text={collapsed && !drawer ? label : null}>
                        <Link href={href} onClick={onNavigate} onNavigate={() => setGoing({ from: pathname, to: href })} aria-current={active ? "page" : undefined}
                          className={cn("relative transition-colors duration-200", ROW, active ? "font-medium text-white" : "hover:bg-sage-soft hover:text-ink")}>
                          <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
                          <span className={text}>{label}</span>
                          {href === "/automation" && !!automation?.pending && <span className={cn("ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums", active ? "bg-white/20 text-white" : "bg-sage text-emerald-deep", text)}><span className="sr-only">{t("proposals to decide:")}</span>{automation.pending}</span>}
                        </Link>
                      </Hint>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
      <div className="shrink-0 space-y-1 px-3.5 pt-2 pb-3">
        <Hint side="right" text={collapsed && !drawer ? t("Project tour") : null}>
          <Link href="/presentation" className={cn(ROW, "transition-colors hover:bg-sage-soft hover:text-ink")}><Presentation className="size-[18px] shrink-0" strokeWidth={1.8} /><span className={text}>{t("Project tour")}</span></Link>
        </Hint>
        {onToggle && (
          <Hint side="right" text={collapsed ? t("Expand the menu") : null}>
            <button type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={collapsed ? t("Expand the menu") : t("Collapse")} className={cn(ROW, "hidden w-full text-ink-3 transition-colors hover:bg-sage-soft hover:text-ink lg:flex")}>
              {collapsed ? <PanelLeftOpen className="size-[18px] shrink-0" strokeWidth={1.8} /> : <PanelLeftClose className="size-[18px] shrink-0" strokeWidth={1.8} />}
              <span className={text}>{t("Collapse")}</span>
            </button>
          </Hint>
        )}
      </div>
    </div>
  );
}
