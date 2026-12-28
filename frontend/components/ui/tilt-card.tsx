"use client";

import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useStill } from "@/hooks/use-api";
import { cn } from "@/lib/utils";

const SPRING = { stiffness: 220, damping: 22 };

/** A small card that leans towards the pointer. Its edge lights up like the other cards. */
export function TiltCard({ className, children }: { className?: string; children: React.ReactNode }) {
  const still = useStill();
  const x = useMotionValue(0.5), y = useMotionValue(0.5);
  const rotateX = useSpring(useTransform(y, [0, 1], [3.5, -3.5]), SPRING), rotateY = useSpring(useTransform(x, [0, 1], [-3.5, 3.5]), SPRING);
  return (
    <motion.div style={still ? undefined : { rotateX, rotateY, transformPerspective: 900 }}
      onPointerMove={(e) => { if (e.pointerType !== "mouse") return; const box = e.currentTarget.getBoundingClientRect(); x.set((e.clientX - box.left) / box.width); y.set((e.clientY - box.top) / box.height); }}
      onPointerLeave={() => { x.set(0.5); y.set(0.5); }}
      className={cn("glow relative min-w-0 rounded-xl border border-line bg-surface shadow-card transition-shadow hover:shadow-pop", className)}>
      {children}
    </motion.div>
  );
}
