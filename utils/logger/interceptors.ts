import { loadVConsole, VConsoleStore } from "./vconsole";
import { loadEruda, ErudaStore } from "./eruda";
import { isIgnoredGlobalError } from "../errorBoundary";

const CONSOLE_INTERCEPTED_FLAG = Symbol.for("browserscope.console.error.intercepted");

type TaggedConsoleError = ((...data: unknown[]) => void) & {
  [CONSOLE_INTERCEPTED_FLAG]?: boolean;
};

export function isConsoleErrorIntercepted(): boolean {
  if (typeof console === "undefined") return false;
  return Boolean((console.error as TaggedConsoleError)[CONSOLE_INTERCEPTED_FLAG]);
}

export interface LoggerStoreInterface extends VConsoleStore, ErudaStore {
  activeConsole: "none" | "vconsole" | "eruda";
  isLoggingEnabled: boolean;
  addConsole(type: "output" | "error" | "warn" | "info" | "input", content: string): void;
  addLog(type: string, detail: string): void;
}

export function setupInterceptors(loggerStore: LoggerStoreInterface) {
  if (typeof window === "undefined") return;
  if (loggerStore.activeConsole === "vconsole") {
    loadVConsole(loggerStore);
  } else if (loggerStore.activeConsole === "eruda") {
    loadEruda(loggerStore);
  }

  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;
  const originalInfo = console.info;

  const serializeArgs = (args: unknown[]) =>
    args
      .map((a) => {
        try {
          return typeof a === "object" && a !== null ? JSON.stringify(a) : String(a);
        } catch {
          return String(a);
        }
      })
      .join(" ");

  console.log = function (...args) {
    if (loggerStore.isLoggingEnabled)
      loggerStore.addConsole("output", serializeArgs(args));
    originalLog.apply(console, args);
  };
  const interceptedError: TaggedConsoleError = function (...args) {
    if (loggerStore.isLoggingEnabled)
      loggerStore.addConsole("error", serializeArgs(args));
    originalError.apply(console, args);
  };
  interceptedError[CONSOLE_INTERCEPTED_FLAG] = true;
  console.error = interceptedError;
  console.warn = function (...args) {
    if (loggerStore.isLoggingEnabled)
      loggerStore.addConsole("warn", serializeArgs(args));
    originalWarn.apply(console, args);
  };
  console.info = function (...args) {
    if (loggerStore.isLoggingEnabled)
      loggerStore.addConsole("info", serializeArgs(args));
    originalInfo.apply(console, args);
  };

  const handleResize = () =>
    loggerStore.addLog("resize", `${window.innerWidth}x${window.innerHeight}`);
  const handleVisibility = () =>
    loggerStore.addLog("visibilitychange", document.visibilityState);
  const handleOnline = () => loggerStore.addLog("network", "online");
  const handleOffline = () => loggerStore.addLog("network", "offline");
  const handleFocus = () => loggerStore.addLog("window", "focus");
  const handleBlur = () => loggerStore.addLog("window", "blur");
  window.addEventListener("resize", handleResize);
  document.addEventListener("visibilitychange", handleVisibility);
  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  window.addEventListener("focus", handleFocus);
  window.addEventListener("blur", handleBlur);

  window.addEventListener("error", (e) => {
    const msg = e.message || (e.error instanceof Error ? e.error.message : "");
    if (isIgnoredGlobalError(msg)) return;
    loggerStore.addConsole(
      "error",
      `[Uncaught Error] ${e.message}\n${e.error?.stack ?? ""}`,
    );
  });
  window.addEventListener("unhandledrejection", (e) => {
    const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
    if (isIgnoredGlobalError(msg)) return;
    loggerStore.addConsole(
      "error",
      `[Unhandled Promise Rejection] ${msg}`,
    );
  });
}
