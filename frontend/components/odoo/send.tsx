"use client";

import { ArrowUpFromLine, Link2 } from "lucide-react";
import { useState } from "react";
import { ProductThumb } from "@/components/photos/product-photo";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, Skeleton } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Product } from "@/types";

export function SendProduct({ products, demo, busy, onSend }: { products?: Product[]; demo: boolean; busy: boolean; onSend: (id: number) => void }) {
  const [id, setId] = useState<number | null>(null);
  const chosen = products?.find((p) => p.id === id);
  return (
    <Card className="flex flex-col">
      <CardHeader title={t("Send a product to Odoo")} description={t("Choose a product. Nothing leaves before you press the button.")} />
      {!products ? <Skeleton className="mx-5 mb-5 h-36" /> : (
        <div role="radiogroup" aria-label={t("Product")} className="grid grid-cols-[repeat(auto-fill,minmax(3.75rem,1fr))] gap-2 px-5">
          {products.map((p) => (
            <label key={p.id} title={p.name} className={cn("relative block aspect-square cursor-pointer overflow-hidden rounded-lg outline-offset-2 transition-shadow has-focus-visible:outline-2 has-focus-visible:outline-emerald", p.id === id ? "ring-3 ring-emerald" : "ring-1 ring-line hover:ring-edge")}>
              <input type="radio" name="odoo-product" value={p.id} checked={p.id === id} onChange={() => setId(p.id)} className="sr-only" aria-label={p.odoo_id ? t("{0}, linked to Odoo", p.name) : p.name} />
              <ProductThumb product={p} className="size-full rounded-none" />
              {p.odoo_id && <span aria-hidden className="absolute right-1 bottom-1 grid size-5 place-items-center rounded-full bg-emerald text-white"><Link2 className="size-3" /></span>}
            </label>
          ))}
        </div>
      )}
      <div className="mt-auto flex min-h-19 flex-wrap items-center justify-between gap-3 px-5 py-4">
        <p className="min-w-0" aria-live="polite">{chosen ? <><span className="block font-medium">{chosen.name}</span><span className="text-[13px] text-ink-3">{chosen.odoo_id ? t("Already linked: its record in Odoo will be updated.") : t("Not linked: updated if Odoo has the reference {0}, created otherwise.", chosen.reference)}</span></> : <span className="text-[13px] text-ink-3">{t("The link sign marks the products already known by Odoo.")}</span>}</p>
        <Button disabled={!chosen} loading={busy} onClick={() => chosen && onSend(chosen.id)}><ArrowUpFromLine />{demo ? t("Simulate") : t("Send")}</Button>
      </div>
    </Card>
  );
}
