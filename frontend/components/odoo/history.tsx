"use client";

import { ArrowDownToLine, ArrowUpFromLine, ChevronDown, RefreshCw } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { t } from "@/lib/i18n";
import { cn, formatDateTime, formatNumber } from "@/lib/utils";
import { MODEL, type Run } from "./models";

function RunRow({ run }: { run: Run }) {
  const [open, setOpen] = useState(false);
  const Icon = run.push ? ArrowUpFromLine : ArrowDownToLine;
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-sage-soft focus-visible:-outline-offset-2">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", run.failed ? "bg-bad-soft text-bad" : "bg-sage text-emerald-deep")}><Icon className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{run.failed ? t("Run failed") : run.push ? (run.logs[0]?.message || t("Product sent")) : t("{0} records read, {1} created, {2} updated", formatNumber(run.read), run.created, run.updated)}</span>
          <span className="block text-[13px] text-ink-3">{formatDateTime(run.at)}{run.by && `, ${run.by}`}</span>
        </span>
        {run.mode === "demo" && <Badge tone="warn">{t("Simulated")}</Badge>}
        <ChevronDown aria-hidden className={cn("size-4 shrink-0 text-ink-3 transition-transform duration-300 ease-slide", open && "rotate-180")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-300 ease-slide motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden" inert={!open}>
          <DataTable rows={run.logs} rowKey={(l) => l.id} columns={[
            { key: "o", header: t("Records"), cell: (l) => <>{MODEL[l.model] ?? l.model}{l.model !== "connection" && <span className="block text-[13px] text-ink-3">{l.model}</span>}</> },
            { key: "r", header: t("Read"), align: "right", cell: (l) => l.records_read }, { key: "c", header: t("Created"), align: "right", cell: (l) => l.records_created }, { key: "u", header: t("Updated"), align: "right", cell: (l) => l.records_updated },
            { key: "s", header: t("Result"), cell: (l) => l.status === "failed" ? <Badge tone="bad" dot>{t("Run failed")}</Badge> : <StatusBadge status={l.status} /> }, { key: "x", header: t("Message"), cell: (l) => <span className="text-[13px] text-ink-2">{l.message || "–"}</span> },
          ]} />
        </div>
      </div>
    </li>
  );
}

export function History({ runs }: { runs?: Run[] }) {
  const [all, setAll] = useState(false);
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t("Synchronisation history")} description={t("Open a line to see each kind of record.")}>{runs && runs.length > 4 && <Button size="sm" variant="ghost" onClick={() => setAll(!all)}>{all ? t("Show less") : t("Show all")}</Button>}</CardHeader>
      {!runs ? <Skeleton className="mx-5 mb-5 h-32" /> : !runs.length ? <EmptyState icon={RefreshCw} title={t("No synchronisation yet")} /> : <ul className="divide-y divide-line border-t border-line">{(all ? runs : runs.slice(0, 4)).map((r) => <RunRow key={r.id} run={r} />)}</ul>}
    </Card>
  );
}
