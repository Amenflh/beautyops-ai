"use client";

import { useMotionValueEvent, type MotionValue } from "motion/react";
import { useCallback, useEffect, useRef } from "react";
import { useStill } from "@/hooks/use-api";
import { cn } from "@/lib/utils";

const COLS = 8, ROWS = 5;
const TILES = Array.from({ length: COLS * ROWS }, (_, i) => ({ c: i % COLS, r: Math.floor(i / COLS) }));
const clamp = (v: number) => Math.min(1, Math.max(0, v));

/**
 * A wall of square tiles that shows one photo at a time. `progress` goes from 0 to photos.length - 1:
 * between two photos the tiles turn over one after the other, along the diagonal.
 * The photos are cropped to 8:5, so every tile stays square.
 */
export function TileWall({ photos, progress, className }: { photos: string[]; progress: MotionValue<number>; className?: string }) {
  const wall = useRef<HTMLDivElement>(null);
  const still = useStill();
  const shown = useRef(-1);

  const draw = useCallback((value: number) => {
    const el = wall.current;
    if (!el) return;
    const p = still ? Math.round(value) : value;
    const index = Math.min(Math.floor(p), photos.length - 2);
    if (shown.current !== index) {
      shown.current = index;
      el.style.setProperty("--front", `url(${photos[index]})`);
      el.style.setProperty("--back", `url(${photos[index + 1]})`);
    }
    const turn = clamp((p - index - 0.35) / 0.6); // each photo stays still for a while before turning
    el.querySelectorAll<HTMLElement>("[data-tile]").forEach((tile, i) => {
      const { c, r } = TILES[i];
      const own = clamp((turn - ((c + r) / (COLS + ROWS - 2)) * 0.62) / 0.38);
      tile.style.transform = `rotateY(${own * 180}deg)`;
    });
  }, [photos, still]);

  useEffect(() => draw(progress.get()), [draw, progress]);
  useMotionValueEvent(progress, "change", draw);

  return (
    <div className={cn("overflow-hidden bg-[#0c1220]", className)} aria-hidden>
      <div ref={wall} className="absolute top-1/2 left-1/2 grid h-[max(62.5vw,100vh)] w-[max(100vw,160vh)] -translate-x-1/2 -translate-y-1/2 grid-cols-8 grid-rows-5 gap-[2px]">
        {TILES.map(({ c, r }, i) => {
          const face = "absolute inset-0 bg-cover [backface-visibility:hidden]";
          const crop = { backgroundSize: `${COLS * 100}% ${ROWS * 100}%`, backgroundPosition: `${(c / (COLS - 1)) * 100}% ${(r / (ROWS - 1)) * 100}%` };
          return (
            <div key={i} className="tile-in relative [perspective:900px]" style={{ animationDelay: `${(c + r) * 55}ms` }}>
              <div data-tile className="absolute inset-0 [transform-style:preserve-3d]">
                <div className={face} style={{ ...crop, backgroundImage: "var(--front)" }} />
                <div className={cn(face, "[transform:rotateY(180deg)]")} style={{ ...crop, backgroundImage: "var(--back)" }} />
              </div>
            </div>
          );
        })}
      </div>
      {/* Loads every photo early, so a turning tile is never empty. */}
      <div className="absolute size-px overflow-hidden opacity-0">{photos.map((src) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={src} src={src} alt="" />
      ))}</div>
    </div>
  );
}
