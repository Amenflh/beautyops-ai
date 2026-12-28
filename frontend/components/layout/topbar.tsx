"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { DropdownMenu, Popover } from "radix-ui";
import { Bell, ChevronRight, LogOut, Menu, Settings } from "lucide-react";
import { Avatar, Badge, EmptyState } from "@/components/ui/primitives";
import { useGet, useMe } from "@/hooks/use-api";
import { useStored } from "@/hooks/use-stored";
import { NAV } from "@/lib/nav";
import { cn, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { Dashboard } from "@/types";
import { LangSwitch } from "./lang-switch";
import { GlobalSearch } from "./search";
import { ThemeSwitch } from "./theme-switch";
import { t } from "@/lib/i18n";

function Breadcrumbs() {
  const pathname = usePathname();
  const group = NAV.find((g) => g.items.some((i) => pathname.startsWith(i.href)));
  const item = group?.items.find((i) => pathname.startsWith(i.href));
  if (!group || !item) return null;
  const nested = pathname !== item.href;
  return (
    <nav aria-label={t("Breadcrumb")} className="hidden min-w-0 items-center gap-1.5 text-[13px] text-ink-3 md:flex">
      <span>{group.group}</span><ChevronRight className="size-3.5" />
      {nested ? <><Link href={item.href} className="hover:text-ink">{item.label}</Link><ChevronRight className="size-3.5" /><span className="text-ink">{t("Details")}</span></> : <span className="text-ink" aria-current="page">{item.label}</span>}
    </nav>
  );
}

function Notifications() {
  const { data } = useGet<Dashboard>("/dashboard/overview", undefined, { live: 30_000 });
  const [read, setRead] = useStored("beautyops-read-alerts", "");
  const risks = data?.risks ?? [];
  const seen = new Set(read.split("|"));
  const unread = risks.filter((r) => !seen.has(r.title)).length;
  return (
    <Popover.Root onOpenChange={(open) => !open && setRead(risks.map((r) => r.title).join("|"))}>
      <Popover.Trigger aria-label={t("Notifications, {0} unread", unread)} className="relative grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-track">
        <Bell className="size-[18px]" />
        {unread > 0 && <span className="absolute top-0.5 right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-bad px-1 text-[10px] font-semibold text-white tabular-nums">{unread}</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="end" sideOffset={8} className="z-50 w-[min(400px,calc(100vw-24px))] overflow-hidden rounded-xl border border-line bg-surface shadow-pop animate-in fade-in-0">
          <p className="border-b border-line px-4 py-3 font-semibold">{t("Alerts")}</p>
          <ul className="thin-scroll max-h-96 overflow-y-auto">
            {risks.map((r) => (
              <li key={r.title} className="border-b border-line-2 last:border-0">
                <Popover.Close asChild>
                  <Link href={r.evidence[0]?.href ?? "/dashboard"} className="flex gap-3 px-4 py-3 hover:bg-sage-soft/60">
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", seen.has(r.title) ? "bg-line" : r.severity === "critical" ? "bg-bad" : "bg-caution")} />
                    <span className="min-w-0"><span className="block font-medium">{r.title}</span><span className="block text-[13px] text-ink-3">{r.impact}</span></span>
                  </Link>
                </Popover.Close>
              </li>
            ))}
            {data && !risks.length && <li><EmptyState title={t("No open alert")} /></li>}
          </ul>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function UserMenu() {
  const { data: me } = useMe();
  const logout = async () => {
    await api("/auth/logout", { method: "POST" });
    // A full page load: nothing of this session stays in the memory of the page.
    location.replace("/login");
  };
  if (!me) return <span className="size-8 animate-pulse rounded-full bg-track" />;
  const item = "flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 outline-none data-[highlighted]:bg-sage-soft [&_svg]:size-4 [&_svg]:text-ink-3";
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label={t("User menu")} className="rounded-full"><Avatar name={me.full_name} className="size-8 text-xs" /></DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={8} className="z-50 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-pop animate-in fade-in-0">
          <div className="border-b border-line px-2.5 pt-1.5 pb-3">
            <p className="font-medium">{me.full_name}</p>
            <p className="truncate text-[13px] text-ink-3">{me.email}</p>
            <Badge className="mt-2" tone="info">{label(me.role)}</Badge>
          </div>
          <div className="px-2.5 pt-3 sm:hidden"><LangSwitch /></div>
          <DropdownMenu.Item asChild className={cn(item, "mt-1.5")}><Link href="/settings"><Settings />{t("Settings")}</Link></DropdownMenu.Item>
          <DropdownMenu.Item onSelect={() => void logout()} className={item}><LogOut />{t("Log out")}</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function Topbar({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-canvas/85 px-4 backdrop-blur lg:px-8">
      <button type="button" aria-label={t("Open the menu")} onClick={onMenu} className="grid size-9 place-items-center rounded-lg hover:bg-track md:hidden"><Menu className="size-5" /></button>
      <Breadcrumbs />
      <div className="ml-auto flex items-center gap-2">
        <Badge tone="warn" className="hidden sm:inline-flex">{t("Fictional demo data")}</Badge>
        <GlobalSearch />
        <span className="hidden sm:block"><LangSwitch /></span>
        <ThemeSwitch />
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}
