"use client";

import { Download, FileText, Upload } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { useSend } from "@/hooks/use-api";
import { formatDate, formatSize } from "@/lib/utils";
import { api } from "@/services/api";
import type { Doc } from "@/types";
import { t } from "@/lib/i18n";

export function Documents({ docs, parent }: { docs: Doc[]; parent: { product_id: number } | { batch_id: number } }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useSend((file: File) => {
    const form = new FormData();
    form.set("file", file);
    form.set("title", file.name.replace(/\.[^.]+$/, "").slice(0, 200).padEnd(2, "_"));
    for (const [key, value] of Object.entries(parent)) form.set(key, String(value));
    return api("/documents", { method: "POST", body: form });
  }, t("Document added"));
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <input ref={input} type="file" className="sr-only" tabIndex={-1} aria-label={t("Choose a document")} accept=".pdf,.txt,.csv,.png,.jpg,.jpeg" onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); e.target.value = ""; }} />
        <Button variant="outline" size="sm" loading={upload.isPending} onClick={() => input.current?.click()}><Upload />{t("Add a document")}</Button>
      </div>
      {docs.length ? (
        <ul className="divide-y divide-line">
          {docs.map((d) => (
            <li key={d.id} className="flex items-center gap-3 py-3">
              <FileText className="size-5 shrink-0 text-ink-3" strokeWidth={1.6} />
              <span className="min-w-0 flex-1"><span className="block truncate font-medium">{d.title}</span><span className="text-[13px] text-ink-3">{t(d.doc_type)}, {formatSize(d.size_bytes)}, {formatDate(d.created_at)}{d.uploaded_by && `, ${d.uploaded_by.full_name}`}</span></span>
              <Button asChild variant="ghost" size="sm"><a href={`/api/documents/${d.id}`} download={d.file_name}><Download />{t("Download")}</a></Button>
            </li>
          ))}
        </ul>
      ) : <EmptyState icon={FileText} title={t("No document yet")}>{t("PDF, text, CSV or image, up to 5 MB.")}</EmptyState>}
    </div>
  );
}
