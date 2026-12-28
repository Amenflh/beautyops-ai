import { t } from "@/lib/i18n";
export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export type Params = Record<string, string | number | boolean | null | undefined>;

export function withParams(path: string, params?: Params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
  const text = query.toString();
  return `/api${path}${text ? `?${text}` : ""}`;
}

/** Turns FastAPI errors (text or validation list) into one readable sentence. */
async function readError(response: Response) {
  try {
    const { detail } = await response.json();
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length) {
      const { loc, msg } = detail[0];
      const field = Array.isArray(loc) ? loc.slice(1).filter((p: unknown) => typeof p === "string").join(" ") : "";
      return `${field ? `${field.replaceAll("_", " ")}: ` : ""}${String(msg).replace("Value error, ", "")}`;
    }
  } catch {
    /* not JSON */
  }
  return response.status >= 500 ? t("The server is not available. Check that the API is running.") : t("Request failed ({0}).", response.status);
}

async function check(response: Response) {
  if (response.ok) return response;
  const message = await readError(response);
  if (response.status === 401 && !location.pathname.startsWith("/login")) {
    await fetch("/api/auth/logout", { method: "POST" });
    // A full reload on purpose: it drops every cached record of the expired session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    location.assign(`${process.env.NEXT_PUBLIC_DEMO === "1" ? "/api/auth/demo" : "/login"}?next=${encodeURIComponent(location.pathname + location.search)}`);
  }
  throw new ApiError(message, response.status);
}

export async function api<T>(path: string, options: { method?: string; params?: Params; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const form = options.body instanceof FormData;
  const response = await check(
    await fetch(withParams(path, options.params), {
      method: options.method ?? "GET",
      signal: options.signal,
      headers: options.body && !form ? { "Content-Type": "application/json" } : undefined,
      body: form ? (options.body as FormData) : options.body ? JSON.stringify(options.body) : undefined,
    }),
  );
  return response.status === 204 ? (undefined as T) : response.json();
}

/** Reads a stream of JSON lines. */
export async function streamLines(path: string, body: unknown, onEvent: (event: Record<string, unknown>) => void, signal?: AbortSignal) {
  const response = await check(
    await fetch(`/api${path}`, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  );
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    buffer += value ?? "";
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line));
    if (done) break;
  }
}
