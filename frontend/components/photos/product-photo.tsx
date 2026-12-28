"use client";

import Image from "next/image";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef } from "react";
import { productPhoto } from "@/lib/photos";
import { useStill } from "@/hooks/use-api";
import { cn } from "@/lib/utils";
import type { Category } from "@/types";

type Pictured = { reference: string; name: string; category: Category };

export function ProductThumb({ product, className }: { product: Pictured; className?: string }) {
  const { src, position } = productPhoto(product);
  return <span className={cn("relative block size-10 shrink-0 overflow-hidden rounded-md bg-sage", className)}><Image src={src} alt="" fill sizes="80px" className="object-cover" style={{ objectPosition: position }} /></span>;
}

/** The photo is taller than its frame and slides inside it as the page scrolls. */
export function ScrollPhoto({ src, position = "50% 50%", alt = "", className, sizes, priority, travel = 12 }: {
  src: string; position?: string; alt?: string; className?: string; sizes: string; priority?: boolean; travel?: number;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const still = useStill();
  const { scrollYProgress } = useScroll({ target: frame, offset: ["start end", "end start"] });
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28, mass: 0.4 });
  const y = useTransform(progress, [0, 1], [`-${travel}%`, `${travel}%`]);
  const scale = useTransform(progress, [0, 0.5, 1], [1.12, 1, 1.12]);
  return (
    <div ref={frame} className={cn("relative overflow-hidden bg-sage", className)}>
      <motion.div className="absolute inset-x-0" style={{ top: `-${travel}%`, bottom: `-${travel}%`, y: still ? 0 : y, scale: still ? 1 : scale }}>
        <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" style={{ objectPosition: position }} />
      </motion.div>
    </div>
  );
}

/** A band of photos that moves sideways with the scroll. Rows go in opposite directions. */
export function PhotoBand({ photos, reverse, className, height = "h-40", target }: {
  photos: { src: string; position: string; reference: string }[]; reverse?: boolean; className?: string; height?: string; target?: React.RefObject<HTMLElement | null>;
}) {
  const own = useRef<HTMLDivElement>(null);
  const still = useStill();
  const { scrollYProgress } = useScroll(target ? { target, offset: ["start end", "end start"] } : { offset: ["start start", "end end"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  const x = useTransform(progress, [0, 1], reverse ? ["-38%", "0%"] : ["0%", "-38%"]);
  return (
    <div ref={own} aria-hidden className={cn("overflow-hidden", className)}>
      <motion.div className="flex w-max gap-1.5" style={{ x: still ? 0 : x }}>
        {[...photos, ...photos].map((p, i) => (
          <span key={i} className={cn("relative block shrink-0 overflow-hidden bg-sage", height, i % 3 === 1 ? "w-72" : "w-48")}>
            <Image src={p.src} alt="" fill sizes="300px" loading="eager" className="object-cover" style={{ objectPosition: p.position }} />
          </span>
        ))}
      </motion.div>
    </div>
  );
}
