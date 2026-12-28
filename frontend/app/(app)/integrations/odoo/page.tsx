"use client";

import { CircleCheck, CircleX, RefreshCw } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Bridge, Counted } from "@/components/odoo/bridge";
import { History } from "@/components/odoo/history";
import { runsOf } from "@/components/odoo/models";
import { SendProduct } from "@/components/odoo/send";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Badge, Card, CardHeader, ErrorState, Facts, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useGet, useMe, useSend } from "@/hooks/use-api";
import { formatDateTime } from "@/lib/utils";
import { api } from "@/services/api";
import type { OdooSettings, Page, Product, Supplier, SyncLog, SyncRun } from "@/types";
import { t } from "@/lib/i18n";

const schema = z.object({ mode: z.enum(["demo", "odoo"]), url: z.union([z.literal(""), z.url({ protocol: /^https?$/, error: t("Enter a full address, such as https://company.odoo.com") })]), database: z.string().trim(), username: z.string().trim(), secret: z.string() })
  .refine((v) => v.mode === "demo" || (v.url && v.database && v.username), { path: ["url"], message: t("Odoo mode needs an address, a database and a user") });

export default function OdooPage() {
  const settings = useGet<OdooSettings>("/odoo/settings");
  const logs = useGet<SyncLog[]>("/odoo/logs");
  const { data: products } = useGet<Page<Product>>("/products", { size: 100 });
  const { data: suppliers } = useGet<Page<Supplier>>("/suppliers", { size: 1 });
  const { data: me } = useMe();
  const [editing, setEditing] = useState(false);
  const save = useSend((body: object) => api("/odoo/settings", { method: "PUT", body }), t("Connection saved"));
  const test = useSend(() => api<{ ok: boolean; message: string; version: string | null; protocol: string | null }>("/odoo/test-connection", { method: "POST" }));
  const sync = useSend(() => api<SyncRun>("/odoo/sync", { method: "POST" }), (r) => (r.ok ? t("Synchronisation finished: {0} created, {1} updated", r.created, r.updated) : t("Synchronisation failed, see the history")));
  const push = useSend((id: number) => api<SyncRun>(`/odoo/push/products/${id}`, { method: "POST" }), (r) => r.logs[0]?.message ?? t("Product sent"));
  const s = settings.data;
  const demo = s?.mode === "demo";
  const runs = logs.data && runsOf(logs.data);
  const pulls = (runs ?? []).filter((r) => !r.push && r.mode === s?.mode && r.logs.some((l) => l.model !== "connection"));
  if (settings.isError) return <Card><ErrorState error={settings.error} retry={() => settings.refetch()} /></Card>;
  return (
    <>
      <PageHeader title={t("Odoo integration")} description={t("Odoo runs the company, BeautyOps follows the laboratory and production. This page links the two.")}>
        <Button variant="outline" loading={test.isPending} disabled={!s} onClick={() => test.mutate()}>{t("Test connection")}</Button>
        <Button loading={sync.isPending} disabled={!s} onClick={() => sync.mutate()}><RefreshCw />{demo ? t("Run demo sync") : t("Synchronise now")}</Button>
      </PageHeader>
      {!s ? <Skeleton className="h-60" /> : (
        <div className="space-y-5">
          {demo && <section className="rounded-xl bg-warn-soft px-5 py-4"><h2 className="font-semibold text-warn">{t("DEMO MODE: no Odoo server is connected")}</h2><p className="mt-1 max-w-[80ch]">{t("Synchronisations are simulated with fictional records.")}{" "}{me?.role === "admin" ? t("Switch to Odoo mode in the connection settings to use a real server.") : t("An administrator can connect a real server.")}</p></section>}
          <Bridge settings={s} run={pulls[0]} sent={runs?.find((r) => r.push && !r.failed && r.mode === s.mode)} busy={sync.isPending ? "sync" : push.isPending ? "push" : null} products={products?.total} suppliers={suppliers?.total} />
          <Counted run={pulls[0]} />
          <div className="grid gap-5 lg:grid-cols-2">
            <SendProduct products={products?.items} demo={demo} busy={push.isPending} onSend={(id) => push.mutate(id)} />
            <Card className="flex flex-col">
              <CardHeader title={t("Connection")}><Badge tone={demo ? "warn" : "info"}>{demo ? t("Demo mode") : t("Odoo mode")}</Badge>{me?.role === "admin" && <Button size="sm" variant="outline" onClick={() => setEditing(true)}>{t("Edit")}</Button>}</CardHeader>
              <Facts className="px-5 pb-5" items={[[t("Address"), <span key="a" className="break-all">{s.url || t("Not set")}</span>], [t("Database"), s.database || t("Not set")], [t("User"), s.username || t("Not set")], [t("API key"), s.has_secret ? t("Stored, encrypted") : t("Not set")], [t("Last test"), formatDateTime(s.last_test_at)], [t("Last synchronisation"), formatDateTime(s.last_sync_at)]]} />
              {(test.data || s.last_test_message) && <p role="status" className="mt-auto flex items-center gap-2 border-t border-line px-5 py-3">{(test.data?.ok ?? s.last_test_ok) ? <CircleCheck className="size-4 shrink-0 text-good" /> : <CircleX className="size-4 shrink-0 text-bad" />}{test.data?.message ?? s.last_test_message}</p>}
            </Card>
          </div>
          <History runs={runs} />
          <FormDialog open={editing} onClose={() => setEditing(false)} title={t("Odoo connection")} description={t("The key is encrypted on the server and never sent back to the browser.")} submitLabel={t("Save connection")} schema={schema} defaults={{ mode: s.mode, url: s.url, database: s.database, username: s.username, secret: "" }}
            fields={[{ name: "mode", label: t("Mode"), type: "select", full: true, options: [{ value: "demo", label: t("Demo mode, simulated records") }, { value: "odoo", label: t("Odoo mode, real server") }] }, { name: "url", label: t("Address"), placeholder: "https://company.odoo.com", full: true }, { name: "database", label: t("Database") }, { name: "username", label: t("User") }, { name: "secret", label: t("API key or password"), type: "password", full: true, hint: s.has_secret ? t("Leave empty to keep the stored key") : undefined }]}
            onSubmit={({ secret, ...v }) => save.mutateAsync(secret ? { ...v, secret } : v)} />
        </div>
      )}
    </>
  );
}
