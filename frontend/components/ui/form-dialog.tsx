"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type DefaultValues, type FieldValues, type Path, type Resolver } from "react-hook-form";
import { z } from "zod";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { Dialog } from "./overlay";
import { Input, Select, Textarea } from "./primitives";
import { t } from "@/lib/i18n";

export interface FieldDef {
  name: string; label: string; type?: "text" | "number" | "date" | "email" | "password" | "textarea" | "select" | "checkbox";
  options?: { value: string | number; label: string }[]; hint?: React.ReactNode; placeholder?: string; full?: boolean; disabled?: boolean;
}

/** An empty input means "not given", not zero. */
export const optionalNumber = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number(t("Enter a number")).optional());
export const numberField = (min = 0, message = t("Enter a number")) =>
  z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number(message).min(min, t("Minimum {0}", min)));
export const optionalText = z.string().trim().optional().transform((v) => v || undefined);

interface Props<V extends FieldValues> {
  open: boolean; onClose: () => void; title: string; description?: string; submitLabel: string; schema: z.ZodType<V>; fields: FieldDef[];
  defaults: Record<string, unknown>; onSubmit: (values: V) => Promise<unknown>; danger?: boolean; children?: React.ReactNode;
}

export function FormDialog<V extends FieldValues>(props: Props<V>) {
  return (
    <Dialog open={props.open} onOpenChange={(o) => !o && props.onClose()} title={props.title} description={props.description}>
      {props.open && <FormBody {...props} />}
    </Dialog>
  );
}

function FormBody<V extends FieldValues>({ onClose, submitLabel, schema, fields, defaults, onSubmit, danger, children }: Props<V>) {
  const { register, handleSubmit, formState } = useForm<V>({ resolver: zodResolver(schema as never) as unknown as Resolver<V>, defaultValues: defaults as DefaultValues<V> });
  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values);
      onClose();
    } catch {
      /* the mutation already shows the message, and the form stays open */
    }
  });
  return (
    <form onSubmit={submit} noValidate>
      {children}
      <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
        {fields.map((f) => {
          const error = formState.errors[f.name]?.message as string | undefined;
          const id = `field-${f.name}`;
          const common = { id, disabled: f.disabled, "aria-invalid": Boolean(error), "aria-describedby": error || f.hint ? `${id}-note` : undefined, ...register(f.name as Path<V>) };
          if (f.type === "checkbox")
            return (
              <label key={f.name} className="col-span-full flex items-center gap-2.5">
                <input type="checkbox" className="size-4 accent-emerald" {...common} />{f.label}
              </label>
            );
          return (
            <div key={f.name} className={cn("min-w-0", (f.full || f.type === "textarea") && "sm:col-span-2")}>
              <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">{f.label}</label>
              {f.type === "textarea" ? <Textarea placeholder={f.placeholder} {...common} />
                : f.type === "select" ? <Select {...common}>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
                : <Input type={f.type ?? "text"} step={f.type === "number" ? "any" : undefined} placeholder={f.placeholder} autoComplete={f.type === "password" ? "new-password" : "off"} {...common} />}
              {(error || f.hint) && <p id={`${id}-note`} className={cn("mt-1 text-xs", error ? "text-bad" : "text-ink-3")}>{error ?? f.hint}</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>{t("Cancel")}</Button>
        <Button type="submit" variant={danger ? "danger" : "primary"} loading={formState.isSubmitting}>{submitLabel}</Button>
      </div>
    </form>
  );
}
