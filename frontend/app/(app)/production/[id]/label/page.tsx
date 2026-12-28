"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { formatDate, formatNumber, label } from "@/lib/utils";
import type { BatchDetail } from "@/types";

/** The label stays white in both themes: it is a preview of the printed paper. */
export default function LabelPage() {
  const { id } = useParams<{ id: string }>();
  const query = useGet<BatchDetail>(`/production/batches/${id}`);
  if (query.isError) return <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card>;
  const b = query.data;
  if (!b) return <Skeleton className="mx-auto h-96 max-w-xl" />;
  const lines: [string, string][] = [
    [t("Client"), b.product.client_brand], [t("Quantity"), t("{0} units", formatNumber(b.actual_quantity ?? b.planned_quantity))], [t("Formula"), t("Version {0}", b.formulation_version)],
    [t("Order"), b.order_number], [t("Line"), b.production_line ? t(b.production_line) : "–"], b.completed_at ? [t("Released on"), formatDate(b.completed_at)] : [t("Started on"), formatDate(b.started_at)],
  ];
  return (
    <>
      <div className="no-print"><PageHeader title={t("Batch label")} description={t("Scan the code to open the page of the batch, after signing in.")}>
        <Button asChild variant="ghost"><Link href={`/production/${b.id}`}><ArrowLeft />{t("Back to the batch")}</Link></Button>
        <Button onClick={() => window.print()}><Printer />{t("Print")}</Button>
      </PageHeader></div>
      <article className="mx-auto max-w-xl rounded-xl border-2 border-[#111827] bg-white p-6 text-[#111827] print:mx-0">
        <header className="flex items-start justify-between gap-5">
          <div className="min-w-0"><p className="text-3xl font-semibold tabular-nums">{b.batch_number}</p><p className="mt-2 text-lg leading-snug font-medium">{b.product.name}</p><p className="text-[#4b5563]">{b.product.reference}</p></div>
          {/* eslint-disable-next-line @next/next/no-img-element -- an SVG made by the API, behind the session */}
          <img src={`/api/production/batches/${b.id}/qr.svg`} alt={t("QR code of batch {0}", b.batch_number)} width={148} height={148} className="size-28 shrink-0 sm:size-37" />
        </header>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-t-2 border-[#111827] pt-4 sm:grid-cols-3">
          {lines.map(([name, value]) => <div key={name}><dt className="text-[13px] text-[#4b5563]">{name}</dt><dd className="font-medium">{value}</dd></div>)}
        </dl>
        <p className="mt-5 rounded-lg bg-[#eef2f1] px-4 py-2.5 font-medium">{t("Status when printed: {0}", label(b.status).toLowerCase())}</p>
        <p className="mt-3 text-[13px] text-[#4b5563]">{t("Fictional data, demonstration only.")}</p>
      </article>
    </>
  );
}
