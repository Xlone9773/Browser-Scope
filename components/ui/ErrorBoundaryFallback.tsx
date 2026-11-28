import React from "react";
import {
  AlertTriangle,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Copy,
  BookOpen,
  Bug,
  Trash2,
  Home,
  Monitor,
  X,
  Check,
} from "lucide-react";
import {
  ErrorBoundaryTranslations,
  ErrorBoundaryVariant,
  ErrorCopyStatus,
  MAX_AUTO_RETRY_HINT_THRESHOLD,
} from "../../utils/errorBoundary";

export interface ErrorBoundaryFallbackProps {
  variant: ErrorBoundaryVariant;
  componentName?: string;
  error: Error | null;
  componentStack?: string | null;
  occurredAt: string;
  retryCount: number;
  analysisMessage: string;
  showDetails: boolean;
  copyStatus: ErrorCopyStatus;
  confirmingClearCache: boolean;
  isClearingCache: boolean;
  translations: ErrorBoundaryTranslations;
  onRetry: () => void;
  onToggleDetails: () => void;
  onCopy: () => void;
  onRequestClearCache: () => void;
  onConfirmClearCache: () => void;
  onCancelClearCache: () => void;
  onHome: () => void;
  onReload: () => void;
  onClosePanel?: () => void;
}

