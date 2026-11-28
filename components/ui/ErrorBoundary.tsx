import React, { Component, ErrorInfo, ReactNode } from "react";
import { loggerStore } from "../../utils/loggerStore";
import { isConsoleErrorIntercepted } from "../../utils/logger/interceptors";
import {
  ErrorBoundaryVariant,
  ErrorCopyStatus,
  classifyErrorAnalysis,
  clearAllAppCaches,
  createAsyncErrorThrottler,
  dispatchAsyncErrorNotice,
  formatErrorReport,
  getErrorBoundaryTranslations,
  haveResetKeysChanged,
  isIgnoredGlobalError,
  normalizeThrownError,
} from "../../utils/errorBoundary";
import { ErrorBoundaryFallback } from "./ErrorBoundaryFallback";

export interface ErrorFallbackRenderProps {
  error: Error | null;
  errorInfo: ErrorInfo | null;
  componentName?: string;
  occurredAt: string;
  retryCount: number;
  resetError: () => void;
  closePanel?: () => void;
}

interface Props {
  children: ReactNode;
  fallback?: ReactNode | ((props: ErrorFallbackRenderProps) => ReactNode);
  name?: string;
  variant?: ErrorBoundaryVariant;
  resetKeys?: readonly unknown[];
  onReset?: () => void;
  onClose?: () => void;
  onAsyncError?: (error: Error, source: "error" | "unhandledrejection") => void;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  occurredAt: string;
  retryCount: number;
  showDetails: boolean;
  copyStatus: ErrorCopyStatus;
  confirmingClearCache: boolean;
  isClearingCache: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    occurredAt: "",
    retryCount: 0,
    showDetails: false,
    copyStatus: "idle",
    confirmingClearCache: false,
    isClearingCache: false,
  };

  private copyResetTimer: ReturnType<typeof setTimeout> | null = null;
  private isUnmounted = false;
  private asyncErrorThrottler = createAsyncErrorThrottler(5000);

  private reportAsyncRuntimeError(
    err: Error,
    source: "error" | "unhandledrejection",
  ) {
    if (isIgnoredGlobalError(err.message)) {
      return;
    }

    if (!this.asyncErrorThrottler.shouldNotify(err.message)) {
      return;
    }

    dispatchAsyncErrorNotice({
      message: err.message,
      source,
      timestamp: new Date().toISOString(),
    });
    this.props.onAsyncError?.(err, source);
  }

  private handleGlobalError = (event: ErrorEvent) => {
    if (this.props.name !== "RootApp") return;
    const rawMsg =
      event.message || (event.error instanceof Error ? event.error.message : "");
    if (isIgnoredGlobalError(rawMsg)) return;
    const err = normalizeThrownError(
      event.error ?? event.message,
      "Unknown global error",
    );
    this.reportAsyncRuntimeError(err, "error");
  };

  private handleGlobalPromise = (event: PromiseRejectionEvent) => {
    if (this.props.name !== "RootApp") return;
    const err = normalizeThrownError(
      event.reason,
      "Unhandled promise rejection",
    );
    if (isIgnoredGlobalError(err.message)) return;
    this.reportAsyncRuntimeError(err, "unhandledrejection");
  };

  public componentDidMount() {
    this.isUnmounted = false;
    if (this.props.name === "RootApp") {
      window.addEventListener("error", this.handleGlobalError);
      window.addEventListener("unhandledrejection", this.handleGlobalPromise);
    }
  }

  public componentDidUpdate(prevProps: Props) {
    if (
      this.state.hasError &&
      haveResetKeysChanged(prevProps.resetKeys, this.props.resetKeys)
    ) {
      this.clearTimers();
      this.setState({
        hasError: false,
        error: null,
        errorInfo: null,
        occurredAt: "",
        retryCount: 0,
        showDetails: false,
        copyStatus: "idle",
        confirmingClearCache: false,
        isClearingCache: false,
      });
    }
  }

  public componentWillUnmount() {
    this.isUnmounted = true;
    this.clearTimers();
    if (this.props.name === "RootApp") {
      window.removeEventListener("error", this.handleGlobalError);
      window.removeEventListener("unhandledrejection", this.handleGlobalPromise);
    }
  }

  private clearTimers() {
    if (this.copyResetTimer !== null) {
      clearTimeout(this.copyResetTimer);
      this.copyResetTimer = null;
    }
  }

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return {
      hasError: true,
      error,
      occurredAt: new Date().toISOString(),
      confirmingClearCache: false,
      isClearingCache: false,
      copyStatus: "idle",
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    this.setState({ errorInfo });
    const errorMsg = `Uncaught error in component [${this.props.name}]: ${error.message}\n${errorInfo.componentStack}`;
    const alreadyIntercepted = isConsoleErrorIntercepted();
    console.error(errorMsg);
    // Only write directly if console.error is not currently wrapped by logger interceptors
    if (!alreadyIntercepted) {
      loggerStore.addConsole("error", errorMsg);
    }
  }

  public handleRetry = () => {
    this.clearTimers();
    this.props.onReset?.();
    this.setState((prev) => ({
      hasError: false,
      error: null,
      errorInfo: null,
      occurredAt: "",
      retryCount: prev.retryCount + 1,
      showDetails: false,
      copyStatus: "idle",
      confirmingClearCache: false,
      isClearingCache: false,
    }));
  };

  public handleCopy = async (): Promise<void> => {
    const { error, errorInfo, occurredAt } = this.state;
    const text = formatErrorReport({
      timestamp: occurredAt || new Date().toISOString(),
      url: typeof window !== "undefined" ? window.location.href : "",
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
      componentName: this.props.name || "Unknown",
      error,
      componentStack: errorInfo?.componentStack,
    });

    this.clearTimers();

    try {
      if (
        typeof navigator === "undefined" ||
        !navigator.clipboard ||
        typeof navigator.clipboard.writeText !== "function"
      ) {
        throw new Error("Clipboard API unavailable");
      }
      await navigator.clipboard.writeText(text);
      if (!this.isUnmounted) {
        this.setState({ copyStatus: "copied" });
      }
    } catch {
      if (!this.isUnmounted) {
        this.setState({ copyStatus: "failed" });
      }
    }

    if (!this.isUnmounted) {
      this.copyResetTimer = setTimeout(() => {
        if (!this.isUnmounted) {
          this.setState({ copyStatus: "idle" });
        }
        this.copyResetTimer = null;
      }, 2000);
    }
  };

  public handleRequestClearCache = () => {
    this.setState({ confirmingClearCache: true });
  };

  public handleCancelClearCache = () => {
    this.setState({ confirmingClearCache: false });
  };

  public handleConfirmClearCache = async (): Promise<void> => {
    this.setState({ isClearingCache: true });
    await clearAllAppCaches();
    this.handleReload();
  };

  public handleHome = () => {
    this.clearTimers();
    window.dispatchEvent(new Event("close-all-modals"));
    this.props.onReset?.();
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      occurredAt: "",
      retryCount: 0,
      showDetails: false,
      copyStatus: "idle",
      confirmingClearCache: false,
      isClearingCache: false,
    });
  };

  public handleClosePanel = () => {
    this.clearTimers();
    this.props.onClose?.();
    this.setState({
      hasError: false,
      error: null,
      errorInfo: null,
      occurredAt: "",
      retryCount: 0,
      showDetails: false,
      copyStatus: "idle",
      confirmingClearCache: false,
      isClearingCache: false,
    });
  };

  public handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        if (typeof this.props.fallback === "function") {
          return this.props.fallback({
            error: this.state.error,
            errorInfo: this.state.errorInfo,
            componentName: this.props.name,
            occurredAt: this.state.occurredAt,
            retryCount: this.state.retryCount,
            resetError: this.handleRetry,
            closePanel: this.props.onClose ? this.handleClosePanel : undefined,
          });
        }
        return this.props.fallback;
      }

      const translations = getErrorBoundaryTranslations();
      const analysisMessage = classifyErrorAnalysis(
        this.state.error,
        translations,
      );

      return (
        <ErrorBoundaryFallback
          variant={this.props.variant ?? "fullscreen"}
          componentName={this.props.name}
          error={this.state.error}
          componentStack={this.state.errorInfo?.componentStack}
          occurredAt={this.state.occurredAt}
          retryCount={this.state.retryCount}
          analysisMessage={analysisMessage}
          showDetails={this.state.showDetails}
          copyStatus={this.state.copyStatus}
          confirmingClearCache={this.state.confirmingClearCache}
          isClearingCache={this.state.isClearingCache}
          translations={translations}
          onRetry={this.handleRetry}
          onToggleDetails={() =>
            this.setState((s) => ({ showDetails: !s.showDetails }))
          }
          onCopy={() => {
            void this.handleCopy();
          }}
          onRequestClearCache={this.handleRequestClearCache}
          onConfirmClearCache={() => {
            void this.handleConfirmClearCache();
          }}
          onCancelClearCache={this.handleCancelClearCache}
          onHome={this.handleHome}
          onReload={this.handleReload}
          onClosePanel={
            this.props.onClose ? this.handleClosePanel : undefined
          }
        />
      );
    }

    return (
      <React.Fragment key={this.state.retryCount}>
        {this.props.children}
      </React.Fragment>
    );
  }
}
