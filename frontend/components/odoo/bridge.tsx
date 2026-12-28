"use client";

import Image from "next/image";
import { motion } from "motion/react";
import { ArrowLeft, ArrowRight, CircleCheck, CircleX } from "lucide-react";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useStill } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";
import type { OdooSettings } from "@/types";
import type { Run } from "./models";

function Shore({ photo, position, name, children, className }: { photo: string; position: string; name: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("relative flex min-h-44 flex-col justify-end overflow-hidden p-5 text-white lg:min-h-88", className)}>
      <Image src={photo} alt="" fill priority sizes="(min-width: 1024px) 22vw, 100vw" className="object-cover" style={{ objectPosition: position }} />
      <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#111827] via-[#111827]/70 to-[#111827]/10" />
      <h2 className="relative text-2xl font-semibold">{name}</h2>
      <div className="relative mt-1 space-y-0.5 text-[#dfe5ec]">{children}</div>
    </div>
  );
}

/** One kind of record on its way. The photo rests where the records end up, and travels while the exchange is running. */
function Lane({ photo, position = "50% 50%", title, detail, note, busy, back }: { photo: string; position?: string; title: string; detail: string; note?: string; busy: boolean; back?: boolean }) {
  const still = useStill();
  const Arrow = back ? ArrowLeft : ArrowRight;
  const start = back ? "100%" : "0%", end = back ? "0%" : "100%";
  return (
    <li>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-semibold">{title}</span><span className="text-[13px] text-ink-2 tabular-nums">{detail}</span></p>
      <div className="relative my-2 h-14">
        <span aria-hidden className={cn("absolute top-1/2 right-0 left-0 h-2 -translate-y-1/2 overflow-hidden rounded-full", back ? "bg-track" : "liquid")}>{busy && <span className="liquid-flow absolute inset-0" />}</span>
        <span aria-hidden className="absolute top-1/2 left-1/2 grid size-6 -translate-1/2 place-items-center rounded-full border border-line bg-surface text-ink-2"><Arrow className="size-3.5" /></span>
        <span aria-hidden className="absolute inset-y-0 right-14 left-0">
          <motion.span className="absolute top-0 block size-14 overflow-hidden rounded-xl border-2 border-surface bg-sage shadow-card" initial={false}
            animate={{ left: busy && !still ? [start, end] : end }} transition={busy && !still ? { duration: 1.1, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.1 } : { type: "spring", stiffness: 160, damping: 24 }}>
            <Image src={photo} alt="" fill sizes="112px" className="object-cover" style={{ objectPosition: position }} />
          </motion.span>
        </span>
      </div>
      {note && <p className="text-[13px] text-ink-3">{note}</p>}
    </li>
  );
}

export function Bridge({ settings: s, run, sent, busy, products, suppliers }: { settings: OdooSettings; run?: Run; sent?: Run; busy: "sync" | "push" | null; products?: number; suppliers?: number }) {
  const demo = s.mode === "demo";
  const version = !demo && s.last_test_message.match(/Odoo (\d+)/)?.[1];
  const line = (model: string) => run?.logs.find((l) => l.model === model);
  const result = (model: string) => { const l = line(model); return l ? t("{0} read, {1} created, {2} updated", formatNumber(l.records_read), l.records_created, l.records_updated) : t("not synchronised yet"); };
  return (
    <Card className="overflow-hidden">
      <div className="grid lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_minmax(0,17rem)]">
        <Shore photo="/photos/materials.webp" position="45% 50%" name={version ? `Odoo ${version}` : "Odoo"}>
          <p>{t("Purchasing, stock and accounts of the company")}</p>
          <p className="flex items-center gap-1.5 text-[13px]">{demo ? t("Simulated, no server is connected") : s.last_test_ok === null ? t("Connection not tested yet") : <>{s.last_test_ok ? <CircleCheck className="size-4 text-[#6ee7b7]" /> : <CircleX className="size-4 text-[#fca5a5]" />}{s.last_test_ok ? t("Connected") : t("Not reachable at the last test")}</>}</p>
        </Shore>
        <ul className="flex flex-col justify-center gap-5 px-5 py-6 lg:px-8" aria-label={t("What travels between the two")}>
          <Lane photo="/photos/weighing.webp" position="60% 50%" title={t("Suppliers")} detail={result("res.partner")} note={line("res.partner")?.message} busy={busy === "sync"} />
          <Lane photo="/photos/sk-101.webp" position="28% 60%" title={t("Products")} detail={result("product.template")} note={line("product.template")?.message} busy={busy === "sync"} />
          <Lane back photo="/photos/sk-104.webp" position="42% 50%" title={t("A product you send")} detail={sent ? formatDateTime(sent.at) : t("nothing sent yet")} note={sent?.logs[0]?.message ?? t("The only thing written in Odoo, and only when you ask for it.")} busy={busy === "push"} />
        </ul>
        <Shore photo="/photos/heating.webp" position="60% 40%" name="BeautyOps AI">
          <p>{t("Formulas, batches, quality and traceability")}</p>
          <p className="text-[13px] tabular-nums">{products !== undefined && suppliers !== undefined ? t("{0} products, {1} suppliers", products, suppliers) : "…"}</p>
        </Shore>
      </div>
    </Card>
  );
}

const COUNTED = [
  { model: "stock.quant", name: t("Stock levels"), photo: "/photos/cooling.webp", position: "50% 50%" },
  { model: "stock.lot", name: t("Lots"), photo: "/photos/lab.webp", position: "65% 60%" },
  { model: "mrp.production", name: t("Manufacturing orders"), photo: "/photos/filling.webp", position: "40% 50%" },
  { model: "purchase.order", name: t("Purchase orders"), photo: "/photos/wall/materials.webp", position: "60% 40%" },
  { model: "product.product", name: t("Product variants"), photo: "/photos/hero.webp", position: "50% 50%" },
  { model: "quality.check", name: t("Quality checks"), photo: "/photos/emulsion.webp", position: "60% 45%" },
];

/** Records that are counted and left where they are. */
export function Counted({ run }: { run?: Run }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t("Seen in Odoo, not copied")} description={t("These records stay in Odoo. The application only counts them, because it keeps its own stock and its own batch history.")} />
      <ul className="grid grid-cols-2 gap-px bg-line sm:grid-cols-3 xl:grid-cols-6">
        {COUNTED.map(({ model, name, photo, position }) => {
          const log = run?.logs.find((l) => l.model === model);
          const missing = log?.status === "partial" || log?.status === "failed";
          return (
            <li key={model} className="group relative flex h-40 flex-col justify-end overflow-hidden p-4 text-white" title={log?.message}>
              <Image src={photo} alt="" fill sizes="(min-width: 1280px) 16vw, 50vw" className={cn("object-cover transition-transform duration-500 ease-slide motion-safe:group-hover:scale-105", missing && "grayscale")} style={{ objectPosition: position }} />
              <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#111827]/95 via-[#111827]/55 to-transparent" />
              <span className="relative text-2xl font-semibold">{missing || !log ? "–" : <AnimatedNumber value={log.records_read} />}</span>
              <span className="relative text-sm">{name}</span>
              {missing && <span className="relative text-[13px] text-[#dfe5ec]">{t("Not installed in this Odoo")}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
