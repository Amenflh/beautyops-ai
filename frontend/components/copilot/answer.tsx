"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Copy, Cpu, Database, LoaderCircle, Printer, X } from "lucide-react";
import { useState } from "react";
import { RankBars } from "@/components/charts/charts";
import { RiskItem } from "@/components/dashboard/insights";
import { Badge } from "@/components/ui/primitives";
import { cn, formatDateTime, formatNumber, TONE_TEXT } from "@/lib/utils";
import type { AIPayload, Tone } from "@/types";
import { t } from "@/lib/i18n";

const TEXT = {
  en: { recorded: "From your records", advice: "Recommendations", advice_note: "Suggestions to review, not recorded facts", risks: "Risks", sources: "Sources", more: "Show all", less: "Show less", rows: "rows", writing: "Writing the summary from these records…", rules: "business rule", llm: "AI suggestion" },
  fr: { recorded: "Depuis vos données", advice: "Recommandations", advice_note: "Suggestions à vérifier, pas des faits enregistrés", risks: "Risques", sources: "Sources", more: "Tout afficher", less: "Réduire", rows: "lignes", writing: "Rédaction de la synthèse à partir de ces données…", rules: "règle métier", llm: "suggestion IA" },
};

function ResultTable({ table, lang }: { table: AIPayload["tables"][number]; lang: "en" | "fr" }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const tx = TEXT[lang];
  if (!table.rows.length) return null;
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="thin-scroll overflow-x-auto"><table className="w-full text-left text-[13px]">
        <thead><tr className="bg-canvas text-ink-3">{table.columns.map((c) => <th key={c.key} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">{c.label}</th>)}</tr></thead>
        <tbody>{(all ? table.rows : table.rows.slice(0, 6)).map((row, r) => {
          const href = typeof row.href === "string" ? row.href : null;
          return <tr key={r} onClick={href ? () => router.push(href) : undefined} className={cn("border-t border-line-2", href && "cursor-pointer hover:bg-sage-soft")}>{table.columns.map((c, i) => {
            const v = row[c.key];
            const text = v === null || v === undefined || v === "" ? "–" : typeof v === "number" ? formatNumber(v, 2) : v;
            return <td key={c.key} className={cn("px-3 py-2 align-top", typeof v === "number" && "tabular-nums", i === 0 && "font-medium")}>{i === 0 && href ? <Link href={href} className={cn("whitespace-nowrap hover:underline", row.tone && row.tone !== "neutral" ? TONE_TEXT[row.tone as Tone] : "text-emerald")}>{text}</Link> : text}</td>;
          })}</tr>;
        })}</tbody>
      </table></div>
      {table.rows.length > 6 && <button type="button" onClick={() => setAll(!all)} className="w-full border-t border-line py-2 text-[13px] font-medium text-emerald hover:bg-sage-soft">{all ? tx.less : `${tx.more} (${table.rows.length} ${tx.rows})`}</button>}
    </div>
  );
}

export function ProviderBadge({ provider }: { provider: AIPayload["provider"] }) {
  const ai = provider.name === "ollama";
  return <Badge tone={ai ? "good" : "neutral"}><Cpu className="size-3" />{ai ? t("Ollama, {0}", provider.model) : t("Demo provider, no AI model")}</Badge>;
}

export function Answer({ payload: p, pending, onAsk }: { payload: AIPayload; pending?: boolean; onAsk?: (q: string) => void }) {
  const tx = TEXT[p.language] ?? TEXT.en;
  const [openRisk, setOpenRisk] = useState<string | null>(null);
  const [allRisks, setAllRisks] = useState(false);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText([p.answer, "", ...p.risks.map((r) => `- ${r.title}. ${r.cause} ${r.action}`), ...p.recommendations.map((r) => `- ${r.text}`), "", `${tx.sources}: ${p.sources.join(", ")}`].join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="min-w-0 space-y-4">
      {pending ? <p className="flex items-center gap-2 text-ink-2"><LoaderCircle className="size-4 animate-spin text-emerald" />{tx.writing}</p> : <p className="max-w-[72ch] text-[15px] leading-relaxed whitespace-pre-line">{p.answer}</p>}
      {(p.figures.length > 0 || p.tables.some((x) => x.rows.length) || p.charts.length > 0) && (
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink-2"><Database className="size-3.5" />{tx.recorded}</h3>
          {p.figures.length > 0 && <dl className="flex flex-wrap gap-x-8 gap-y-3">{p.figures.map((f) => <div key={f.label}><dt className="text-[13px] text-ink-3">{f.label}</dt><dd className={cn("text-xl font-semibold tabular-nums", TONE_TEXT[f.tone])}>{typeof f.value === "number" ? formatNumber(f.value, 1) : (f.value ?? "–")}{f.unit && <span className="ml-1 text-sm font-medium text-ink-3">{f.unit}</span>}</dd></div>)}</dl>}
          {p.charts.map((c) => c.data.length > 0 && <figure key={c.title}><figcaption className="mb-1 text-[13px] text-ink-2">{c.title}</figcaption><RankBars data={c.data} unit={c.unit} target={c.target} /></figure>)}
          {p.tables.map((x, i) => <ResultTable key={i} table={x} lang={p.language} />)}
        </section>
      )}
      {p.risks.length > 0 && <section><h3 className="mb-2 text-[13px] font-semibold text-ink-2">{tx.risks}</h3><ul className="overflow-hidden rounded-xl border border-line">{(allRisks ? p.risks : p.risks.slice(0, 4)).map((r) => <RiskItem key={r.title} risk={r} open={openRisk === r.title} onToggle={() => setOpenRisk(openRisk === r.title ? null : r.title)} />)}{p.risks.length > 4 && <li className="border-t border-line"><button type="button" onClick={() => setAllRisks(!allRisks)} className="w-full py-2 text-[13px] font-medium text-emerald hover:bg-sage-soft">{allRisks ? tx.less : `${tx.more} (${p.risks.length})`}</button></li>}</ul></section>}
      {!pending && p.recommendations.length > 0 && (
        <section className="rounded-xl bg-sage-soft px-5 py-4">
          <h3 className="font-semibold">{tx.advice}</h3><p className="text-[13px] text-ink-3">{tx.advice_note}</p>
          <ul className="mt-2.5 space-y-2">{p.recommendations.map((r) => <li key={r.text} className="flex gap-2.5"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-emerald" /><span>{r.text} <span className="text-[13px] whitespace-nowrap text-ink-3">({r.origin === "llm" ? tx.llm : tx.rules})</span></span></li>)}</ul>
        </section>
      )}
      {!pending && (
        <footer className="space-y-3 text-[13px] text-ink-3">
          {p.links.length > 0 && <p className="flex flex-wrap gap-1.5">{p.links.map((l) => <Link key={l.href + l.label} href={l.href} className="rounded-md bg-sage px-2 py-0.5 text-xs font-medium text-emerald-deep hover:bg-sage-2">{l.label}</Link>)}</p>}
          <p>{tx.sources}: {p.sources.length ? p.sources.join(", ").replaceAll("_", " ") : "–"}. {formatDateTime(p.generated_at)}.</p>
          <div className="no-print flex flex-wrap items-center gap-2"><ProviderBadge provider={p.provider} />
            <button type="button" onClick={() => void copy()} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-track">{copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{copied ? t("Copied") : t("Copy")}</button>
            <button type="button" onClick={() => window.print()} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-track"><Printer className="size-3.5" />{t("Print")}</button></div>
          {p.provider.note && <p>{p.provider.note}</p>}
          {onAsk && p.follow_ups.length > 0 && <div className="no-print flex flex-wrap gap-2">{p.follow_ups.map((q) => <button key={q} type="button" onClick={() => onAsk(q)} className="rounded-full border border-line bg-surface px-3 py-1.5 text-left text-ink-2 hover:border-emerald hover:text-emerald-deep">{q}</button>)}</div>}
        </footer>
      )}
    </div>
  );
}

export interface ToolStep { name: string; done: boolean; ok?: boolean; rows?: number; ms?: number }
const TOOL: Record<string, string> = {
  get_inventory_status: t("Reading the stock"), get_low_stock_materials: t("Checking minimum levels"), get_expiring_materials: t("Checking expiry dates"), get_production_overview: t("Reading production"), get_blocked_batches: t("Looking for blocked batches"), get_production_delays: t("Measuring delays"), get_quality_inspections: t("Reading inspections"), get_supplier_performance: t("Comparing suppliers"), get_batch_traceability: t("Tracing the batch"), get_product_development: t("Reading product development"), generate_executive_report: t("Building the executive report"),
};
export const toolLabel = (name: string) => TOOL[name] ?? name.replaceAll("_", " ");

/** What the assistant is doing, step by step, while it works. */
export function Progress({ steps, stage }: { steps: ToolStep[]; stage: string }) {
  return (
    <ul aria-live="polite" className="space-y-1.5 text-[13px] text-ink-2">
      {stage === "selecting" && !steps.length && <li className="flex items-center gap-2"><LoaderCircle className="size-3.5 animate-spin text-emerald" />{t("Choosing where to look…")}</li>}
      {steps.map((s) => <li key={s.name} className="flex items-center gap-2">{!s.done ? <LoaderCircle className="size-3.5 animate-spin text-emerald" /> : s.ok === false ? <X className="size-3.5 text-bad" /> : <Check className="size-3.5 text-good" />}{toolLabel(s.name)}{s.done && s.rows !== undefined && <span className="text-ink-3">{s.rows}{" "}{t("records,")}{" "}{s.ms}{" "}{t("ms")}</span>}</li>)}
    </ul>
  );
}
