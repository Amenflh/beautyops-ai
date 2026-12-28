"use client";

import { Dialog } from "radix-ui";
import { Suspense, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { Skeleton } from "@/components/ui/primitives";
import { useStored } from "@/hooks/use-stored";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const [stored, setStored] = useStored("beautyops-sidebar", "open");
  const [drawer, setDrawer] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const collapsed = stored === "closed";
  /** The page takes its final width once, then slides into place. Charts and tables are not measured again at every frame. */
  const toggle = () => {
    const el = page.current, before = el?.getBoundingClientRect().left ?? 0;
    flushSync(() => setStored(collapsed ? "open" : "closed"));
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.getAnimations().forEach((a) => a.cancel());
    el.animate([{ transform: `translateX(${before - el.getBoundingClientRect().left}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(0.32, 0.72, 0, 1)" });
  };
  return (
    <div className="flex min-h-dvh overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-pop">{t("Skip to the content")}</a>
      <aside className={cn("no-print sticky top-0 z-40 hidden h-dvh w-16 shrink-0 md:block", !collapsed && "lg:w-62")}>
        <div className={cn("absolute inset-y-0 left-0 w-16 transition-[width] duration-300 ease-slide motion-reduce:transition-none", !collapsed && "lg:w-62")}>
          <Sidebar collapsed={collapsed} onToggle={toggle} />
        </div>
      </aside>
      <Dialog.Root open={drawer} onOpenChange={setDrawer}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-scrim/40 duration-250 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-68 duration-300 ease-slide data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left">
            <Dialog.Title className="sr-only">{t("Menu")}</Dialog.Title>
            <Sidebar collapsed={false} drawer onNavigate={() => setDrawer(false)} />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <div ref={page} className="flex min-w-0 flex-1 flex-col">
        <Topbar onMenu={() => setDrawer(true)} />
        <main id="main" className="print-plain mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 lg:px-8">
          <Suspense fallback={<Skeleton className="h-96" />}>{children}</Suspense>
        </main>
      </div>
    </div>
  );
}
