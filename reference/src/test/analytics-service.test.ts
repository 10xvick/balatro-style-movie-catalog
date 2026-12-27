import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  analyticsService,
  DEVICE_ID_KEY,
  PENDING_RUNTIME_KEY,
  LAST_SENT_DAY_KEY,
  LAST_SENT_RUNTIME_KEY,
  getTodayDateString,
} from "../services/analyticsService";
import {
  setAnalyticsWorkerUrl,
  analyticsConfig,
} from "../config/analyticsConfig";

describe("AnalyticsService (Daily Sync & Local Accumulation)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    setAnalyticsWorkerUrl("https://analytics.civet.test/api/analytics/ping");
    analyticsConfig.enabled = true;
    analyticsConfig.startupDelayMs = 45000;
    analyticsConfig.maxDailyRetries = 3;
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true }),
    });
    vi.useFakeTimers();
  });

  afterEach(() => {
    analyticsService.cleanup();
    globalThis.fetch = originalFetch;
    vi.clearAllTimers();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("generates a persistent UUID device id and reuses it on subsequent calls", () => {
    const id1 = analyticsService.getDeviceId();
    expect(id1).toBeDefined();
    expect(id1.length).toBeGreaterThan(10);

    const storedId = localStorage.getItem(DEVICE_ID_KEY);
    expect(storedId).toBe(id1);

    const id2 = analyticsService.getDeviceId();
    expect(id2).toBe(id1);
  });

  it("accumulates playback runtime seconds in localStorage without sending immediately", () => {
    expect(analyticsService.getPendingRuntime()).toBe(0);

    analyticsService.recordRuntime(15);
    expect(analyticsService.getPendingRuntime()).toBe(15);

    analyticsService.recordRuntime(45);
    expect(analyticsService.getPendingRuntime()).toBe(60);
    expect(localStorage.getItem(PENDING_RUNTIME_KEY)).toBe("60");

    // No network requests triggered purely by recording runtime
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("ignores negative or invalid runtime inputs", () => {
    analyticsService.recordRuntime(-10);
    analyticsService.recordRuntime(NaN);
    expect(analyticsService.getPendingRuntime()).toBe(0);
  });

  it("records server playback time when civettv:serverPlaybackTime event is fired", () => {
    analyticsService.init();

    window.dispatchEvent(
      new CustomEvent("civettv:serverPlaybackTime", {
        detail: { serverName: "VidLink", elapsedSeconds: 42 },
      }),
    );

    expect(analyticsService.getPendingRuntime()).toBe(42);
    // Should NOT send immediate network request
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("increments runtime every second during active playback tracking", () => {
    const stop = analyticsService.startTracking();

    vi.advanceTimersByTime(5000); // 5 seconds
    expect(analyticsService.getPendingRuntime()).toBeGreaterThanOrEqual(4.9);

    stop();
    const runtimeAfterStop = analyticsService.getPendingRuntime();
    vi.advanceTimersByTime(5000);
    expect(analyticsService.getPendingRuntime()).toBe(runtimeAfterStop);

    // Stop tracking does not send immediate fetch (only local storage)
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("defers daily check on init by 45 seconds to protect app startup performance", async () => {
    analyticsService.recordRuntime(120);
    analyticsService.init();

    // Immediately after init: fetch has not been called
    expect(globalThis.fetch).not.toHaveBeenCalled();

    // Advance 44 seconds: still not called
    vi.advanceTimersByTime(44000);
    expect(globalThis.fetch).not.toHaveBeenCalled();

    // Advance past 45 seconds: daily sync runs
    await vi.advanceTimersByTimeAsync(2000);

    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    const today = getTodayDateString();
    expect(localStorage.getItem(LAST_SENT_DAY_KEY)).toBe(today);
    expect(localStorage.getItem(LAST_SENT_RUNTIME_KEY)).toBe("120");
    expect(analyticsService.getPendingRuntime()).toBe(0);
  });

  it("sends analytics only once a day; skips if already synced today", async () => {
    const today = getTodayDateString();
    localStorage.setItem(LAST_SENT_DAY_KEY, today);
    analyticsService.recordRuntime(60);

    const result = await analyticsService.checkDailySync();
    expect(result).toBe(true);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(analyticsService.getPendingRuntime()).toBe(60);
  });

  it("retries up to maxDailyRetries (3 times) with backoff when network fails", async () => {
    globalThis.fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("Network glitch 1"))
      .mockRejectedValueOnce(new Error("Network glitch 2"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true }),
      });

    analyticsService.recordRuntime(150);

    const syncPromise = analyticsService.checkDailySync();

    // First attempt fails immediately, wait 5s backoff
    await vi.advanceTimersByTimeAsync(5100);
    // Second attempt fails, wait 15s backoff
    await vi.advanceTimersByTimeAsync(15100);

    const result = await syncPromise;
    expect(result).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);

    const today = getTodayDateString();
    expect(localStorage.getItem(LAST_SENT_DAY_KEY)).toBe(today);
    expect(analyticsService.getPendingRuntime()).toBe(0);
  });

  it("leaves pending runtime intact in localStorage if all retries fail", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Persistent offline"));

    analyticsService.recordRuntime(85);

    const syncPromise = analyticsService.checkDailySync();

    // Progress through retries: 5s, 15s
    await vi.advanceTimersByTimeAsync(5100);
    await vi.advanceTimersByTimeAsync(15100);

    const result = await syncPromise;
    expect(result).toBe(false);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);

    // Stays unsynced today so it can retry later
    expect(localStorage.getItem(LAST_SENT_DAY_KEY)).toBeNull();
    expect(analyticsService.getPendingRuntime()).toBe(85);
    expect(localStorage.getItem(PENDING_RUNTIME_KEY)).toBe("85");
  });
});
