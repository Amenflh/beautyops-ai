"use client";

import { useReducedMotion } from "motion/react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { api, type Params } from "@/services/api";
import type { User } from "@/types";

const never = () => () => {};
/** False on the server and while the browser takes over its HTML, so both draw the same thing. */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);

/** True when the person asked for less motion. False until hydration, so the server and the browser render the same page. */
export function useStill() {
  const reduced = useReducedMotion();
  return useHydrated() && !!reduced;
}

export function useGet<T>(path: string | null, params?: Params, options: { live?: number | false; keep?: boolean } = {}) {
  const hydrated = useHydrated();
  return useQuery({
    queryKey: hydrated ? [path, params ?? {}] : ["hydrating", path],
    queryFn: ({ signal }) => api<T>(path!, { params, signal }),
    enabled: hydrated && path !== null,
    refetchInterval: options.live || false,
    placeholderData: options.keep === false ? undefined : keepPreviousData,
  });
}

/** Every write refreshes what is on screen: stock, batches, alerts and KPIs depend on each other. */
export function useSend<TBody = void, TResult = unknown>(request: (body: TBody) => Promise<TResult>, success?: string | ((r: TResult) => string)) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: (result) => {
      void client.invalidateQueries();
      if (success) toast.success(typeof success === "string" ? success : success(result));
    },
    onError: (error) => toast.error(error.message),
  });
}

export const useMe = () => useGet<User>("/auth/me");
