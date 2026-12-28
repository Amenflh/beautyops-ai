"use client";

import { ArrowUp, History, MessageSquarePlus, ShieldCheck, Square, Trash2 } from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { Answer, Progress, toolLabel } from "@/components/copilot/answer";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/overlay";
import { Badge, Card, ErrorState, Segmented, Skeleton } from "@/components/ui/primitives";
import { useGet, useSend } from "@/hooks/use-api";
import { useCopilot } from "@/hooks/use-copilot";
import { useStored } from "@/hooks/use-stored";
import { useUrlState } from "@/hooks/use-url-state";
import { cn, timeAgo } from "@/lib/utils";
import { api } from "@/services/api";
import type { AIMessage, AIStatus, Conversation } from "@/types";
import { lang as uiLang, t } from "@/lib/i18n";


function Conversations({ current, onOpen }: { current: number | null; onOpen: (id: number | null) => void }) {
  const { data } = useGet<Conversation[]>("/ai/conversations");
  const remove = useSend((id: number) => api(`/ai/conversations/${id}`, { method: "DELETE" }), t("Conversation deleted"));
  return (
    <ul className="space-y-0.5">
      {data?.map((c) => (
        <li key={c.id} className={cn("group flex items-center rounded-lg hover:bg-track", current === c.id && "bg-sage hover:bg-sage")}>
          <button type="button" aria-current={current === c.id ? "true" : undefined} onClick={() => onOpen(c.id)} className="min-w-0 flex-1 px-3 py-2 text-left"><span className="block truncate text-[13px] font-medium">{c.title}</span><span className="text-xs text-ink-3">{timeAgo(c.updated_at)}</span></button>
          <button type="button" aria-label={t("Delete {0}", c.title)} onClick={() => remove.mutate(c.id, { onSuccess: () => { if (current === c.id) onOpen(null); } })} className="mr-1 grid size-8 place-items-center rounded-md text-ink-3 opacity-0 group-hover:opacity-100 hover:text-bad focus-visible:opacity-100"><Trash2 className="size-4" /></button>
        </li>
      ))}
      {data && !data.length && <li className="px-3 py-2 text-[13px] text-ink-3">{process.env.NEXT_PUBLIC_DEMO === "1" ? t("In the online demo, questions are not listed: visitors share one account.") : t("Your questions will be kept here.")}</li>}
    </ul>
  );
}

