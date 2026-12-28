"use client";

import { ArrowDown, ArrowLeft, ArrowRight } from "lucide-react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { LangSwitch } from "@/components/layout/lang-switch";
import { ThemeSwitch } from "@/components/layout/theme-switch";
import { Logo } from "@/components/layout/logo";
import { PhotoBand } from "@/components/photos/product-photo";
import { TileWall } from "@/components/photos/tile-wall";
import { Button } from "@/components/ui/button";
import { CATALOGUE, PHOTO_CREDITS } from "@/lib/photos";
import { useStill } from "@/hooks/use-api";
import { cn } from "@/lib/utils";
import { AGENTS, ARCHITECTURE, COPILOT, HERO, NEXT, PRODUCTS, SCENES, UI } from "./content";

const WALL = ["hero", ...SCENES.map((s) => s.photo)].map((p) => `/photos/wall/${p}.webp`);
const LAST = WALL.length - 1;
const LINK = "inline-flex h-11 items-center gap-2 rounded-lg px-5 text-[15px] font-medium focus-visible:outline-white";

/** Scroll positions the arrow keys and the buttons jump to: every photo of the wall, then every section. */
function stopsOf(story: HTMLElement | null) {
  if (!story) return [0];
  const step = (story.offsetHeight - innerHeight) / LAST;
  return [...WALL.map((_, i) => story.offsetTop + i * step), ...Array.from(document.querySelectorAll<HTMLElement>("[data-stop]"), (s) => s.offsetTop)];
}

function useStops(story: React.RefObject<HTMLElement | null>) {
  const still = useStill();
  const [current, setCurrent] = useState(0);
  const go = (index: number) => {
    const all = stopsOf(story.current);
    scrollTo({ top: all[Math.min(all.length - 1, Math.max(0, index))] + 1, behavior: still ? "instant" : "smooth" });
  };
  useEffect(() => {
    const read = () => { const middle = scrollY + innerHeight * 0.35; setCurrent(Math.max(0, stopsOf(story.current).findLastIndex((s) => s <= middle))); };
    read();
    addEventListener("scroll", read, { passive: true });
    return () => removeEventListener("scroll", read);
  }, [story]);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const move = ["ArrowRight", "PageDown"].includes(e.key) ? 1 : ["ArrowLeft", "PageUp"].includes(e.key) ? -1 : 0;
    if (move) { e.preventDefault(); go(current + move); }
  });
  useEffect(() => {
    const keys = (e: KeyboardEvent) => onKey(e);
    addEventListener("keydown", keys);
    return () => removeEventListener("keydown", keys);
  }, []);
  return { current, go };
}

function Story({ storyRef, go }: { storyRef: React.RefObject<HTMLElement | null>; go: (i: number) => void }) {
  const { scrollYProgress } = useScroll({ target: storyRef, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 160, damping: 32, mass: 0.35 });
  const progress = useTransform(smooth, (v) => Math.min(LAST, Math.max(0, v * LAST)));
  const [scene, setScene] = useState(0);
  useMotionValueEvent(progress, "change", (v) => setScene(Math.min(LAST, Math.floor(v + 0.4))));
  const s = scene ? SCENES[scene - 1] : null;
  return (
    <section ref={storyRef} className="relative" style={{ height: `${WALL.length * 95}vh` }}>
      <div className="sticky top-0 h-dvh overflow-hidden">
        <TileWall photos={WALL} progress={progress} className="absolute inset-0" />
        <div className="absolute inset-x-0 bottom-0 p-4 pb-20 md:p-10 lg:p-14">
          <AnimatePresence mode="wait">
            <motion.div key={scene} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25 }}
              className={cn("rounded-2xl bg-navy/92 p-6 text-white md:p-9", s ? "max-w-lg" : "max-w-3xl")}>
              {s ? (
                <><h2 className="text-[34px] leading-[1.08] font-semibold tracking-tight md:text-[42px]">{s.name}</h2><p className="mt-3 text-[17px] leading-relaxed text-[#d5dbe4]">{s.text}</p></>
              ) : (
                <>
                  <h1 className="text-[clamp(34px,5vw,62px)] leading-[1.02] font-semibold tracking-[-0.03em]">{HERO.title}</h1>
                  <p className="mt-5 max-w-[60ch] text-[17px] leading-relaxed text-[#d5dbe4]">{HERO.text}</p>
                  <div className="mt-7 flex flex-wrap gap-3"><button type="button" onClick={() => go(1)} className={cn(LINK, "bg-emerald hover:bg-[#128277]")}>{HERO.start}<ArrowDown className="size-4" /></button><a href="/dashboard" className={cn(LINK, "bg-white/12 hover:bg-white/20")}>{HERO.open}</a></div>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        {scene > 0 && (
          <nav aria-label={UI.stages} className="absolute top-24 right-4 hidden md:right-10 md:block lg:right-14">
            <ol className="space-y-0.5 rounded-xl bg-navy/92 p-1.5">{SCENES.map((x, i) => (
              <li key={x.photo}><button type="button" onClick={() => go(i + 1)} aria-current={scene === i + 1 ? "step" : undefined}
                className={cn("w-full rounded-lg px-3.5 py-2 text-left text-[14px] font-medium transition-colors focus-visible:outline-white", scene === i + 1 ? "bg-emerald text-white" : i + 1 < scene ? "text-[#7fcabf] hover:bg-white/10" : "text-white hover:bg-white/10")}>{x.name}</button></li>
            ))}</ol>
          </nav>
        )}
      </div>
    </section>
  );
}

