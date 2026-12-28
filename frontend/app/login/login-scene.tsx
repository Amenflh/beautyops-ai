"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { t } from "@/lib/i18n";

export function LoginScene() {
  return (
    <section className="hidden flex-col justify-between gap-8 p-10 pb-26 text-white lg:flex">
      <div className="flex items-center gap-3"><Logo className="size-9" /><span className="text-lg font-semibold">{t("BeautyOps AI")}</span></div>
      <div>
        <p className="max-w-2xl text-[clamp(2.25rem,3.4vw,3.25rem)] leading-[1.06] font-semibold tracking-tight text-balance">{t("Intelligent Operations. Smarter Beauty Manufacturing.")}</p>
        <p className="mt-4 max-w-[52ch] text-[17px] leading-relaxed text-[#e3e8ee]">{t("Weighing, mixing, quality check, filling and release, traced from supplier lot to finished batch.")}</p>
        <Link href="/presentation" className="mt-6 inline-flex h-11 items-center gap-2 rounded-lg bg-white px-5 font-medium text-[#111827] transition-colors hover:bg-[#ddebe5] focus-visible:outline-white">{t("Discover the project")}<ArrowRight className="size-4" /></Link>
      </div>
    </section>
  );
}
