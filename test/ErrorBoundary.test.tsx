import React from "react";
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type MockInstance,
} from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ErrorBoundary } from "../components/ui/ErrorBoundary";
import { ToastProvider } from "../components/ui/Toast";
import { loggerStore } from "../utils/loggerStore";
import { MAX_AUTO_RETRY_HINT_THRESHOLD } from "../utils/errorBoundary";

const Bomb = ({
  shouldThrow,
  message = "Test Error",
}: {
  shouldThrow?: boolean;
  message?: string;
}) => {
  if (shouldThrow) {
    throw new Error(message);
  }
  return <div>Safe Content</div>;
};

let bombActive = true;
const FlagBomb = () => {
  if (bombActive) {
    throw new Error("Test Error");
  }
  return <div>Safe Content</div>;
};

describe("ErrorBoundary tiered isolation & recovery tests", () => {
  let consoleErrorSpy: MockInstance;

  beforeEach(() => {
    bombActive = true;
    consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    vi.restoreAllMocks();
  });

  const analysisText = () =>
    screen.getByText("Preliminary Analysis:").parentElement!.textContent!;

  it("should render children if no error", () => {
    render(
      <ErrorBoundary name="Test">
        <Bomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Safe Content")).toBeInTheDocument();
  });

  it("should render fullscreen fallback UI by default when an error occurs", () => {
    render(
      <ErrorBoundary name="Test">
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Test Error")).toBeInTheDocument();
    expect(screen.queryByText("Safe Content")).not.toBeInTheDocument();
    expect(screen.getByText("Component Crashed")).toBeInTheDocument();
    expect(screen.getByText(/in Test/)).toBeInTheDocument();
  });

  it("should render compact card variant without blocking siblings", () => {
    render(
      <div>
        <div>Healthy Sibling Card</div>
        <ErrorBoundary name="NetworkCard" variant="card">
          <Bomb shouldThrow message="Card fault" />
        </ErrorBoundary>
      </div>,
    );

    expect(screen.getByText("Healthy Sibling Card")).toBeInTheDocument();
    expect(screen.getByText("Module Unavailable")).toBeInTheDocument();
    expect(screen.getByText("NetworkCard")).toBeInTheDocument();
    expect(screen.getByText("Card fault")).toBeInTheDocument();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("should render panel variant with Close button calling onClose", () => {
    const onClose = vi.fn();
    render(
      <ErrorBoundary name="Modal:webgl" variant="panel" onClose={onClose}>
        <Bomb shouldThrow message="Panel exploded" />
      </ErrorBoundary>,
    );

    expect(screen.getByText("Tool Panel Error")).toBeInTheDocument();
    const closeButtons = screen.getAllByRole("button", { name: "Close" });
    fireEvent.click(closeButtons[0]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("should support both static and render-prop custom fallbacks", () => {
    const { unmount } = render(
      <ErrorBoundary name="Test" fallback={<div>Custom Fallback</div>}>
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Custom Fallback")).toBeInTheDocument();
    unmount();

    render(
      <ErrorBoundary
        name="RenderProp"
        fallback={({ componentName, error }) => (
          <div>
            Custom:{componentName}:{error?.message}
          </div>
        )}
      >
        <Bomb shouldThrow message="Prop Boom" />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Custom:RenderProp:Prop Boom")).toBeInTheDocument();
  });

  it("should log the crash once to console and loggerStore without duplicating", () => {
    const addSpy = vi.spyOn(loggerStore, "addConsole");
    render(
      <ErrorBoundary name="Test">
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );
    expect(
      consoleErrorSpy.mock.calls.some(
        (args) =>
          typeof args[0] === "string" &&
          args[0].includes("Uncaught error in component [Test]"),
      ),
    ).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(addSpy).toHaveBeenCalledWith(
      "error",
      expect.stringContaining("Uncaught error in component [Test]"),
    );
  });

  describe("preliminary analysis classification", () => {
    const cases: Array<[string, string]> = [
      [
        "Failed to fetch dynamically imported module /assets/Card.js",
        "Failed to load module chunk",
      ],
      [
        "Cannot read properties of null (reading 'useState')",
        "React Hook issue",
      ],
      [
        "Cannot read properties of undefined (reading 'x')",
        "Possible null reference error",
      ],
      ["fakeFunction is not a function", "Function call fail"],
      [
        "Invalid hook call. Hooks must be called inside a functional component body.",
        "React Hook issue",
      ],
      ["Network request failed while fetching data", "Network error"],
      ["Unexpected token < in JSON at position 0", "JSON parsing error"],
      ["something entirely weird happened", "Unexpected runtime error"],
    ];

    for (const [message, expected] of cases) {
      it(`should classify "${message.slice(0, 40)}"`, () => {
        render(
          <ErrorBoundary name="Test">
            <Bomb shouldThrow message={message} />
          </ErrorBoundary>,
        );
        expect(analysisText()).toContain(expected);
      });
    }
  });

  it("should recover via Try Again once the child stops throwing and invoke onReset", () => {
    const onReset = vi.fn();
    render(
      <ErrorBoundary name="Test" onReset={onReset}>
        <FlagBomb />
      </ErrorBoundary>,
    );
    expect(screen.queryByText("Safe Content")).not.toBeInTheDocument();

    bombActive = false;
    act(() => {
      fireEvent.click(screen.getByText("Try Again"));
    });
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Safe Content")).toBeInTheDocument();
    expect(screen.queryByText("Component Crashed")).not.toBeInTheDocument();
  });

  it("should display retry limit hint after repeated failures on Try Again", () => {
    render(
      <ErrorBoundary name="RepeatFail" variant="card">
        <Bomb shouldThrow message="Deterministic failure" />
      </ErrorBoundary>,
    );

    for (let i = 0; i < MAX_AUTO_RETRY_HINT_THRESHOLD; i += 1) {
      act(() => {
        fireEvent.click(screen.getByText("Try Again"));
      });
    }

    expect(
      screen.getByText(/This module keeps failing on retry/i),
    ).toBeInTheDocument();
  });

  it("should automatically reset error state when resetKeys change", () => {
    let tab = "all";
    const { rerender } = render(
      <ErrorBoundary name="TabCard" variant="card" resetKeys={[tab]}>
        <FlagBomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Module Unavailable")).toBeInTheDocument();

    bombActive = false;
    tab = "network";
    rerender(
      <ErrorBoundary name="TabCard" variant="card" resetKeys={[tab]}>
        <FlagBomb />
      </ErrorBoundary>,
    );
    expect(screen.getByText("Safe Content")).toBeInTheDocument();
  });

  it("should recover via Return Home and dispatch close-all-modals", () => {
    const homeListener = vi.fn();
    window.addEventListener("close-all-modals", homeListener);

    render(
      <ErrorBoundary name="Test">
        <FlagBomb />
      </ErrorBoundary>,
    );
    bombActive = false;
    act(() => {
      fireEvent.click(screen.getByText("Return Home"));
    });

    expect(homeListener).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Safe Content")).toBeInTheDocument();
    window.removeEventListener("close-all-modals", homeListener);
  });

  it("should freeze occurredAt timestamp across state toggles", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-11-28T01:02:03.000Z"));
      render(
        <ErrorBoundary name="Test">
          <Bomb shouldThrow />
        </ErrorBoundary>,
      );

      expect(screen.getByText("2026-11-28T01:02:03.000Z")).toBeInTheDocument();

      vi.setSystemTime(new Date("2026-11-28T09:09:09.000Z"));
      act(() => {
        fireEvent.click(screen.getByText("View Stack Trace"));
      });

      expect(screen.getAllByText("2026-11-28T01:02:03.000Z").length).toBeGreaterThanOrEqual(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("should copy error details asynchronously and reset after 2s", async () => {
    vi.useFakeTimers();
    try {
      render(
        <ErrorBoundary name="Test">
          <Bomb shouldThrow />
        </ErrorBoundary>,
      );
      act(() => {
        fireEvent.click(screen.getByText("View Stack Trace"));
      });
      await act(async () => {
        fireEvent.click(screen.getByText("Copy Error Details"));
        await Promise.resolve();
      });

      expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
      const copiedText = (
        navigator.clipboard.writeText as ReturnType<typeof vi.fn>
      ).mock.calls[0][0] as string;
      expect(copiedText).toContain("--- Error Details ---");
      expect(copiedText).toContain("Component: Test");
      expect(copiedText).toContain("Test Error");

      expect(screen.getByText("Copied!")).toBeInTheDocument();

      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(screen.getByText("Copy Error Details")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("should show Copy Failed when clipboard write rejects", async () => {
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValueOnce(
      new Error("Permission denied"),
    );

    render(
      <ErrorBoundary name="Test">
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );
    act(() => {
      fireEvent.click(screen.getByText("View Stack Trace"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Copy Error Details"));
      await Promise.resolve();
    });

    expect(screen.getByText("Copy Failed")).toBeInTheDocument();
  });

  it("should require inline confirmation before clearing cache and never call window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    localStorage.setItem("keep", "me");
    sessionStorage.setItem("keep", "me");

    render(
      <ErrorBoundary name="Test">
        <Bomb shouldThrow />
      </ErrorBoundary>,
    );

    act(() => {
      fireEvent.click(screen.getByText("Clear Cache & Reload"));
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(
      screen.getByText("Clear all local settings, cached assets, and reload?"),
    ).toBeInTheDocument();

    act(() => {
      fireEvent.click(screen.getByText("Cancel"));
    });
    expect(localStorage.getItem("keep")).toBe("me");
    expect(sessionStorage.getItem("keep")).toBe("me");

    act(() => {
      fireEvent.click(screen.getByText("Clear Cache & Reload"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Confirm Clear"));
      await Promise.resolve();
    });

    expect(localStorage.getItem("keep")).toBeNull();
    expect(sessionStorage.getItem("keep")).toBeNull();
  });

  describe("RootApp global async error & rejection triage", () => {
    it("should surface non-blocking Toast notification without crashing RootApp on global errors", () => {
      const onAsyncError = vi.fn();
      render(
        <ErrorBoundary name="RootApp" onAsyncError={onAsyncError}>
          <ToastProvider>
            <Bomb />
          </ToastProvider>
        </ErrorBoundary>,
      );

      act(() => {
        window.dispatchEvent(
          new ErrorEvent("error", {
            message: "Boom from async probe",
            error: new Error("Boom from async probe"),
          }),
        );
      });

      expect(onAsyncError).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Safe Content")).toBeInTheDocument();
      expect(screen.queryByText("Component Crashed")).not.toBeInTheDocument();
      expect(screen.getByText("Background Script Error")).toBeInTheDocument();
      expect(screen.getByText(/Boom from async probe/)).toBeInTheDocument();
    });

    it("should ignore whitelisted noise messages and throttle repeated async errors", () => {
      const onAsyncError = vi.fn();
      render(
        <ErrorBoundary name="RootApp" onAsyncError={onAsyncError}>
          <ToastProvider>
            <Bomb />
          </ToastProvider>
        </ErrorBoundary>,
      );

      for (const noise of [
        "vconsole init failed",
        "WebSocket closed without opened",
        "Script error.",
        "ResizeObserver loop limit exceeded",
        "Transition was skipped",
      ]) {
        act(() => {
          window.dispatchEvent(new ErrorEvent("error", { message: noise }));
        });
      }
      expect(onAsyncError).not.toHaveBeenCalled();

      act(() => {
        const ev1 = new Event("unhandledrejection");
        Object.defineProperty(ev1, "reason", {
          value: new Error("Promise exploded"),
        });
        window.dispatchEvent(ev1);

        const ev2 = new Event("unhandledrejection");
        Object.defineProperty(ev2, "reason", {
          value: new Error("Promise exploded"),
        });
        window.dispatchEvent(ev2);
      });

      expect(onAsyncError).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Safe Content")).toBeInTheDocument();
    });

    it("should ignore window errors when name is not RootApp", () => {
      const onAsyncError = vi.fn();
      render(
        <ErrorBoundary name="SomeModule" onAsyncError={onAsyncError}>
          <Bomb />
        </ErrorBoundary>,
      );
      act(() => {
        window.dispatchEvent(
          new ErrorEvent("error", {
            message: "Not my job",
            error: new Error("Not my job"),
          }),
        );
      });
      expect(onAsyncError).not.toHaveBeenCalled();
      expect(screen.getByText("Safe Content")).toBeInTheDocument();
    });
  });
});
