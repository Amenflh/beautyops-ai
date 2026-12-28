"use client";

import { Tooltip } from "radix-ui";
import { ChevronLeft, ChevronRight, CircleAlert, Inbox, Search, type LucideIcon } from "lucide-react";
import { cn, initials, label, toneOf } from "@/lib/utils";
import type { Tone } from "@/types";
import { Button } from "./button";
import { t } from "@/lib/i18n";


const BADGE: Record<Tone, string> = {
  neutral: "bg-track text-ink-2", good: "bg-good-soft text-good", warn: "bg-warn-soft text-warn", bad: "bg-bad-soft text-bad", info: "bg-info-soft text-info",
};

export function Badge({ tone = "neutral", dot, className, children }: { tone?: Tone; dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", BADGE[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export const StatusBadge = ({ status, className }: { status: string; className?: string }) => (
  <Badge tone={toneOf(status)} dot className={className}>{label(status)}</Badge>
);

export function Card({ className, ...props }: React.ComponentProps<"section">) {
  return <section className={cn("glow relative min-w-0 rounded-xl border border-line bg-surface", className)} {...props} />;
}

export function CardHeader({ title, description, children, className }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-4 pb-3", className)}>
      <div className="min-w-0 flex-1 basis-44">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}
      </div>
      {children && <div className="flex items-center gap-1.5">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, description, children }: { title: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-tight font-semibold">{title}</h1>
        {description && <div className="mt-1 max-w-[70ch] text-ink-2">{description}</div>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cn("animate-pulse rounded-lg bg-track", className)} />;

export function EmptyState({ icon: Icon = Inbox, title, children, className }: { icon?: LucideIcon; title: string; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <Icon className="mb-3 size-6 text-ink-3" strokeWidth={1.5} />
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[13px] text-ink-3">{children}</div>}
    </div>
  );
}

export function ErrorState({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <CircleAlert className="mb-3 size-6 text-bad" strokeWidth={1.5} />
      <p className="font-medium">{t("This could not be loaded")}</p>
      <p className="mt-1 max-w-sm text-[13px] text-ink-3">{error.message}</p>
      {retry && <Button variant="outline" size="sm" className="mt-4" onClick={retry}>{t("Try again")}</Button>}
    </div>
  );
}

/** Without a text, only the children are drawn. The tree stays the same, so their transitions are not lost. */
export function Hint({ text, side, children }: { text: React.ReactNode; side?: "right"; children: React.ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      {text && <Tooltip.Portal>
        <Tooltip.Content side={side} sideOffset={6} className="z-[70] max-w-xs rounded-lg bg-tip px-2.5 py-1.5 text-xs text-white shadow-pop animate-in fade-in-0">
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>}
    </Tooltip.Root>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return <span className={cn("inline-grid size-7 shrink-0 place-items-center rounded-full bg-sage text-[11px] font-semibold text-emerald-deep", className)}>{initials(name)}</span>;
}

export const inputClass =
  "h-9 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-sm text-ink shadow-card placeholder:text-ink-3 hover:border-edge focus-visible:border-emerald focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-emerald/25 aria-invalid:border-bad disabled:bg-canvas disabled:text-ink-3";
export const Input = ({ className, ...props }: React.ComponentProps<"input">) => <input className={cn(inputClass, className)} {...props} />;
export const Textarea = ({ className, ...props }: React.ComponentProps<"textarea">) => <textarea className={cn(inputClass, "h-auto min-h-20 py-2", className)} {...props} />;
export const Select = ({ className, ...props }: React.ComponentProps<"select">) => (
  <select
    className={cn(inputClass, "select-chevron appearance-none pr-8", className)}
    {...props}
  />
);

export function SearchInput({ value, onChange, placeholder, className }: { value: string; onChange: (v: string) => void; placeholder: string; className?: string }) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
      <Input type="search" aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="pl-9" />
    </div>
  );
}

export function Segmented<T extends string>({ value, onChange, options, label: name, className }: {
  value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; label: string; className?: string;
}) {
  return (
    <div role="group" aria-label={name} className={cn("inline-flex max-w-full overflow-x-auto rounded-lg border border-line bg-surface p-0.5 shadow-card", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={cn("h-7.5 shrink-0 rounded-md px-3 text-[13px] whitespace-nowrap font-medium text-ink-2 transition-colors hover:text-ink", value === o.value && "bg-sage text-emerald-deep hover:text-emerald-deep")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Pagination({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (p: number) => void }) {
  if (total <= size) return null;
  const pages = Math.ceil(total / size);
  return (
    <nav aria-label={t("Pagination")} className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-ink-3">
      <span className="tabular-nums">{(page - 1) * size + 1}–{Math.min(page * size, total)}{" "}{t("of")}{" "}{total}</span>
      <div className="flex gap-1.5">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("Previous page")}><ChevronLeft /></Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("Next page")}><ChevronRight /></Button>
      </div>
    </nav>
  );
}

export const Code = ({ children, className }: { children: React.ReactNode; className?: string }) => <span className={cn("font-medium whitespace-nowrap tabular-nums", className)}>{children}</span>;

export function Facts({ items, className }: { items: [string, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-4", className)}>
      {items.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-[13px] text-ink-3">{name}</dt>
          <dd className="mt-0.5 font-medium break-words">{value ?? "–"}</dd>
        </div>
      ))}
    </dl>
  );
}
