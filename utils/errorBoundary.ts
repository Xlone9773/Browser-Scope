import { activeTranslations, en } from "./i18n";

export type ErrorBoundaryVariant = "fullscreen" | "panel" | "card";
export type ErrorCopyStatus = "idle" | "copied" | "failed";

export type ErrorBoundaryTranslations = typeof en.common.error_boundary;

export interface AsyncErrorEventDetail {
  message: string;
  source: "error" | "unhandledrejection";
  timestamp: string;
}

export const ASYNC_ERROR_EVENT = "browserscope:async-error";
export const MAX_AUTO_RETRY_HINT_THRESHOLD = 2;

const IGNORED_ERROR_PATTERNS = [
  "vconsole",
  "websocket closed without opened",
  "script error",
  "resizeobserver loop",
  "transition was skipped",
] as const;

export function getErrorBoundaryTranslations(): ErrorBoundaryTranslations {
  return activeTranslations?.common?.error_boundary || en.common.error_boundary;
}

export function isIgnoredGlobalError(message: string): boolean {
  const normalized = message.trim().toLowerCase();
  if (!normalized) return false;
  return IGNORED_ERROR_PATTERNS.some((pattern) => normalized.includes(pattern));
}

export function normalizeThrownError(
  reason: unknown,
  fallbackMessage = "Unknown error",
): Error {
  if (reason instanceof Error) {
    return reason;
  }
  if (
    typeof reason === "object" &&
    reason !== null &&
    "message" in reason &&
    typeof (reason as { message: unknown }).message === "string"
  ) {
    const err = new Error(
      (reason as { message: string }).message || fallbackMessage,
    );
    if (
      "stack" in reason &&
      typeof (reason as { stack: unknown }).stack === "string"
    ) {
      err.stack = (reason as { stack: string }).stack;
    }
    return err;
  }
  if (typeof reason === "string") {
    return new Error(reason || fallbackMessage);
  }
  if (reason === undefined || reason === null) {
    return new Error(fallbackMessage);
  }
  try {
    return new Error(JSON.stringify(reason));
  } catch {
    return new Error(String(reason) || fallbackMessage);
  }
}

export function classifyErrorAnalysis(
  error: Error | null,
  t: ErrorBoundaryTranslations,
): string {
  if (!error) return t.analysis_no_error;
  const msg = (error.message || "").toLowerCase();
  const name = (error.name || "").toLowerCase();

  if (
    name === "chunkloaderror" ||
    msg.includes("loading chunk") ||
    msg.includes("chunkloaderror") ||
    msg.includes("failed to fetch dynamically imported module") ||
    msg.includes("importing a module script failed") ||
    msg.includes("error loading dynamically imported module")
  ) {
    return t.analysis_chunk_load;
  }

  if (
    msg.includes("invalid hook call") ||
    msg.includes("reading 'usestate'") ||
    msg.includes("reading 'useeffect'") ||
    msg.includes("reading 'useref'") ||
    msg.includes("reading 'usecontext'") ||
    msg.includes("rendered more hooks") ||
    msg.includes("rendered fewer hooks")
  ) {
    return t.analysis_invalid_hook;
  }

  if (
    msg.includes("cannot read properties of undefined") ||
    msg.includes("cannot read properties of null") ||
    msg.includes("cannot read property") ||
    msg.includes("null is not an object") ||
    msg.includes("undefined is not an object")
  ) {
    return t.analysis_null_reference;
  }

  if (msg.includes("is not a function")) {
    return t.analysis_function_call;
  }

  if (
    msg.includes("network") ||
    msg.includes("fetch") ||
    msg.includes("err_internet_disconnected")
  ) {
    return t.analysis_network;
  }

  if (
    msg.includes("unexpected token") ||
    msg.includes("json") ||
    msg.includes("unexpected end of")
  ) {
    return t.analysis_json;
  }

  return t.analysis_unexpected;
}

export interface ErrorReportParams {
  timestamp: string;
  url: string;
  userAgent: string;
  componentName: string;
  error: Error | null;
  componentStack?: string | null;
}

export function formatErrorReport({
  timestamp,
  url,
  userAgent,
  componentName,
  error,
  componentStack,
}: ErrorReportParams): string {
  return `--- Context Metadata ---
Time: ${timestamp}
URL: ${url}
User Agent: ${userAgent}

--- Error Details ---
Component: ${componentName}
Error: ${error?.message ?? ""}

--- Error Stack ---
${error?.stack ?? ""}

--- Component Stack ---
${componentStack ?? ""}`;
}

export function haveResetKeysChanged(
  prevKeys?: readonly unknown[],
  nextKeys?: readonly unknown[],
): boolean {
  if (prevKeys === nextKeys) return false;
  if (!prevKeys || !nextKeys) return Boolean(prevKeys || nextKeys);
  if (prevKeys.length !== nextKeys.length) return true;
  for (let i = 0; i < prevKeys.length; i += 1) {
    if (!Object.is(prevKeys[i], nextKeys[i])) {
      return true;
    }
  }
  return false;
}

export async function clearAllAppCaches(): Promise<void> {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.clear();
    }
  } catch {
    /* ignore restricted storage */
  }

  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.clear();
    }
  } catch {
    /* ignore restricted storage */
  }

  try {
    if (typeof window !== "undefined" && "caches" in window && window.caches) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    /* ignore restricted cache storage */
  }

  try {
    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      navigator.serviceWorker &&
      typeof navigator.serviceWorker.getRegistrations === "function"
    ) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    }
  } catch {
    /* ignore restricted service worker */
  }
}

export function createAsyncErrorThrottler(windowMs = 5000) {
  const lastSeenBySignature = new Map<string, number>();

  return {
    shouldNotify(signature: string, now = Date.now()): boolean {
      const key = signature.trim().toLowerCase() || "unknown";
      const prev = lastSeenBySignature.get(key);
      if (prev !== undefined && now - prev < windowMs) {
        return false;
      }
      lastSeenBySignature.set(key, now);
      if (lastSeenBySignature.size > 50) {
        for (const [entryKey, ts] of lastSeenBySignature.entries()) {
          if (now - ts >= windowMs) {
            lastSeenBySignature.delete(entryKey);
          }
        }
      }
      return true;
    },
    reset(): void {
      lastSeenBySignature.clear();
    },
  };
}

export function dispatchAsyncErrorNotice(detail: AsyncErrorEventDetail): void {
  if (typeof window === "undefined" || typeof CustomEvent === "undefined") {
    return;
  }
  window.dispatchEvent(
    new CustomEvent<AsyncErrorEventDetail>(ASYNC_ERROR_EVENT, { detail }),
  );
}
