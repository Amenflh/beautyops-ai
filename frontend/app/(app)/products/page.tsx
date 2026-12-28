"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FlaskConical, Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { PhotoBand, ScrollPhoto } from "@/components/photos/product-photo";
import { productFields, productSchema } from "@/components/products/product-form";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Badge, Card, EmptyState, ErrorState, PageHeader, Pagination, SearchInput, Segmented, Select, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { useGet, useSend } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { CATALOGUE, productPhoto } from "@/lib/photos";
import { cn, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { Page, Product } from "@/types";
import { t } from "@/lib/i18n";


const STAGES = ["brief", "formulation", "stability", "scale_up", "launched"];
const schema = productSchema.extend({ reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/, t("Capital letters, digits and dashes")) });

export default function ProductsPage() {
  const url = useUrlState();
  const router = useRouter();
  const [search, setSearch] = useSearchBox(url);
  const [creating, setCreating] = useState(false);
  const query = useGet<Page<Product>>("/products", { q: url.get("q"), category: url.get("category"), status: url.get("status"), page: url.page, size: 24 });
  const create = useSend((body: object) => api<Product>("/products", { method: "POST", body }), t("Product created"));
  return (
    <>
      <PageHeader title={t("Products & formulations")} description={t("The catalogue, from the client brief to the approved formula.")}><Button onClick={() => setCreating(true)}><Plus />{t("New product")}</Button></PageHeader>
      <PhotoBand photos={CATALOGUE} className="mb-6 rounded-2xl" height="h-36 md:h-44" />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder={t("Search name, reference or brand")} />
        <Segmented label={t("Family")} value={url.get("category")} onChange={(v) => url.set({ category: v, page: null })} options={["", "skincare", "haircare", "dermocosmetics"].map((v) => ({ value: v, label: v ? label(v) : t("All") }))} />
        <Select aria-label={t("Status")} className="w-auto" value={url.get("status")} onChange={(e) => url.set({ status: e.target.value, page: null })}><option value="">{t("All statuses")}</option>{["active", "development", "discontinued"].map((s) => <option key={s} value={s}>{label(s)}</option>)}</Select>
      </div>
      {query.isError ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : !query.data ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-96" />)}</div> : !query.data.items.length ? <Card><EmptyState icon={FlaskConical} title={t("No product matches")}>{t("Change the search or the filters.")}</EmptyState></Card> : (
        <ul className={cn("grid gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-3", query.isPlaceholderData && "opacity-60")}>
          {query.data.items.map((p) => (
            <li key={p.id}>
              <Link href={`/products/${p.id}`} className="glow group relative flex h-full flex-col overflow-hidden rounded-xl border border-line bg-surface transition-shadow hover:shadow-pop">
                <ScrollPhoto {...productPhoto(p)} sizes="(min-width: 1280px) 460px, (min-width: 768px) 50vw, 100vw" className="h-60 [&_img]:transition-transform [&_img]:duration-700 group-hover:[&_img]:scale-105 motion-reduce:[&_img]:transition-none" />
                <span className="flex flex-1 flex-col p-5">
                  <span className="text-[13px] text-ink-3">{p.reference}, {p.client_brand || t("own brand")}</span>
                  <span className="text-[17px] leading-snug font-semibold">{p.name}</span>
                  <span className="mt-2 flex flex-wrap gap-1.5"><StatusBadge status={p.status} />{p.current_version ? <Badge>{t("Formula v")}{p.current_version}, {label(p.current_version_status).toLowerCase()}</Badge> : <Badge>{t("No formula")}</Badge>}</span>
                  {p.status === "development" && <span className="mt-auto block pt-4"><span className="flex gap-1">{STAGES.map((s, i) => <span key={s} className={cn("h-1.5 flex-1 rounded-full", i <= STAGES.indexOf(p.development_stage) ? "bg-emerald" : "bg-track")} />)}</span><span className="mt-1 block text-[13px] text-ink-2">{label(p.development_stage)}</span></span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {query.data && <div className="mt-4"><Pagination page={url.page} size={query.data.size} total={query.data.total} onPage={(p) => url.set({ page: p })} /></div>}
      <FormDialog open={creating} onClose={() => setCreating(false)} title={t("New product")} submitLabel={t("Create product")} schema={schema} fields={[{ name: "reference", label: t("Reference"), placeholder: "SK-108", full: true }, ...productFields]}
        defaults={{ reference: "", name: "", category: "skincare", client_brand: "", unit_size_g: 50, status: "development", development_stage: "brief", launch_date: "", description: "" }} onSubmit={async (v) => { const p = await create.mutateAsync(v); router.push(`/products/${p.id}`); }} />
    </>
  );
}
