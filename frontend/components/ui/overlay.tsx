"use client";

import { Dialog as D, Tabs as T } from "radix-ui";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";


interface OverlayProps {
  open: boolean; onOpenChange: (open: boolean) => void; title: React.ReactNode; description?: React.ReactNode;
  children: React.ReactNode; footer?: React.ReactNode; className?: string;
}

const Backdrop = () => <D.Overlay className="fixed inset-0 z-50 bg-scrim/35 backdrop-blur-[2px] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0" />;

function Frame({ title, description, children, footer }: Pick<OverlayProps, "title" | "description" | "children" | "footer">) {
  return (
    <>
      <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
        <div className="min-w-0">
          <D.Title className="text-[17px] font-semibold">{title}</D.Title>
          <D.Description className={cn("mt-0.5 text-[13px] text-ink-3", !description && "sr-only")}>{description ?? t("Details")}</D.Description>
        </div>
        <D.Close aria-label={t("Close")} className="-mr-2 grid size-8 shrink-0 place-items-center rounded-lg text-ink-3 hover:bg-track hover:text-ink"><X className="size-4" /></D.Close>
      </div>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {footer && <div className="flex justify-end gap-2 border-t border-line bg-canvas/60 px-6 py-3.5">{footer}</div>}
    </>
  );
}

/** A form opens on its first field, not on the close button. */
function focusFirstField(event: Event) {
  const field = (event.currentTarget as HTMLElement).querySelector<HTMLElement>("form :is(input, select, textarea):not([type=hidden], :disabled)");
  if (!field) return;
  event.preventDefault();
  field.focus();
}

export function Dialog({ open, onOpenChange, className, ...frame }: OverlayProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <Backdrop />
        <D.Content onOpenAutoFocus={focusFirstField} className={cn("fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] max-w-xl -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl bg-surface shadow-pop duration-150 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.98]", className)}>
          <Frame {...frame} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Sheet({ open, onOpenChange, className, ...frame }: OverlayProps) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <Backdrop />
        <D.Content className={cn("fixed inset-y-0 right-0 z-50 flex w-full max-w-2xl flex-col bg-surface shadow-pop duration-250 data-[state=closed]:animate-out data-[state=closed]:slide-out-to-right data-[state=open]:animate-in data-[state=open]:slide-in-from-right", className)}>
          <Frame {...frame} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export function Tabs({ value, onChange, tabs, children }: { value: string; onChange: (v: string) => void; tabs: { value: string; label: string; count?: number }[]; children: React.ReactNode }) {
  return (
    <T.Root value={value} onValueChange={onChange}>
      <T.List className="thin-scroll no-print mb-5 flex gap-6 overflow-x-auto overflow-y-hidden border-b border-line">
        {tabs.map((t) => (
          <T.Trigger key={t.value} value={t.value} className="flex items-center gap-2 border-b-2 border-transparent pt-1 pb-2.5 font-medium whitespace-nowrap text-ink-3 hover:text-ink data-[state=active]:border-emerald data-[state=active]:text-ink">
            {t.label}
            {t.count !== undefined && <span className="rounded-full bg-track px-1.5 text-xs text-ink-2 tabular-nums">{t.count}</span>}
          </T.Trigger>
        ))}
      </T.List>
      {children}
    </T.Root>
  );
}
export const TabPanel = (props: React.ComponentProps<typeof T.Content>) => <T.Content tabIndex={-1} {...props} />;
