"use client";

import { Plus, RotateCcw } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Avatar, Badge, Card, CardHeader, ErrorState, Facts, PageHeader, Select, Skeleton } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet, useMe, useSend } from "@/hooks/use-api";
import { formatDateTime, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { AIStatus, User } from "@/types";
import { t } from "@/lib/i18n";

const passwordSchema = z.object({ current_password: z.string().min(1, t("Enter your current password")), new_password: z.string().min(10, t("At least 10 characters")).max(72), again: z.string() }).refine((v) => v.new_password === v.again, { path: ["again"], message: t("The two passwords differ") });
const userSchema = z.object({ full_name: z.string().trim().min(2, t("Enter a name")), email: z.email(t("Enter a valid email")), job_title: z.string().trim(), role: z.enum(["manager", "admin"]), password: z.string().min(10, t("At least 10 characters")).max(72) });
const resetSchema = z.object({ confirm: z.string().refine((v) => v.trim().toUpperCase() === "RESET", t("Type RESET to confirm")) });

function Users({ me }: { me: User }) {
  const users = useGet<User[]>("/users");
  const [adding, setAdding] = useState(false);
  const create = useSend((body: object) => api("/users", { method: "POST", body }), t("User created"));
  const update = useSend(({ id, ...body }: { id: number; role?: string; is_active?: boolean }) => api(`/users/${id}`, { method: "PATCH", body }), t("User updated"));
  if (users.isError) return <Card><ErrorState error={users.error} /></Card>;
  return (
    <Card>
      <CardHeader title={t("Users")} description={t("Managers run operations. Administrators also manage users and the Odoo connection.")}><Button size="sm" onClick={() => setAdding(true)}><Plus />{t("Add a user")}</Button></CardHeader>
      <DataTable rows={users.data} rowKey={(u) => u.id} columns={[
        { key: "n", header: t("User"), cell: (u) => <span className="flex items-center gap-3"><Avatar name={u.full_name} /><span><span className="block font-medium">{u.full_name}</span><span className="text-[13px] text-ink-3">{u.email}</span></span></span> },
        { key: "j", header: t("Position"), cell: (u) => u.job_title || "–" }, { key: "l", header: t("Last login"), cell: (u) => formatDateTime(u.last_login_at) },
        { key: "r", header: t("Role"), cell: (u) => u.id === me.id ? <Badge tone="info">{label(u.role)}</Badge> : <Select aria-label={t("Role of {0}", u.full_name)} className="h-8 w-auto text-[13px]" value={u.role} onChange={(e) => update.mutate({ id: u.id, role: e.target.value })}><option value="manager">{t("Manager")}</option><option value="admin">{t("Admin")}</option></Select> },
        { key: "a", header: t("Access"), cell: (u) => u.id === me.id ? <span className="text-ink-3">{t("Your account")}</span> : <Button size="sm" variant="outline" onClick={() => update.mutate({ id: u.id, is_active: !u.is_active })}>{u.is_active ? t("Disable") : t("Enable")}</Button> },
      ]} />
      <FormDialog open={adding} onClose={() => setAdding(false)} title={t("Add a user")} submitLabel={t("Create user")} schema={userSchema} defaults={{ full_name: "", email: "", job_title: "", role: "manager", password: "" }} fields={[{ name: "full_name", label: t("Full name") }, { name: "email", label: t("Email"), type: "email" }, { name: "job_title", label: t("Position") }, { name: "role", label: t("Role"), type: "select", options: [{ value: "manager", label: t("Manager") }, { value: "admin", label: t("Admin") }] }, { name: "password", label: t("First password"), type: "password", full: true, hint: t("At least 10 characters") }]} onSubmit={(v) => create.mutateAsync(v)} />
    </Card>
  );
}

export default function SettingsPage() {
  const { data: me } = useMe();
  const { data: ai } = useGet<AIStatus>("/ai/status");
  const { data: health } = useGet<{ demo_tools: boolean }>("/health");
  const [dialog, setDialog] = useState<"password" | "reset" | null>(null);
  const password = useSend((body: object) => api("/auth/password", { method: "POST", body }), t("Password changed"));
  const reset = useSend(() => api("/demo/reset", { method: "POST" }), t("Demo data restored"));
  if (!me) return <Skeleton className="h-96" />;
  return (
    <>
      <PageHeader title={t("Settings")} />
      <div className="space-y-5">
        <div className="grid gap-5 lg:grid-cols-2">
          <Card><CardHeader title={t("Your account")}><Button size="sm" variant="outline" onClick={() => setDialog("password")}>{t("Change password")}</Button></CardHeader><Facts className="px-5 pb-5" items={[[t("Name"), me.full_name], [t("Position"), me.job_title || null], [t("Email"), me.email], [t("Role"), label(me.role)]]} /></Card>
          <Card><CardHeader title={t("AI provider")} description={t("Set on the server with AI_PROVIDER and OLLAMA_MODEL")} />{ai ? <Facts className="px-5 pb-5" items={[[t("Active now"), ai.provider === "ollama" ? t("Ollama, on your server") : t("Demo provider, no AI model")], [t("Configured model"), ai.configured_model], [t("Access"), t("Read-only")], [t("Functions"), t("{0} approved", ai.tools.length)]]} /> : <Skeleton className="mx-5 mb-5 h-24" />}</Card>
        </div>
        {me.role === "admin" && <Users me={me} />}
        {me.role === "admin" && health?.demo_tools && <Card><CardHeader title={t("Demo data")} description={t("Deletes everything in this demo database and restores the original fictional records, with dates around today.")}><Button size="sm" variant="outline" onClick={() => setDialog("reset")}><RotateCcw />{t("Restore demo data")}</Button></CardHeader></Card>}
      </div>
      <FormDialog open={dialog === "password"} onClose={() => setDialog(null)} title={t("Change your password")} submitLabel={t("Change password")} schema={passwordSchema} defaults={{ current_password: "", new_password: "", again: "" }} fields={[{ name: "current_password", label: t("Current password"), type: "password", full: true }, { name: "new_password", label: t("New password"), type: "password", hint: t("At least 10 characters") }, { name: "again", label: t("New password again"), type: "password" }]} onSubmit={({ current_password, new_password }) => password.mutateAsync({ current_password, new_password })} />
      <FormDialog open={dialog === "reset"} onClose={() => setDialog(null)} title={t("Restore the demo data?")} description={t("Every change made since the last restore is lost.")} submitLabel={t("Restore demo data")} danger schema={resetSchema} defaults={{ confirm: "" }} fields={[{ name: "confirm", label: t("Type RESET to confirm"), full: true }]} onSubmit={() => reset.mutateAsync()} />
    </>
  );
}
