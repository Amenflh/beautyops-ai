"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import type { ToolStep } from "@/components/copilot/answer";
import { streamLines } from "@/services/api";
import type { AIPayload } from "@/types";
import { t } from "@/lib/i18n";

export interface Live { question: string; stage: string; steps: ToolStep[]; partial: AIPayload | null; error: string | null }

/** Sends one question and follows the stream: tools running, first figures, then the final answer. */
export function useCopilot(onConversation: (id: number) => void) {
  const [live, setLive] = useState<Live | null>(null);
  const abort = useRef<AbortController>(null);
  const client = useQueryClient();

  const ask = useCallback(async (message: string, conversation_id: number | null, provider: "auto" | "demo") => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    setLive({ question: message, stage: "selecting", steps: [], partial: null, error: null });
    const update = (change: (l: Live) => Partial<Live>) => setLive((l) => (l ? { ...l, ...change(l) } : l));
    let id = conversation_id;
    let failed = false;
    try {
      await streamLines("/ai/chat/stream", { message, conversation_id, provider }, (event) => {
        if (event.type === "conversation") id = Number(event.id ?? event.conversation_id);
        if (event.type === "status") update(() => ({ stage: String(event.stage) }));
        if (event.type === "tool") {
          const step = { name: String(event.name), done: event.state === "done", ok: event.ok as boolean | undefined, rows: event.rows as number | undefined, ms: event.ms as number | undefined };
          update((l) => ({ steps: [...l.steps.filter((s) => s.name !== step.name), step] }));
        }
        if (event.type === "partial") update(() => ({ partial: event.payload as AIPayload, stage: "writing" }));
        if (event.type === "error") { failed = true; update(() => ({ error: String(event.message ?? event.detail ?? t("The assistant could not answer.")) })); }
      }, controller.signal);
      if (id) {
        await client.invalidateQueries({ queryKey: ["/ai/conversations"] });
        await client.refetchQueries({ queryKey: [`/ai/conversations/${id}`] });
        onConversation(id);
      }
      if (!failed) setLive(null);
    } catch (error) {
      if (controller.signal.aborted) setLive(null);
      else update(() => ({ error: (error as Error).message }));
    }
  }, [client, onConversation]);

  return { live, ask, busy: live !== null && !live.error, stop: () => abort.current?.abort(), clear: () => setLive(null) };
}
