"use client";

import Link from "next/link";
import { Boxes, CalendarCheck, CircleAlert, Factory, PackageCheck, Printer, ShieldCheck, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Code, EmptyState, ErrorState, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { cn, formatDate, formatDateTime, formatQty } from "@/lib/utils";
import type { Tone, Traceability as Trace, TraceEvent, TraceLot } from "@/types";
import { t } from "@/lib/i18n";

const KIND: Record<TraceEvent["kind"], { label: string; icon: LucideIcon }> = {
  material: { label: t("Materials"), icon: Boxes }, plan: { label: t("Planning"), icon: CalendarCheck }, production: { label: t("Production"), icon: Factory }, quality: { label: t("Quality"), icon: ShieldCheck }, issue: { label: t("Issues"), icon: CircleAlert }, release: { label: t("Release"), icon: PackageCheck },
};
const NODE: Record<Tone, string> = { neutral: "bg-track text-ink-2", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", info: "bg-info-soft text-info" };

/** Where the batch comes from: every supplier lot flows into the batch. Selecting a lot shows where else it went. */
function Genealogy({ trace }: { trace: Trace }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const lots = trace.lots;
  const lot = lots.find((l) => l.lot_id === chosen);
  return (
    <Card className="print-block">
      <CardHeader title={t("From supplier lot to batch")} description={t("Select a lot to see every other batch that contains it")} />
      <div className="grid items-stretch px-5 pb-5 md:grid-cols-[minmax(0,1.3fr)_minmax(4rem,0.5fr)_minmax(0,0.9fr)]">
        <ul className="grid auto-rows-fr gap-2">
          {lots.map((l) => (
            <li key={l.lot_id}>
              <button type="button" aria-pressed={chosen === l.lot_id} onClick={() => setChosen(chosen === l.lot_id ? null : l.lot_id)} className={cn("flex h-full w-full items-center gap-3 rounded-lg border border-line px-3.5 py-2 text-left transition-colors hover:border-emerald", chosen === l.lot_id && "border-emerald bg-sage-soft")}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{l.material_name}</span><span className="block truncate text-[13px] text-ink-3">{l.supplier}</span></span>
                <span className="text-right"><Code className="block text-[13px]">{l.lot_number}</Code><span className="text-[13px] text-ink-3 tabular-nums">{formatQty(l.quantity_consumed, l.unit)}</span></span>
              </button>
            </li>
          ))}
        </ul>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="hidden h-full w-full md:block" aria-hidden>
          {lots.map((l, i) => {
            const y = ((i + 0.5) / lots.length) * 100;
            return <path key={l.lot_id} d={`M0 ${y} C 55 ${y}, 45 50, 100 50`} fill="none" vectorEffect="non-scaling-stroke" strokeLinecap="round" stroke={chosen === l.lot_id ? "#0f766e" : "#9fcfc6"} strokeWidth={chosen === l.lot_id ? 5 : 3} opacity={chosen && chosen !== l.lot_id ? 0.35 : 1} className="transition-all duration-200" />;
          })}
        </svg>
        <div className="mt-3 flex flex-col justify-center md:mt-0">
          <div className="rounded-xl bg-navy px-5 py-4 text-white"><p className="text-lg font-semibold tabular-nums">{trace.batch_number}</p><p className="text-[#c3cad5]">{trace.product_name}{t(", formula v")}{trace.formulation_version}</p><p className="mt-2 text-[13px] text-[#a9b4c3]">{trace.order_number}{" "}{t("for")}{" "}{trace.client_brand}</p></div>
        </div>
      </div>
      <p aria-live="polite" className="border-t border-line px-5 py-3 text-ink-2">{!lot ? (trace.complete ? t("Every ingredient is linked to a received lot.") : t("Some ingredients have no lot yet, because the batch has not started.")) : <LotDetail lot={lot} />}</p>
    </Card>
  );
}

const LotDetail = ({ lot }: { lot: TraceLot }) => (
  <><strong className="text-ink">{lot.lot_number}</strong>{" "}{t("was received on")}{" "}{formatDate(lot.received_date)}{lot.certificate_ref && t(" with certificate {0}", lot.certificate_ref)}{" "}{t("and expires on")}{" "}{formatDate(lot.expiry_date)}. {lot.other_batches.length ? t("It is also in {0}.", lot.other_batches.join(", ")) : t("No other batch contains it.")} <Link href={`/recall?lot=${lot.lot_id}`} className="font-medium text-emerald hover:underline">{t("Simulate a recall")}</Link>{", "}<Link href={`/inventory?material=${lot.material_id}`} className="font-medium text-emerald hover:underline">{t("Open the material")}</Link></>
);

export function Traceability({ batchId }: { batchId: number }) {
  const query = useGet<Trace>(`/production/batches/${batchId}/traceability`);
  const [kind, setKind] = useState<TraceEvent["kind"] | null>(null);
  if (query.isError) return <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card>;
  const trace = query.data;
  if (!trace) return <Skeleton className="h-96" />;
  const kinds = (Object.keys(KIND) as TraceEvent["kind"][]).filter((k) => trace.events.some((e) => e.kind === k));
  const events = trace.events.filter((e) => !kind || e.kind === kind);
  return (
    <div className="space-y-5">
      <div className="hidden items-center gap-3 print:flex"><strong>{trace.batch_number}</strong><StatusBadge status={trace.status} /></div>
      {trace.lots.length ? <Genealogy trace={trace} /> : <Card><EmptyState icon={Boxes} title={t("No lot assigned yet")}>{t("Lots are assigned when the batch starts, the first to expire first.")}</EmptyState></Card>}
      <Card>
        <CardHeader title={t("Timeline")} description={t("{0} recorded events", trace.events.length)}><Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}><Printer />{t("Print")}</Button></CardHeader>
        <div className="no-print flex flex-wrap gap-1.5 px-5 pb-4">
          {kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)} className={cn("rounded-full border border-line px-3 py-1 text-[13px] text-ink-2 hover:border-emerald", kind === k && "border-emerald bg-sage text-emerald-deep")}>{KIND[k].label} {trace.events.filter((e) => e.kind === k).length}</button>)}
        </div>
        <ol className="px-5 pb-5">
          {events.map((e, i) => {
            const Icon = KIND[e.kind].icon;
            return (
              <li key={i} className="print-block relative grid grid-cols-[2.25rem_minmax(0,1fr)] gap-x-4 pb-5 last:pb-0 sm:grid-cols-[7.5rem_2.25rem_minmax(0,1fr)]">
                <time dateTime={e.at} className="hidden pt-1.5 text-right text-[13px] text-ink-3 tabular-nums sm:block">{formatDateTime(e.at)}</time>
                <span className="relative flex justify-center">{i < events.length - 1 && <span className="absolute top-9 -bottom-5 w-0.5 bg-line" />}<span className={cn("grid size-9 place-items-center rounded-full", NODE[e.tone])}><Icon className="size-4" /></span></span>
                <span className="min-w-0 pt-1"><span className="block font-medium">{e.title}</span>{e.detail && <span className="block text-ink-2">{e.detail}</span>}<time dateTime={e.at} className="text-[13px] text-ink-3 sm:hidden">{formatDateTime(e.at)}</time></span>
              </li>
            );
          })}
        </ol>
      </Card>
    </div>
  );
}
