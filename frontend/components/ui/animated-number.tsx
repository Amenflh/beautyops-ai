"use client";

import { animate, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { formatNumber } from "@/lib/utils";

/** Counts from the previous value to the new one, so a live change is visible. `from` is the first starting point. */
export function AnimatedNumber({ value, digits = 0, from: start = value }: { value: number; digits?: number; from?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const from = useRef(start);
  const still = useReducedMotion();
  useEffect(() => {
    const show = (v: number) => { if (ref.current) ref.current.textContent = formatNumber(v, digits); };
    if (still || from.current === value) { from.current = value; show(value); return; }
    const controls = animate(from.current, value, { duration: 0.9, ease: "easeOut", onUpdate: (v) => { from.current = v; show(v); } });
    return () => controls.stop();
  }, [value, digits, still]);
  return <span ref={ref} className="tabular-nums">{formatNumber(value, digits)}</span>;
}