export const ErrorBoundaryFallback: React.FC<ErrorBoundaryFallbackProps> = ({
  variant,
  componentName,
  error,
  componentStack,
  occurredAt,
  retryCount,
  analysisMessage,
  showDetails,
  copyStatus,
  confirmingClearCache,
  isClearingCache,
  translations: t,
  onRetry,
  onToggleDetails,
  onCopy,
  onRequestClearCache,
  onConfirmClearCache,
  onCancelClearCache,
  onHome,
  onReload,
  onClosePanel,
}) => {
  const displayComponentName = componentName || t.unknown_component;
  const reachedRetryThreshold = retryCount >= MAX_AUTO_RETRY_HINT_THRESHOLD;
  const currentUrl =
    typeof window !== "undefined" ? window.location.href : "";
  const currentUa =
    typeof navigator !== "undefined" ? navigator.userAgent : "";

  const renderCopyLabel = () => {
    if (copyStatus === "copied") return t.copied;
    if (copyStatus === "failed") return t.copy_failed;
    return t.copy_error_details;
  };

  const renderStackDetails = () => {
    if (!showDetails) return null;
    return (
      <div className="mt-3 bg-slate-50 dark:bg-slate-900 rounded-xl p-4 overflow-x-auto text-xs text-slate-700 dark:text-slate-300 font-mono text-left w-full border border-slate-200 dark:border-slate-700">
        <div className="text-slate-600 dark:text-slate-400 mb-2 border-b border-slate-200 dark:border-slate-700 pb-2 flex items-center gap-1.5 font-semibold font-sans">
          <Monitor size={14} />
          <span>{t.context_metadata}</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-5 bg-white dark:bg-slate-800/80 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.time}
            </span>
            <span className="text-slate-800 dark:text-slate-200 tabular-nums select-all">
              {occurredAt}
            </span>
          </div>
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.url}
            </span>
            <span className="text-slate-800 dark:text-slate-200 break-all select-all">
              {currentUrl}
            </span>
          </div>
          <div className="col-span-1 md:col-span-2 flex flex-col gap-0.5">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.user_agent}
            </span>
            <span className="text-slate-600 dark:text-slate-300 break-words select-all">
              {currentUa}
            </span>
          </div>
        </div>

        <div className="text-slate-600 dark:text-slate-400 mb-2 border-b border-slate-200 dark:border-slate-700 pb-2 flex items-center gap-1.5 font-semibold font-sans">
          <Bug size={14} />
          <span>{t.error_stack}</span>
        </div>
        <div className="whitespace-pre-wrap break-all mb-5 bg-white dark:bg-slate-800/80 p-3 rounded-lg border border-slate-200 dark:border-slate-700">
          {error?.stack
            ? error.stack.split("\n").map((line, i) => {
                if (line.trim().startsWith("at ")) {
                  const match = line.match(
                    /(at\s+)([A-Za-z0-9_$.<>]+)(\s+\(?)/,
                  );
                  if (match) {
                    return (
                      <div
                        key={i}
                        className="text-slate-700 dark:text-slate-300"
                      >
                        <span className="text-slate-500 dark:text-slate-500">
                          {match[1]}
                        </span>
                        <span className="text-emerald-700 dark:text-amber-300 font-semibold">
                          {match[2]}
                        </span>
                        <span>{line.substring(match[0].length - 1)}</span>
                      </div>
                    );
                  }
                  return (
                    <div
                      key={i}
                      className="text-slate-700 dark:text-slate-300"
                    >
                      {line}
                    </div>
                  );
                }
                return (
                  <div
                    key={i}
                    className="text-red-700 dark:text-red-300 font-semibold"
                  >
                    {line}
                  </div>
                );
              })
            : t.no_stack_trace}
        </div>

        <div className="text-slate-600 dark:text-slate-400 mb-2 border-b border-slate-200 dark:border-slate-700 pb-2 flex items-center gap-1.5 font-semibold font-sans">
          <AlertTriangle size={14} />
          <span>{t.component_stack}</span>
        </div>
        <div className="whitespace-pre-wrap break-all bg-white dark:bg-slate-800/80 p-3 rounded-lg border border-slate-200 dark:border-slate-700 text-amber-700 dark:text-amber-300">
          {componentStack
            ? componentStack.split("\n").map((line, i) => {
                if (!line.trim()) return null;
                const isCurrent =
                  Boolean(componentName) && line.includes(componentName || "");
                return (
                  <div
                    key={i}
                    className={`py-0.5 ${
                      isCurrent
                        ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-semibold px-2 rounded my-0.5 border border-indigo-200 dark:border-indigo-800/60"
                        : ""
                    }`}
                  >
                    {line}
                  </div>
                );
              })
            : t.no_component_stack}
        </div>
      </div>
    );
  };

  if (variant === "card") {
    return (
      <div
        role="alert"
        data-error-variant="card"
        className="bg-white dark:bg-slate-800 rounded-xl border border-red-200 dark:border-red-900/60 shadow-sm p-5 flex flex-col justify-between gap-4 text-left"
      >
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <div className="p-2 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/50 rounded-lg text-red-600 dark:text-red-400 shrink-0">
              <AlertTriangle size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {t.card_title}
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                <span>{displayComponentName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{occurredAt}</span>
                {retryCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {t.retrying_count} {retryCount}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {t.card_message}
          </p>

          <p className="text-xs font-mono text-red-700 dark:text-red-300 bg-red-50/70 dark:bg-red-950/30 border border-red-200/80 dark:border-red-900/40 rounded-lg px-3 py-2 break-words">
            {error?.message || t.message}
          </p>

          {reachedRetryThreshold && (
            <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-lg px-3 py-2">
              {t.retry_limit_hint}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw size={14} />
            <span>{t.retry}</span>
          </button>

          {reachedRetryThreshold && (
            <button
              type="button"
              onClick={onReload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw size={14} />
              <span>{t.reload_page}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDetails}
            aria-expanded={showDetails}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
          >
            {showDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>{showDetails ? t.hide_stack_trace : t.show_stack_trace}</span>
          </button>
        </div>

        {renderStackDetails()}
      </div>
    );
  }

  const isPanel = variant === "panel";
  const wrapperClass = isPanel
    ? "fixed inset-0 z-[120] bg-slate-900/55 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-center overflow-y-auto"
    : "fixed inset-0 z-[9999] bg-slate-900/60 backdrop-blur-sm p-4 md:p-8 flex items-start justify-center overflow-y-auto";

  const containerClass = isPanel
    ? "p-6 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl flex flex-col text-left shadow-2xl w-full max-w-2xl font-sans relative my-auto"
    : "p-6 bg-white dark:bg-slate-800 border border-red-200 dark:border-red-900/60 rounded-2xl flex flex-col text-left shadow-2xl w-full max-w-4xl font-sans relative mt-8 md:mt-16";

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      data-error-variant={variant}
      className={wrapperClass}
      onClick={isPanel && onClosePanel ? onClosePanel : undefined}
    >
      <div
        className={containerClass}
        onClick={(e) => {
          e.stopPropagation();
        }}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="p-2.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/50 rounded-xl text-red-600 dark:text-red-400 shrink-0">
              <AlertTriangle size={22} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {isPanel ? t.panel_title : t.title}{" "}
                <span className="text-slate-500 dark:text-slate-400 font-normal text-sm">
                  {t.component_in} {displayComponentName}
                </span>
              </h3>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 mt-1">
                <span className="font-mono tabular-nums">{occurredAt}</span>
                {retryCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {t.retrying_count} {retryCount}
                    </span>
                  </>
                )}
              </div>
              <p className="text-sm text-red-700 dark:text-red-300 font-medium mt-2 break-words">
                {error?.message || t.message}
              </p>
            </div>
          </div>

          {isPanel && onClosePanel && (
            <button
              type="button"
              onClick={onClosePanel}
              aria-label={t.close_panel}
              className="p-2 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition-colors shrink-0 cursor-pointer"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="mb-4 bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/40 rounded-xl p-3.5 text-sm text-amber-900 dark:text-amber-200 flex gap-2.5 items-start">
          <BookOpen size={16} className="shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
          <div className="min-w-0">
            <span className="font-semibold block mb-0.5">
              {t.preliminary_analysis}
            </span>
            <p className="leading-relaxed">{analysisMessage}</p>
          </div>
        </div>

        {reachedRetryThreshold && (
          <div className="mb-4 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/50 rounded-xl p-3 text-xs font-medium text-red-800 dark:text-red-300">
            {t.retry_limit_hint}
          </div>
        )}

        <div className="flex items-center gap-2.5 flex-wrap mb-2">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw size={15} />
            <span>{t.retry}</span>
          </button>

          {isPanel && onClosePanel && (
            <button
              type="button"
              onClick={onClosePanel}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white rounded-lg text-sm font-medium transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X size={15} />
              <span>{t.close_panel}</span>
            </button>
          )}

          {!isPanel && (
            <button
              type="button"
              onClick={onHome}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Home size={15} />
              <span>{t.home}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onReload}
            className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw size={15} />
            <span>{t.reload_page}</span>
          </button>

          {!confirmingClearCache && (
            <button
              type="button"
              onClick={onRequestClearCache}
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-sm font-medium transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 size={15} />
              <span>{t.clear_cache}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleDetails}
            aria-expanded={showDetails}
            className="inline-flex items-center gap-2 px-3 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-700/70 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showDetails ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            <span>{showDetails ? t.hide_stack_trace : t.show_stack_trace}</span>
          </button>

          {showDetails && (
            <button
              type="button"
              onClick={onCopy}
              className="inline-flex items-center gap-2 px-3 py-2 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto"
            >
              {copyStatus === "copied" ? (
                <Check size={15} className="text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Copy
                  size={15}
                  className={
                    copyStatus === "failed"
                      ? "text-red-600 dark:text-red-400"
                      : undefined
                  }
                />
              )}
              <span>{renderCopyLabel()}</span>
            </button>
          )}
        </div>

        {confirmingClearCache && (
          <div
            role="region"
            aria-label={t.clear_cache}
            className="mt-2 mb-2 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800/60 flex flex-wrap items-center justify-between gap-3"
          >
            <p className="text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
              {t.confirm_clear_cache}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isClearingCache}
                onClick={onConfirmClearCache}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Trash2 size={14} />
                <span>{t.confirm_clear_action}</span>
              </button>
              <button
                type="button"
                disabled={isClearingCache}
                onClick={onCancelClearCache}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer"
              >
                <span>{t.cancel_action}</span>
              </button>
            </div>
          </div>
        )}

        {renderStackDetails()}
      </div>
    </div>
  );
};
