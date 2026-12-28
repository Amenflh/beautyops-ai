"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Pause, Play, StepForward } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Hint } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { api } from "@/services/api";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

/** Shows how fresh the page is. The page re-reads the database every few seconds while it is on. */
export function LiveIndicator({ on, onToggle, updatedAt, fetching }: { on: boolean; onToggle: () => void; updatedAt: number; fetching: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - updatedAt) / 1000));
  return (
    <Hint text={on ? t("Refreshes every 8 seconds. Click to pause.") : t("Paused. Click to resume.")}>
      <button type="button" aria-pressed={on} onClick={onToggle} className="flex h-9 items-center gap-2 rounded-lg px-2.5 text-[13px] text-ink-2 hover:bg-track">
        <span className="relative flex size-2">{on && <span className="absolute inline-flex size-full rounded-full bg-chart-1 opacity-60 motion-safe:animate-ping" />}<span className={cn("relative inline-flex size-2 rounded-full", on ? "bg-chart-1" : "bg-ink-3")} /></span>
        <span className="tabular-nums">{!on ? t("Paused") : fetching || !updatedAt || seconds < 2 ? t("Live") : t("Live, {0} s ago", seconds)}</span>
      </button>
    </Hint>
  );
}

interface Event { message: string; batch_id: number | null }

/** Demo tool: plays the next plausible shop-floor event through the same services as the real screens. */
export function ShiftSimulator({ onEvent }: { onEvent: (batchId: number | null) => void }) {
  const client = useQueryClient();
  const { data: health } = useGet<{ demo_tools: boolean }>("/health");
  const [running, setRunning] = useState(false);
  const [busy, setBusy] = useState(false);

  const play = async () => {
    setBusy(true);
    try {
      const event = await api<Event>("/demo/simulate", { method: "POST" });
      onEvent(event.batch_id);
      toast(event.message, { description: t("Simulated event, saved in the demo database") });
      if (event.batch_id === null) setRunning(false);
      await client.invalidateQueries();
    } catch (error) {
      setRunning(false);
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const tick = useEffectEvent(() => { if (!busy) void play(); });
  useEffect(() => {
    if (!running) return;
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 3500);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [running]);

  if (!health?.demo_tools) return null;
  return (
    <div className="flex items-center gap-1.5">
      <Hint text={t("Plays shop-floor events: steps finished, tests passed, batches released")}><Button variant={running ? "soft" : "outline"} onClick={() => setRunning(!running)}>{running ? <Pause /> : <Play />}{running ? t("Stop simulation") : t("Simulate a shift")}</Button></Hint>
      <Hint text={t("Play one event")}><Button variant="outline" size="icon" aria-label={t("Play one event")} disabled={running || busy} onClick={() => void play()}><StepForward /></Button></Hint>
    </div>
  );
}
