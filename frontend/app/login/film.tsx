"use client";

import Image from "next/image";
import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { t } from "@/lib/i18n";

/** The making of a batch, in order. `from` and `to` are the camera: each shot moves in its own direction. A negative scale mirrors the photo. */
const SHOTS = [
  { photo: "heating", position: "35% 40%", name: t("Phase heating and mixing"), from: "scale(1.06)", to: "scale(1.26) translate(1.5%, 1%)" },
  { photo: "weighing", position: "60% 50%", name: t("Weighing and dispensing"), from: "scale(-1.28, 1.28) translate(4%, 3%)", to: "scale(-1.12, 1.12) translate(-1%, -1%)" },
  { photo: "wall/emulsion", position: "70% 60%", name: t("Emulsion"), from: "scale(1.28) translate(0, 4%)", to: "scale(1.14) translate(0, -4%)" },
  { photo: "cooling", position: "50% 50%", name: t("Cooling and actives addition"), from: "scale(1.05) rotate(0.01deg)", to: "scale(1.3) rotate(4deg)" },
  { photo: "lab", position: "60% 50%", name: t("Quality check"), from: "scale(1.2) translate(4%, -2%)", to: "scale(1.16) translate(-4%, 2%)" },
  { photo: "filling", position: "40% 50%", name: t("Filling and packaging"), from: "scale(1.28) translate(4%, 0)", to: "scale(1.08) translate(-1%, 0)" },
  { photo: "materials", position: "50% 50%", name: t("Raw materials"), from: "scale(1.08) translate(-2%, 0)", to: "scale(1.24) translate(3%, 1%)" },
];
/** Seconds between two shots, and length of the dissolve. The keyframes `film-*` in globals.css are written for 7 shots of these lengths. */
const SHOT = 5, DISSOLVE = 1.4;

/** Real photos filmed by a moving camera, with dissolves: it plays like a video and weighs 350 KB. CSS only, so it stays smooth while the form is used. */
export function Film({ children }: { children: React.ReactNode }) {
  const [paused, setPaused] = useState(false);
  const timing = (i: number) => ({ "--film-delay": `${i * SHOT - DISSOLVE}s` }) as React.CSSProperties;
  return (
    <div className="film relative isolate min-h-dvh overflow-hidden bg-[#0c1220]" data-paused={paused || undefined}>
      <div aria-hidden className="absolute inset-0 -z-10">
        {SHOTS.map((s, i) => (
          <div key={s.photo} className="film-order absolute inset-0" style={timing(i)}>
            <div className="film-fade absolute inset-0">
              <div className="film-move absolute inset-0" style={{ "--film-from": s.from, "--film-to": s.to } as React.CSSProperties}>
                <Image src={`/photos/${s.photo}.webp`} alt="" fill sizes="100vw" priority={i === 0} loading={i === 0 ? undefined : "eager"} className="object-cover" style={{ objectPosition: s.position }} />
              </div>
            </div>
          </div>
        ))}
        <div className="absolute inset-0 z-10 bg-linear-to-r from-[#0c1220]/75 via-[#0c1220]/35 to-[#0c1220]/10" />
        <div className="absolute inset-0 z-10 bg-linear-to-t from-[#0c1220]/80 via-transparent to-[#0c1220]/35" />
      </div>
      {children}
      <div className="absolute bottom-8 left-10 hidden items-center gap-3 text-sm text-white lg:flex">
        <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? t("Play the background") : t("Pause the background")} className="grid size-9 place-items-center rounded-full bg-white/15 backdrop-blur-sm transition-colors hover:bg-white/30 focus-visible:outline-white">{paused ? <Play className="size-4" /> : <Pause className="size-4" />}</button>
        <span aria-hidden className="relative h-5 w-80">{SHOTS.map((s, i) => <span key={s.photo} className="film-caption absolute inset-0 whitespace-nowrap" style={timing(i)}>{s.name}</span>)}</span>
      </div>
    </div>
  );
}