const Heading = ({ title, text, dark }: { title: string; text?: string; dark?: boolean }) => (
  <div className="max-w-3xl"><h2 className="text-[clamp(30px,4vw,48px)] leading-[1.06] font-semibold tracking-[-0.025em]">{title}</h2>{text && <p className={cn("mt-4 max-w-[62ch] text-[17px] leading-relaxed", dark ? "text-[#c3cad5]" : "text-ink-2")}>{text}</p>}</div>
);

function Products() {
  const ref = useRef<HTMLElement>(null);
  return (
    <section ref={ref} data-stop className="tiles flex min-h-dvh flex-col justify-center gap-10 overflow-hidden py-24">
      <div className="px-6 lg:px-14"><Heading {...PRODUCTS} /></div>
      <div className="space-y-1.5"><PhotoBand photos={CATALOGUE.slice(0, 5)} height="h-[24vh]" target={ref} /><PhotoBand photos={CATALOGUE.slice(5)} height="h-[24vh]" target={ref} reverse /></div>
    </section>
  );
}

function Step({ step, index, code, light }: { step: (typeof COPILOT.steps)[number]; index: number; code?: boolean; light?: boolean }) {
  const still = useStill();
  return (
    <motion.li variants={still ? undefined : { folded: { opacity: 0, rotateX: -55 }, open: { opacity: 1, rotateX: 0 } }} transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }} style={{ transformPerspective: 900, transformOrigin: "top" }} className={cn("rounded-xl p-5", index === 3 ? "bg-emerald text-white" : "bg-surface text-ink", light && index !== 3 && "border border-line")}>
      <p className={cn("text-[14px]", index === 3 ? "text-[#d3ece7]" : "text-ink-3")}>{step.name}</p>
      {step.body && <p className={cn("mt-1 text-[18px] leading-snug font-medium", code && index === 1 && "font-mono text-[16px]")}>{step.body}</p>}
      {step.rows && <table className="mt-2 w-full text-[15px]"><tbody>{step.rows.map(([a, b]) => <tr key={a} className="border-t border-line"><th scope="row" className="py-1.5 pr-4 text-left font-medium tabular-nums">{a}</th><td className="py-1.5 text-ink-2">{b}</td></tr>)}</tbody></table>}
    </motion.li>
  );
}

/** Four steps that unfold one after the other once the section is on screen, so a slide is complete without scrolling further. */
function Steps({ content, light }: { content: { title: string; text?: string; example: string; steps: typeof COPILOT.steps }; light?: boolean }) {
  return (
    <section data-stop className={cn("grid min-h-dvh items-center gap-12 px-6 py-24 lg:grid-cols-2 lg:px-14 lg:py-20", light ? "tiles" : "tiles-dark text-white")}>
      <Heading title={content.title} text={content.text} dark={!light} />
      <div>
        <motion.ol className="space-y-2.5" initial="folded" whileInView="open" viewport={{ once: true, amount: 0.35 }} transition={{ staggerChildren: 0.35, delayChildren: 0.2 }}>{content.steps.map((s, i) => <Step key={s.name} step={s} index={i} code={!light} light={light} />)}</motion.ol>
        <p className={cn("mt-3 text-[14px]", light ? "text-ink-3" : "text-[#a9b4c3]")}>{content.example}</p>
      </div>
    </section>
  );
}

