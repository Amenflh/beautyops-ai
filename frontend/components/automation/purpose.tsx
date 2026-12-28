"use client";

import { ArrowRight, CircleHelp } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/overlay";
import { t } from "@/lib/i18n";
import type { AgentKey } from "@/types/planning";
import { AGENTS } from "./agents";

const STEPS = [t("Reads the records"), t("Spots a problem"), t("Prepares the answer"), t("You decide")];

/** Why the agents exist, in one screen: what each of them prevents. */
export function Purpose() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><CircleHelp />{t("What are they for?")}</Button>
      <Dialog open={open} onOpenChange={setOpen} className="max-w-2xl" title={t("What are the agents for?")} description={t("They do the checks a person would do every morning. The decision stays with you.")}>
        <ol className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {STEPS.map((s, i) => <li key={s} className="flex items-center gap-2"><span className={i === 3 ? "rounded-lg bg-emerald px-3 py-1.5 text-white" : "rounded-lg bg-sage px-3 py-1.5 text-emerald-deep"}>{s}</span>{i < 3 && <ArrowRight aria-hidden className="size-4 text-ink-3" />}</li>)}
        </ol>
        <ul className="mt-5 divide-y divide-line-2">
          {(Object.keys(AGENTS) as AgentKey[]).map((key) => {
            const { name, use, icon: Icon } = AGENTS[key];
            return <li key={key} className="flex gap-3.5 py-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sage text-emerald-deep"><Icon className="size-[18px]" strokeWidth={1.8} /></span><div><p className="font-semibold">{name}</p><p className="text-ink-2">{use}</p></div></li>;
          })}
        </ul>
      </Dialog>
    </>
  );
}
