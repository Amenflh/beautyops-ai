"use client";

import { Eye, EyeOff } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { z } from "zod";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { useHydrated } from "@/hooks/use-api";
import { api } from "@/services/api";
import { t } from "@/lib/i18n";

const schema = z.object({ email: z.email(t("Enter a valid email address")), password: z.string().min(1, t("Enter your password")) });
const DEMO = [{ email: "manager@beautyops.demo", label: t("Production manager") }, { email: "admin@beautyops.demo", label: t("Administrator") }];
const PUBLIC_DEMO = process.env.NEXT_PUBLIC_DEMO === "1";
type Errors = { email?: string; password?: string; root?: string };

export function LoginForm() {
  const next = useSearchParams().get("next");
  const form = useRef<HTMLFormElement>(null);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const ready = useHydrated(); // before that, a click would send the form without this code
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    // Read what the fields really contain: a password manager can fill them without telling React.
    const data = new FormData(event.currentTarget);
    const parsed = schema.safeParse({ email: String(data.get("email") ?? "").trim(), password: String(data.get("password") ?? "") });
    if (!parsed.success) {
      const found = z.flattenError(parsed.error).fieldErrors;
      setErrors({ email: found.email?.[0], password: found.password?.[0] });
      form.current?.querySelector<HTMLInputElement>(found.email ? "#email" : "#password")?.focus();
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await api("/auth/login", { method: "POST", body: parsed.data });
      // A full page load on purpose: nothing remembered before the login (a redirect, an older version of the site) can send the user back here.
      location.replace(next && /^\/(?![/\\])/.test(next) ? next : "/dashboard");
    } catch (error) {
      setErrors({ root: error instanceof TypeError ? t("The server is not available. Check that the API is running.") : (error as Error).message });
      setBusy(false);
    }
  };
  const choose = (email: string) => {
    const fields = form.current!.elements;
    (fields.namedItem("email") as HTMLInputElement).value = email;
    (fields.namedItem("password") as HTMLInputElement).focus();
    setErrors({});
  };
  return (
    <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-8 shadow-pop">
      <div className="mb-10 flex items-center gap-3 lg:hidden"><Logo /><span className="text-[17px] font-semibold">{t("BeautyOps AI")}</span></div>
      <h1 className="text-[28px] font-semibold">{t("Log in")}</h1>
      <p className="mt-1 text-ink-2">{t("Use your company account to continue.")}</p>
      {PUBLIC_DEMO && (
        <div className="mt-8 border-b border-line pb-8">
          {/* eslint-disable-next-line @next/next/no-location-assign-relative-destination -- an API address, not a page */}
          <Button size="lg" className="w-full" onClick={() => location.assign("/api/auth/demo")}>{t("Open the demo without an account")}</Button>
          <p className="mt-2.5 text-[13px] text-ink-3">{t("The company and its data are fictional. They are restored every night.")}</p>
        </div>
      )}
      <form ref={form} method="post" onSubmit={submit} noValidate className="mt-8 space-y-4">
        <div>
          <label htmlFor="email" className="mb-1.5 block text-[13px] font-medium">{t("Email")}</label>
          <Input id="email" name="email" type="email" autoComplete="username" className="h-11" aria-invalid={!!errors.email} />
          {errors.email && <p className="mt-1 text-xs text-bad">{errors.email}</p>}
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-[13px] font-medium">{t("Password")}</label>
          <div className="relative">
            <Input id="password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" className="h-11 pr-11" aria-invalid={!!errors.password} />
            <button type="button" aria-label={visible ? t("Hide the password") : t("Show the password")} onClick={() => setVisible(!visible)} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-ink-3 hover:text-ink">
              {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-bad">{errors.password}</p>}
        </div>
        {errors.root && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2.5 text-[13px] text-bad">{errors.root}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={!ready} loading={busy}>{t("Log in")}</Button>
      </form>
      {!PUBLIC_DEMO && <div className="mt-8 border-t border-line pt-5 text-[13px] text-ink-3">
        <p>{t("Trying the demo? Choose a role, then enter the demo password.")}</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {DEMO.map((d) => <Button key={d.email} variant="outline" size="sm" onClick={() => choose(d.email)}>{d.label}</Button>)}
        </div>
      </div>}
    </div>
  );
}
