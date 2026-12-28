"use client";

import { motion } from "motion/react";
import { GripVertical, Maximize2, Minimize2 } from "lucide-react";
import { useRef, useState } from "react";
import { Hint } from "@/components/ui/primitives";
import { useStored } from "@/hooks/use-stored";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface Panel { key: string; title: string; span: 4 | 5 | 6 | 7 | 8; node: React.ReactNode }
/** Twelve columns, but a row left short by a move grows to the full width: no holes. */
const SPAN = {
  4: "xl:basis-[calc((100%-13.75rem)/12*4+3.75rem-1px)]",
  5: "xl:basis-[calc((100%-13.75rem)/12*5+5.0rem-1px)]",
  6: "xl:basis-[calc((100%-13.75rem)/12*6+6.25rem-1px)]",
  7: "xl:basis-[calc((100%-13.75rem)/12*7+7.5rem-1px)]",
  8: "xl:basis-[calc((100%-13.75rem)/12*8+8.75rem-1px)]",
  12: "xl:basis-full",
};
const KEY = "beautyops-board";

/** The layout a person chose, kept in the browser: "volume,stock*,status". A star means full width. */
export function useBoard(keys: string[]) {
  const [stored, save] = useStored(KEY, "");
  const saved = stored.split(",").filter(Boolean).map((s) => ({ key: s.replace("*", ""), wide: s.endsWith("*") })).filter((s) => keys.includes(s.key));
  const order = [...saved, ...keys.filter((k) => !saved.some((s) => s.key === k)).map((key) => ({ key, wide: false }))];
  const write = (next: typeof order) => save(next.map((s) => s.key + (s.wide ? "*" : "")).join(","));
  return {
    order, changed: stored !== "", reset: () => save(""),
    move: (key: string, to: number) => { const next = order.filter((s) => s.key !== key); next.splice(Math.max(0, Math.min(to, next.length)), 0, order.find((s) => s.key === key)!); write(next); },
    widen: (key: string) => write(order.map((s) => (s.key === key ? { ...s, wide: !s.wide } : s))),
  };
}

/** Panels that can be dragged by their handle, moved with the arrow keys and widened. */
export function Board({ panels, board, className }: { panels: Panel[]; board: ReturnType<typeof useBoard>; className?: string }) {
  const [held, setHeld] = useState<string | null>(null);
  const last = useRef<{ over?: string; at: number }>({ at: 0 });
  const drag = (key: string, e: React.PointerEvent) => {
    const target = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-panel]"), over = target?.dataset.panel;
    if (!target || !over || over === key) { last.current.over = undefined; return; }
    // The pause lets the panels finish sliding; the one that just gave its place must not take it back.
    if (over === last.current.over || e.timeStamp - last.current.at < 400) return;
    const own = e.currentTarget.closest("[data-panel]")!.getBoundingClientRect(), box = target.getBoundingClientRect(), middle = box.x + box.width / 2;
    // In the same row, a panel gives its place once the pointer has passed its middle.
    if (Math.abs(own.y - box.y) < 40 && (own.x < box.x ? e.clientX < middle : e.clientX > middle)) return;
    last.current = { over, at: e.timeStamp };
    board.move(key, board.order.findIndex((s) => s.key === over));
  };
  return (
    <div className={cn("flex flex-wrap gap-5", className)}>
      {board.order.map(({ key, wide }, index) => {
        const panel = panels.find((p) => p.key === key)!;
        const tool = "grid h-6 w-8 place-items-center rounded-md text-ink-3 hover:bg-track hover:text-ink";
        return (
          <motion.div key={key} layout="position" data-panel={key} transition={{ duration: 0.35, ease: [0.3, 0.8, 0.2, 1] }}
            className={cn("group/panel relative min-w-0 grow basis-full", SPAN[wide ? 12 : panel.span], held === key && "z-10 rounded-xl shadow-pop ring-2 ring-emerald")}>
            {panel.node}
            <div className="no-print absolute -top-3 left-1/2 z-10 hidden -translate-x-1/2 gap-0.5 rounded-lg border border-line bg-surface p-0.5 opacity-0 shadow-card transition-opacity group-focus-within/panel:opacity-100 group-hover/panel:opacity-100 xl:flex">
              <Hint text={t("Drag to move, or use the arrow keys")}>
                <button type="button" aria-label={t("Move {0}", panel.title)} className={cn(tool, "touch-none cursor-grab active:cursor-grabbing")}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(key); }} onPointerMove={(e) => held === key && drag(key, e)} onPointerUp={() => setHeld(null)} onPointerCancel={() => setHeld(null)}
                  onKeyDown={(e) => { const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : 0; if (step) { e.preventDefault(); board.move(key, index + step); } }}><GripVertical className="size-4 rotate-90" /></button>
              </Hint>
              <Hint text={wide ? t("Back to its size") : t("Full width")}><button type="button" aria-pressed={wide} aria-label={wide ? t("Reduce {0}", panel.title) : t("Widen {0}", panel.title)} onClick={() => board.widen(key)} className={tool}>{wide ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}</button></Hint>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