export default function CopilotPage() {
  const url = useUrlState();
  const id = Number(url.get("c")) || null;
  const { set } = url;
  const { data: status } = useGet<AIStatus>("/ai/status");
  const conversation = useGet<{ messages: AIMessage[] }>(id ? `/ai/conversations/${id}` : null, undefined, { keep: false });
  const [provider, setProvider] = useStored("beautyops-provider", "auto");
  const [lang, setLang] = useStored("beautyops-copilot-lang", uiLang);
  const [text, setText] = useState("");
  const [history, setHistory] = useState(false);
  const { live, ask, busy, stop, clear } = useCopilot(useCallback((c: number) => set({ c, q: null }), [set]));
  const latest = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const mode = provider === "demo" ? "demo" : "auto";
  const send = (question: string) => {
    const q = question.trim();
    if (q.length < 2 || busy) return;
    setText("");
    void ask(q, id, mode);
  };
  // A question can arrive from another page through ?q=.
  const incoming = url.get("q");
  const sendIncoming = useEffectEvent((q: string) => { set({ q: null, c: null }); void ask(q, null, mode); });
  const last = useRef("");
  useEffect(() => { if (incoming && last.current !== incoming) { last.current = incoming; sendIncoming(incoming); } }, [incoming]);

  const messages = conversation.data?.messages ?? [];
  // The latest question stays at the top, so its answer is read from the start.
  const asked = live?.question ?? messages.findLast((m) => m.role === "user")?.id;
  useEffect(() => { if (asked) latest.current?.scrollIntoView({ block: "start" }); }, [asked]);
  const open = (c: number | null) => { clear(); set({ c, q: null }); setHistory(false); box.current?.focus(); };
  const ai = status?.provider === "ollama" && mode === "auto";
  const empty = !id && !live;
  return (
    <div className="print-plain grid h-[calc(100dvh-7rem)] gap-6 xl:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="no-print hidden min-h-0 flex-col xl:flex">
        <Button variant="outline" className="mb-3 w-full" onClick={() => open(null)}><MessageSquarePlus />{t("New question")}</Button>
        <div className="thin-scroll min-h-0 flex-1 overflow-y-auto"><Conversations current={id} onOpen={open} /></div>
      </aside>
      <Card className="print-plain flex min-h-0 flex-col overflow-hidden">
        <div className="no-print flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
          <h1 className="text-[17px] font-semibold">{t("AI Copilot")}</h1>
          {status && <Badge tone={ai ? "good" : "neutral"} dot>{ai ? t("Ollama, {0}", status.model) : t("Demo provider, no AI model")}</Badge>}
          <span className="hidden items-center gap-1.5 text-[13px] text-ink-3 md:flex"><ShieldCheck className="size-4" />{t("Read-only")}</span>
          <span className="ml-auto flex items-center gap-2">
            <Segmented label={t("Provider")} value={mode} onChange={setProvider} options={[{ value: "auto", label: t("AI model") }, { value: "demo", label: t("Demo") }]} />
            <Button variant="ghost" size="icon" className="xl:hidden" aria-label={t("Past questions")} onClick={() => setHistory(true)}><History /></Button>
          </span>
        </div>
        <div className="print-plain thin-scroll min-h-0 flex-1 overflow-y-auto px-5 py-6">
          <div className="mx-auto max-w-4xl">
            {empty && status && (
              <div>
                <h2 className="text-[26px] leading-tight font-semibold">{t("What do you want to know about operations?")}</h2>
                <p className="mt-2 max-w-[62ch] text-ink-2">{t("The copilot reads stock, batches, inspections and deliveries, then links every figure to its record. It cannot change anything.")}</p>
                <div className="mt-6 mb-2 flex items-center justify-between"><h3 className="font-semibold">{t("Try one of these")}</h3><Segmented label={t("Language")} value={lang === "fr" ? "fr" : "en"} onChange={setLang} options={[{ value: "en", label: t("English") }, { value: "fr", label: t("Français") }]} /></div>
                <ul className="grid gap-2 md:grid-cols-2">{status.suggestions[lang === "fr" ? "fr" : "en"].map((q) => <li key={q}><button type="button" onClick={() => send(q)} className="h-full w-full rounded-xl border border-line px-4 py-3 text-left hover:border-emerald hover:bg-sage-soft">{q}</button></li>)}</ul>
                <details className="mt-6 text-[13px] text-ink-2"><summary className="cursor-pointer font-medium">{t("What it can read (")}{status.tools.length}{" "}{t("functions)")}</summary><ul className="mt-2 grid gap-x-6 gap-y-1.5 md:grid-cols-2">{status.tools.map((t) => <li key={t.name}><span className="font-medium text-ink">{toolLabel(t.name)}.</span> {t.description}</li>)}</ul></details>
              </div>
            )}
            {id && conversation.isError && !live && <ErrorState error={conversation.error} />}
            {id && conversation.isPending && !live && <div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /></div>}
            <div className={cn("space-y-8", (id || live) && "min-h-full pb-[30vh]")}>
              {messages.map((m) => m.role === "user" ? <Question key={m.id} text={m.content} ref={!live && m.id === asked ? latest : undefined} /> : <div key={m.id}>{m.payload ? <Answer payload={m.payload} onAsk={busy ? undefined : send} /> : <p>{m.content}</p>}</div>)}
              {live && <><Question text={live.question} ref={latest} /><div className="space-y-4"><Progress steps={live.steps} stage={live.stage} />{live.partial && !live.error && <Answer payload={live.partial} pending />}{live.error && <div role="alert" className="rounded-xl bg-bad-soft px-5 py-4 text-bad">{live.error}<div className="mt-3"><Button size="sm" variant="outline" onClick={() => void ask(live.question, id, mode)}>{t("Ask again")}</Button></div></div>}</div></>}
            </div>
          </div>
        </div>
        <form className="no-print border-t border-line p-4" onSubmit={(e) => { e.preventDefault(); send(text); }}>
          <div className="mx-auto flex max-w-4xl items-end gap-2 rounded-2xl border border-line bg-surface p-2 focus-within:border-emerald focus-within:ring-2 focus-within:ring-emerald/15">
            <textarea ref={box} aria-label={t("Your question")} rows={1} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} placeholder={t("Ask about stock, batches, quality or suppliers, in English or French")} className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-2.5 py-2 outline-none placeholder:text-ink-3" />
            {busy ? <Button size="icon" variant="outline" aria-label={t("Stop")} onClick={stop}><Square /></Button> : <Button type="submit" size="icon" aria-label={t("Send")} disabled={text.trim().length < 2}><ArrowUp /></Button>}
          </div>
        </form>
      </Card>
      <Sheet open={history} onOpenChange={setHistory} title={t("Past questions")} className="max-w-sm"><Button variant="outline" className="mb-3 w-full" onClick={() => open(null)}><MessageSquarePlus />{t("New question")}</Button><Conversations current={id} onOpen={open} /></Sheet>
    </div>
  );
}

const Question = ({ text, ref }: { text: string; ref?: React.Ref<HTMLDivElement> }) => <div ref={ref} className="flex scroll-mt-4 justify-end"><h2 className="max-w-[80%] rounded-2xl rounded-br-md bg-tip px-4 py-2.5 text-[15px] font-normal tracking-normal text-white">{text}</h2></div>;
