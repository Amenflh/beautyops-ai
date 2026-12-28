import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Providers } from "@/components/providers";
import { DEFAULT_LANG, LANG_COOKIE } from "@/lib/i18n";
import { THEME_COOKIE } from "@/lib/theme-cookie";
import "./globals.css";

const DESCRIPTION = { fr: "Les opérations d'un laboratoire cosmétique, de la matière première au flacon.", en: "The operations of a cosmetics laboratory, from raw material to bottle." };
const readLang = async () => ((await cookies()).get(LANG_COOKIE)?.value === "en" ? "en" : DEFAULT_LANG);

export async function generateMetadata(): Promise<Metadata> {
  return { title: "BeautyOps AI", description: DESCRIPTION[await readLang()] };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await readLang();
  const theme = (await cookies()).get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
  return (
    <html lang={lang} data-theme={theme}>
      <body>
        <Providers lang={lang}>{children}</Providers>
      </body>
    </html>
  );
}
