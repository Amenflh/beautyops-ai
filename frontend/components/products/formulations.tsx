"use client";

import { Droplets, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import { Card, EmptyState, Input, Select, StatusBadge, Textarea } from "@/components/ui/primitives";
import { useGet, useSend } from "@/hooks/use-api";
import { SERIES } from "@/lib/chart";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import { api } from "@/services/api";
import type { Formulation, FormulationStatus, ProductDetail } from "@/types";
import { t } from "@/lib/i18n";

interface Row { key: number; material_id: string; percentage: string; phase: string; function: string }
interface Option { id: number; name: string; inci_name: string; is_utility: boolean }
const NEXT: Record<FormulationStatus, { to: FormulationStatus; label: string }[]> = {
  draft: [{ to: "in_review", label: t("Send for review") }], in_review: [{ to: "approved", label: t("Approve") }, { to: "draft", label: t("Back to draft") }], approved: [{ to: "archived", label: t("Archive") }], archived: [],
};
const PHASE_COLOR = [SERIES[0], SERIES[2], SERIES[1], SERIES[3], SERIES[4]];

/** The formula as a stacked bar: one segment per ingredient, coloured by phase. */
export function CompositionBar({ formulation: f }: { formulation: Formulation }) {
  const phases = [...new Set(f.ingredients.map((i) => i.phase))].sort();
  return (
    <div>
      <div className="flex h-9 gap-0.5 overflow-hidden rounded-lg" role="img" aria-label={t("Composition, total {0} %", f.total_percentage)}>
        {[...f.ingredients].sort((a, b) => a.phase.localeCompare(b.phase) || b.percentage - a.percentage).map((i) => (
          <span key={i.id} title={`${i.material.name} ${formatNumber(i.percentage, 2)} %`} className="grid min-w-[3px] place-items-center overflow-hidden text-xs font-medium whitespace-nowrap text-white" style={{ flexGrow: i.percentage, flexBasis: 0, background: PHASE_COLOR[phases.indexOf(i.phase) % 5] }}>{i.percentage >= 14 && `${i.material.name} ${formatNumber(i.percentage, 2)} %`}</span>
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-4 text-[13px] text-ink-2">{phases.map((p, i) => <li key={p} className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px]" style={{ background: PHASE_COLOR[i % 5] }} />{t("Phase")}{" "}{p}, {formatNumber(f.ingredients.filter((x) => x.phase === p).reduce((s, x) => s + x.percentage, 0), 2)} %</li>)}</ul>
    </div>
  );
}

export function Formulations({ product }: { product: ProductDetail }) {
  const [editing, setEditing] = useState(false);
  const [chosen, setChosen] = useState<number | null>(null);
  const move = useSend(({ id, status }: { id: number; status: FormulationStatus }) => api(`/formulations/${id}`, { method: "PATCH", body: { status } }), t("Formulation updated"));
  const versions = [...product.formulations].sort((a, b) => b.version - a.version);
  const current = versions.find((f) => f.id === chosen) ?? versions.find((f) => f.status === "approved") ?? versions[0];
  const previous = current && versions.find((f) => f.version < current.version);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[70ch] text-[13px] text-ink-3">{t("This page documents formulas written by your laboratory. It does not design, validate or certify them.")}</p>
        <Button onClick={() => setEditing(true)}><Plus />{t("New version")}</Button>
      </div>
      {!current ? <Card><EmptyState title={t("No formulation yet")}>{t("Create the first version. The composition must total 100 %.")}</EmptyState></Card> : (
        <div className="grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <ul className="space-y-1.5">
            {versions.map((f) => (
              <li key={f.id}><button type="button" aria-pressed={f.id === current.id} onClick={() => setChosen(f.id)} className={cn("w-full rounded-lg border border-transparent px-3.5 py-2.5 text-left hover:bg-surface", f.id === current.id && "border-line bg-surface")}>
                <span className="flex items-center justify-between"><span className="font-semibold">{t("Version")}{" "}{f.version}</span><StatusBadge status={f.status} /></span>
                <span className="mt-0.5 block text-[13px] text-ink-3">{formatDate(f.created_at)}{f.author && `, ${f.author.full_name}`}</span>
              </button></li>
            ))}
          </ul>
          <Card className="p-5">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1"><h3 className="text-[17px] font-semibold">{t("Version")}{" "}{current.version}</h3><p className="text-ink-2">{current.revision_notes}</p></div>
              <div className="flex gap-2">{NEXT[current.status].map((n, i) => <Button key={n.to} size="sm" variant={i || n.to === "archived" ? "outline" : "primary"} disabled={move.isPending} onClick={() => move.mutate({ id: current.id, status: n.to })}>{n.label}</Button>)}</div>
            </div>
            <CompositionBar formulation={current} />
            <div className="thin-scroll mt-5 overflow-x-auto"><table className="w-full text-left">
              <thead><tr className="border-b border-line text-[13px] text-ink-3">{[t("Ingredient"), t("INCI name"), t("Function"), t("Phase")].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-medium">{h}</th>)}<th scope="col" className="py-2 text-right font-medium">{t("Share")}</th>{previous && <th scope="col" className="py-2 pl-4 text-right font-medium whitespace-nowrap">{t("Since v")}{previous.version}</th>}</tr></thead>
              <tbody>{current.ingredients.map((i) => {
                const before = previous?.ingredients.find((x) => x.material.id === i.material.id)?.percentage;
                const change = before === undefined ? null : Math.round((i.percentage - before) * 1000) / 1000;
                return <tr key={i.id} className="border-b border-line-2"><td className="py-2 pr-4 font-medium">{i.material.name}</td><td className="py-2 pr-4 text-ink-2">{i.material.inci_name}</td><td className="py-2 pr-4 text-ink-2">{t(i.function || "–")}</td><td className="py-2 pr-4">{i.phase}</td><td className="py-2 text-right font-medium tabular-nums">{formatNumber(i.percentage, 2)} %</td>{previous && <td className="py-2 pl-4 text-right text-[13px] text-ink-2 tabular-nums">{change === null ? t("new") : change === 0 ? "–" : `${change > 0 ? "+" : ""}${formatNumber(change, 2)}`}</td>}</tr>;
              })}</tbody>
              <tfoot><tr><td colSpan={4} className="py-2 font-semibold">{t("Total")}</td><td className="py-2 text-right font-semibold tabular-nums">{formatNumber(current.total_percentage, 2)} %</td>{previous && <td />}</tr></tfoot>
            </table></div>
          </Card>
        </div>
      )}
      <Dialog open={editing} onOpenChange={setEditing} className="max-w-3xl" title={t("New version for {0}", product.name)} description={current ? t("Starts from version {0}", current.version) : t("First version")}>
        {editing && <Editor productId={product.id} base={current} onDone={() => { setEditing(false); setChosen(null); }} />}
      </Dialog>
    </>
  );
}

function Editor({ productId, base, onDone }: { productId: number; base?: Formulation; onDone: () => void }) {
  const { data: options } = useGet<Option[]>("/inventory/ingredients");
  const [rows, setRows] = useState<Row[]>(() => base?.ingredients.map((i, key) => ({ key, material_id: String(i.material.id), percentage: String(i.percentage), phase: i.phase, function: i.function })) ?? [{ key: 0, material_id: "", percentage: "", phase: "A", function: "" }]);
  const [notes, setNotes] = useState("");
  const save = useSend((body: object) => api(`/products/${productId}/formulations`, { method: "POST", body }), t("Version saved as a draft"));
  const total = Math.round(rows.reduce((s, r) => s + (Number(r.percentage) || 0), 0) * 1000) / 1000;
  const patch = (key: number, change: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const water = rows.find((r) => options?.find((o) => String(o.id) === r.material_id)?.is_utility);
  const duplicate = new Set(rows.map((r) => r.material_id)).size !== rows.length;
  const problem = rows.some((r) => !r.material_id) ? t("Choose an ingredient on every line.") : duplicate ? t("Each ingredient can appear only once.") : rows.some((r) => !(Number(r.percentage) > 0)) ? t("Every share must be above 0 %.") : Math.abs(total - 100) > 0.01 ? t("The composition must total 100 %. {0}.", total < 100 ? `${formatNumber(100 - total, 3)} % missing` : `${formatNumber(total - 100, 3)} % too much`) : notes.trim().length < 3 ? t("Describe what changes in this version.") : "";
  const submit = async () => {
    try {
      await save.mutateAsync({ revision_notes: notes, ingredients: rows.map((r) => ({ material_id: Number(r.material_id), percentage: Number(r.percentage), phase: r.phase || "A", function: r.function })) });
      onDone();
    } catch { /* message already shown */ }
  };
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {rows.map((r, n) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_5.5rem_3.5rem_2.25rem] items-center gap-2 sm:grid-cols-[minmax(0,1.4fr)_5.5rem_3.5rem_minmax(0,1fr)_2.25rem]">
            <Select aria-label={t("Ingredient {0}", n + 1)} value={r.material_id} onChange={(e) => patch(r.key, { material_id: e.target.value })}><option value="">{t("Choose…")}</option>{options?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</Select>
            <Input aria-label={t("Share {0} in percent", n + 1)} type="number" step="any" min="0" max="100" value={r.percentage} onChange={(e) => patch(r.key, { percentage: e.target.value })} className="text-right tabular-nums" />
            <Input aria-label={t("Phase {0}", n + 1)} value={r.phase} maxLength={4} onChange={(e) => patch(r.key, { phase: e.target.value.toUpperCase() })} />
            <Input aria-label={t("Function {0}", n + 1)} value={r.function} placeholder={t("Function")} onChange={(e) => patch(r.key, { function: e.target.value })} className="hidden sm:block" />
            <Button variant="ghost" size="icon" aria-label={t("Remove line {0}", n + 1)} disabled={rows.length === 1} onClick={() => setRows(rows.filter((x) => x.key !== r.key))}><Trash2 /></Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => setRows([...rows, { key: Math.max(...rows.map((r) => r.key)) + 1, material_id: "", percentage: "", phase: "A", function: "" }])}><Plus />{t("Add an ingredient")}</Button>
        {water && total !== 100 && <Button variant="soft" size="sm" onClick={() => patch(water.key, { percentage: String(Math.max(0, Math.round((100 - total + Number(water.percentage)) * 1000) / 1000)) })}><Droplets />{t("Balance with water")}</Button>}
      </div>
      <div>
        <div className="flex justify-between text-[13px]"><span>{t("Total")}</span><span className={cn("font-semibold tabular-nums", Math.abs(total - 100) <= 0.01 ? "text-good" : "text-bad")}>{total} %</span></div>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-track"><div className="h-full rounded-full transition-[width]" style={{ width: `${Math.min(total, 100)}%`, background: Math.abs(total - 100) <= 0.01 ? "var(--color-chart-1)" : total > 100 ? "var(--color-critical)" : "var(--color-low)" }} /></div>
      </div>
      <div><label htmlFor="notes" className="mb-1.5 block text-[13px] font-medium">{t("What changes in this version")}</label><Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      <div className="flex items-center justify-end gap-3"><p className="mr-auto text-[13px] text-ink-3" aria-live="polite">{problem}</p><Button variant="ghost" onClick={onDone}>{t("Cancel")}</Button><Button disabled={Boolean(problem)} loading={save.isPending} onClick={() => void submit()}>{t("Save draft")}</Button></div>
    </div>
  );
}
