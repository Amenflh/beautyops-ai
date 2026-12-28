import Link from "next/link";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold">{t("This page does not exist")}</h1>
        <Link href="/dashboard" className="mt-3 inline-block font-medium text-emerald hover:underline">{t("Back to the dashboard")}</Link>
      </div>
    </main>
  );
}