function Architecture() {
  const { front, api, back } = ARCHITECTURE;
  const box = "relative rounded-xl border border-line bg-surface p-6";
  const name = "text-[21px] font-semibold", text = "mt-1.5 text-[15px] text-ink-2";
  const wire = { initial: { scaleX: 0 }, whileInView: { scaleX: 1 }, viewport: { once: true, amount: 0.6 }, transition: { duration: 0.6, ease: "easeOut" as const } };
  return (
    <section data-stop className="tiles flex min-h-dvh flex-col justify-center gap-12 px-6 py-24 lg:px-14">
      <Heading title={ARCHITECTURE.title} />
      <div className="grid gap-4 lg:grid-cols-[1fr_4rem_1.15fr_4rem_1.25fr] lg:items-center lg:gap-0">
        <div className={box}><p className={name}>{front.name}</p><p className={text}>{front.text}</p></div>
        <motion.span aria-hidden {...wire} className="hidden h-0.5 origin-left bg-emerald lg:block" />
        <div className={cn(box, "border-emerald bg-emerald")}><p className={cn(name, "text-white")}>{api.name}</p><p className="mt-1.5 text-[15px] text-[#d3ece7]">{api.text}</p></div>
        <motion.svg aria-hidden viewBox="0 0 64 300" preserveAspectRatio="none" className="hidden h-full w-16 lg:block" fill="none" stroke="#0f766e" strokeWidth="2">
          {[50, 150, 250].map((y, i) => <motion.path key={y} d={`M0 150H32V${y}H64`} vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ delay: 0.5 + i * 0.12, duration: 0.6 }} />)}
        </motion.svg>
        <div className="grid gap-4">{back.map((b) => <div key={b.name} className={box}><p className={name}>{b.name}</p><p className={text}>{b.text}</p></div>)}</div>
      </div>
    </section>
  );
}

function Next() {
  const still = useStill();
  return (
    <section data-stop className="tiles-dark flex min-h-dvh flex-col justify-center px-6 pt-24 pb-28 text-white lg:px-14">
      <h2 className="text-[clamp(30px,4vw,48px)] leading-[1.06] font-semibold tracking-[-0.025em]">{NEXT.title}</h2>
      <div className="relative mt-14">
        <motion.span aria-hidden className="absolute top-[7px] right-0 left-0 hidden h-0.5 origin-left bg-gradient-to-r from-[#4fb3a6] to-[#4fb3a6]/15 md:block" initial={still ? false : { scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true, amount: 0.6 }} transition={{ duration: 1.1, ease: "easeOut" }} />
        <ol className="grid gap-10 md:grid-cols-3">
          {NEXT.steps.map((s, i) => (
            <motion.li key={s.title} initial={still ? false : { opacity: 0, y: 18 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ delay: 0.15 + i * 0.3, duration: 0.45 }}>
              <span aria-hidden className={cn("relative block size-4 rounded-full border-[3px] border-[#4fb3a6]", i === 0 ? "bg-[#4fb3a6]" : "bg-navy")} />
              <p className="mt-5 text-[15px] text-[#7fcabf]">{s.when}</p>
              <h3 className="mt-1 text-[23px] leading-tight font-semibold">{s.title}</h3>
              <ul className="mt-4 space-y-2.5 text-[16px] leading-snug text-[#d5dbe4]">{s.items.map((x) => <li key={x} className="max-w-[36ch] border-l-2 border-white/15 pl-3.5">{x}</li>)}</ul>
            </motion.li>
          ))}
        </ol>
      </div>
      <a href="/dashboard" className={cn(LINK, "mt-14 self-start bg-emerald hover:bg-[#128277]")}>{HERO.open}<ArrowRight className="size-4" /></a>
      <details className="mt-12 text-[14px] text-[#a9b4c3]"><summary className="cursor-pointer focus-visible:outline-white">{UI.credits}</summary><ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">{PHOTO_CREDITS.map((c) => <li key={c.files}><a href={c.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:text-white hover:underline">{c.files.toUpperCase()}, {c.author}</a></li>)}</ul></details>
    </section>
  );
}

export function Presentation() {
  const story = useRef<HTMLElement>(null);
  const { current, go } = useStops(story);
  const total = WALL.length + 5;
  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-3 bg-navy/92 px-4 text-white md:px-10 lg:px-14">
        <Logo /><span className="font-semibold">BeautyOps AI</span><span className="hidden text-[#a9b4c3] sm:inline">{UI.presentation}</span>
        <span className="ml-auto"><LangSwitch dark /></span><ThemeSwitch onDark /><a href="/dashboard" className="hidden h-9 items-center rounded-lg bg-white px-3.5 font-medium text-navy hover:bg-sage focus-visible:outline-white sm:flex">{HERO.open}</a>
      </header>
      <main><Story storyRef={story} go={go} /><Products /><Steps content={COPILOT} /><Steps content={AGENTS} light /><Architecture /><Next /></main>
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-1 rounded-xl bg-surface p-1 text-[14px] shadow-pop md:right-10 lg:right-14" title={UI.keys}>
        <Button variant="ghost" size="icon" aria-label={UI.previous} disabled={current === 0} onClick={() => go(current - 1)}><ArrowLeft /></Button>
        <span className="min-w-14 text-center font-medium tabular-nums">{current + 1} / {total}</span>
        <Button variant="ghost" size="icon" aria-label={UI.next} disabled={current >= total - 1} onClick={() => go(current + 1)}><ArrowRight /></Button>
      </div>
    </>
  );
}
