import { describe, it, expect, vi, afterEach } from "vitest";
import {
  classifyErrorAnalysis,
  clearAllAppCaches,
  createAsyncErrorThrottler,
  formatErrorReport,
  haveResetKeysChanged,
  isIgnoredGlobalError,
  normalizeThrownError,
} from "../errorBoundary";
import { en } from "../i18n";

const t = en.common.error_boundary;

describe("utils/errorBoundary pure logic", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  describe("isIgnoredGlobalError", () => {
    it("matches whitelisted noise case-insensitively", () => {
      expect(isIgnoredGlobalError("VConsole is not defined")).toBe(true);
      expect(isIgnoredGlobalError("WebSocket closed without opened")).toBe(true);
      expect(isIgnoredGlobalError("Script error.")).toBe(true);
      expect(isIgnoredGlobalError("ResizeObserver loop limit exceeded")).toBe(true);
      expect(isIgnoredGlobalError("Transition was skipped")).toBe(true);
    });

    it("does not ignore genuine runtime errors", () => {
      expect(isIgnoredGlobalError("Cannot read properties of undefined")).toBe(false);
      expect(isIgnoredGlobalError("")).toBe(false);
    });
  });

  describe("normalizeThrownError", () => {
    it("preserves Error instances and converts strings/objects safely", () => {
      const original = new Error("boom");
      expect(normalizeThrownError(original)).toBe(original);
      expect(normalizeThrownError("string error").message).toBe("string error");
      expect(normalizeThrownError({ message: "obj error", stack: "s1" }).stack).toBe("s1");
      expect(normalizeThrownError(null, "fallback").message).toBe("fallback");
    });
  });

  describe("classifyErrorAnalysis", () => {
    it("classifies dynamic chunk load failures before generic network errors", () => {
      expect(
        classifyErrorAnalysis(
          new Error("Failed to fetch dynamically imported module /assets/Foo.js"),
          t,
        ),
      ).toBe(t.analysis_chunk_load);

      const chunkErr = new Error("Loading chunk 42 failed");
      chunkErr.name = "ChunkLoadError";
      expect(classifyErrorAnalysis(chunkErr, t)).toBe(t.analysis_chunk_load);
    });

    it("classifies reading 'useState' as Hook error rather than null reference", () => {
      expect(
        classifyErrorAnalysis(
          new Error("Cannot read properties of null (reading 'useState')"),
          t,
        ),
      ).toBe(t.analysis_invalid_hook);
    });

    it("classifies null reference, function call, network, json, and fallback errors", () => {
      expect(
        classifyErrorAnalysis(
          new Error("Cannot read properties of undefined (reading 'x')"),
          t,
        ),
      ).toBe(t.analysis_null_reference);
      expect(
        classifyErrorAnalysis(new Error("fn is not a function"), t),
      ).toBe(t.analysis_function_call);
      expect(
        classifyErrorAnalysis(new Error("Network request failed"), t),
      ).toBe(t.analysis_network);
      expect(
        classifyErrorAnalysis(new Error("Unexpected token < in JSON"), t),
      ).toBe(t.analysis_json);
      expect(
        classifyErrorAnalysis(new Error("Mystery fault"), t),
      ).toBe(t.analysis_unexpected);
      expect(classifyErrorAnalysis(null, t)).toBe(t.analysis_no_error);
    });
  });

  describe("haveResetKeysChanged", () => {
    it("detects scalar and length changes accurately", () => {
      expect(haveResetKeysChanged(["all", false], ["all", false])).toBe(false);
      expect(haveResetKeysChanged(["all", false], ["network", false])).toBe(true);
      expect(haveResetKeysChanged(["all"], ["all", true])).toBe(true);
      expect(haveResetKeysChanged(undefined, undefined)).toBe(false);
      expect(haveResetKeysChanged(undefined, ["a"])).toBe(true);
    });
  });

  describe("createAsyncErrorThrottler", () => {
    it("deduplicates identical signatures inside the throttle window", () => {
      const throttler = createAsyncErrorThrottler(5000);
      expect(throttler.shouldNotify("Failed fetch", 1000)).toBe(true);
      expect(throttler.shouldNotify("failed fetch", 2500)).toBe(false);
      expect(throttler.shouldNotify("Different error", 2500)).toBe(true);
      expect(throttler.shouldNotify("Failed fetch", 6500)).toBe(true);
    });
  });

  describe("formatErrorReport", () => {
    it("formats timestamp, component name, error details, and stacks", () => {
      const err = new Error("Test detail");
      const out = formatErrorReport({
        timestamp: "2026-11-28T00:00:00.000Z",
        url: "https://example.test/",
        userAgent: "TestUA",
        componentName: "NetworkCard",
        error: err,
        componentStack: "\n    at NetworkCard",
      });
      expect(out).toContain("Time: 2026-11-28T00:00:00.000Z");
      expect(out).toContain("Component: NetworkCard");
      expect(out).toContain("Error: Test detail");
      expect(out).toContain("at NetworkCard");
    });
  });

  describe("clearAllAppCaches", () => {
    it("clears storage, caches, and service worker registrations safely", async () => {
      localStorage.setItem("k", "v");
      sessionStorage.setItem("k", "v");
      const deleteSpy = vi.fn().mockResolvedValue(true);
      const unregisterSpy = vi.fn().mockResolvedValue(true);

      Object.defineProperty(window, "caches", {
        configurable: true,
        value: {
          keys: vi.fn().mockResolvedValue(["c1", "c2"]),
          delete: deleteSpy,
        },
      });
      Object.defineProperty(navigator, "serviceWorker", {
        configurable: true,
        value: {
          getRegistrations: vi
            .fn()
            .mockResolvedValue([{ unregister: unregisterSpy }]),
        },
      });

      await clearAllAppCaches();

      expect(localStorage.getItem("k")).toBeNull();
      expect(sessionStorage.getItem("k")).toBeNull();
      expect(deleteSpy).toHaveBeenCalledTimes(2);
      expect(unregisterSpy).toHaveBeenCalledTimes(1);
    });
  });
});
