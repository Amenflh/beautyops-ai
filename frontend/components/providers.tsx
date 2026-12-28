"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { Tooltip } from "radix-ui";
import { useEffect, useState } from "react";
import { Toaster } from "sonner";
import { useHydrated } from "@/hooks/use-api";
import { DEFAULT_LANG, type Lang } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import { ApiError } from "@/services/api";

export function Providers({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  // The server only draws the default language, so another one waits for the browser.
  const ready = useHydrated() || lang === DEFAULT_LANG;
  const theme = useTheme();
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 5_000, retry: (count, error) => count < 3 && !(error instanceof ApiError && error.status < 500) } },
      }),
  );
  // One listener for every card: the light on its edge follows the pointer.
  useEffect(() => {
    const follow = (e: PointerEvent) => {
      const card = (e.target as Element | null)?.closest?.<HTMLElement>(".glow");
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--glow-x", `${e.clientX - box.left}px`);
      card.style.setProperty("--glow-y", `${e.clientY - box.top}px`);
    };
    addEventListener("pointermove", follow, { passive: true });
    return () => removeEventListener("pointermove", follow);
  }, []);
  return (
    <QueryClientProvider client={client}>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delayDuration={200}>{ready && children}</Tooltip.Provider>
      </MotionConfig>
      <Toaster theme={theme} position="bottom-right" toastOptions={{ classNames: { toast: "!rounded-xl !border-line !shadow-pop !font-sans" } }} />
    </QueryClientProvider>
  );
}
