import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  calculateBackoffDelay,
  getRetryImageUrl,
  sleep,
  retryWithBackoff,
} from "../utils/retry";

describe("Retry & Backoff Utilities (src/utils/retry.ts)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("calculateBackoffDelay", () => {
    it("calculates deterministic exponential backoff when jitter is 0", () => {
      const opts = { baseDelayMs: 500, maxDelayMs: 4000, jitterMs: 0 };
      expect(calculateBackoffDelay(1, opts)).toBe(500);
      expect(calculateBackoffDelay(2, opts)).toBe(1000);
      expect(calculateBackoffDelay(3, opts)).toBe(2000);
      expect(calculateBackoffDelay(4, opts)).toBe(4000); // capped at maxDelayMs
      expect(calculateBackoffDelay(5, opts)).toBe(4000);
    });

    it("adds bounded jitter when jitterMs is greater than 0", () => {
      const opts = { baseDelayMs: 500, maxDelayMs: 4000, jitterMs: 200 };
      const delay = calculateBackoffDelay(1, opts);
      expect(delay).toBeGreaterThanOrEqual(500);
      expect(delay).toBeLessThan(700);
    });

    it("falls back cleanly to defaults when options are omitted", () => {
      const delay = calculateBackoffDelay(1);
      // Default: base 800, max 5000, jitter 300
      expect(delay).toBeGreaterThanOrEqual(800);
      expect(delay).toBeLessThan(1100);
    });
  });

  describe("getRetryImageUrl", () => {
    it("rewrites WordPress Photon CDN proxy to origin TMDB on first retry", () => {
      const proxyUrl = "https://i0.wp.com/image.tmdb.org/t/p/w500/test.jpg";
      expect(getRetryImageUrl(proxyUrl, 1)).toBe("https://image.tmdb.org/t/p/w500/test.jpg");
    });

    it("rewrites alternate shard proxies (i1, i2, i3) to origin TMDB", () => {
      const proxyUrl = "https://i2.wp.com/image.tmdb.org/t/p/original/backdrop.jpg";
      expect(getRetryImageUrl(proxyUrl, 1)).toBe("https://image.tmdb.org/t/p/original/backdrop.jpg");
    });

    it("appends cache-busting timestamp parameter to origin URLs", () => {
      const originUrl = "https://image.tmdb.org/t/p/w500/test.jpg";
      const retried = getRetryImageUrl(originUrl, 2);
      expect(retried).toContain("_retry=2_");
    });

    it("handles empty or falsy URL gracefully", () => {
      expect(getRetryImageUrl("", 1)).toBe("");
    });
  });

  describe("sleep", () => {
    it("resolves after the specified duration", async () => {
      let resolved = false;
      const promise = sleep(1000).then(() => {
        resolved = true;
      });

      expect(resolved).toBe(false);
      vi.advanceTimersByTime(500);
      expect(resolved).toBe(false);
      vi.advanceTimersByTime(500);
      await promise;
      expect(resolved).toBe(true);
    });
  });

  describe("retryWithBackoff", () => {
    it("returns result immediately on first attempt without delay", async () => {
      const task = vi.fn().mockResolvedValue("success");
      const result = await retryWithBackoff(task);

      expect(result).toBe("success");
      expect(task).toHaveBeenCalledTimes(1);
    });

    it("retries on failure with exponential backoff and succeeds on attempt 2", async () => {
      const task = vi
        .fn()
        .mockRejectedValueOnce(new Error("Network glitch"))
        .mockResolvedValueOnce("recovered");

      const promise = retryWithBackoff(task, {
        maxRetries: 3,
        baseDelayMs: 200,
        jitterMs: 0,
      });

      // Attempt 1 failed immediately
      await vi.advanceTimersByTimeAsync(0);
      expect(task).toHaveBeenCalledTimes(1);

      // Advance past attempt 1 backoff (200ms)
      await vi.advanceTimersByTimeAsync(200);
      const result = await promise;

      expect(result).toBe("recovered");
      expect(task).toHaveBeenCalledTimes(2);
    });

    it("throws when maxRetries is exceeded", async () => {
      const task = vi.fn().mockRejectedValue(new Error("Fatal connection error"));

      const promise = retryWithBackoff(task, {
        maxRetries: 2,
        baseDelayMs: 100,
        jitterMs: 0,
      });

      // Attach catch handler to prevent unhandled rejection during timer advance
      let thrownError: unknown;
      promise.catch((err) => {
        thrownError = err;
      });

      // Advance through all retries
      await vi.advanceTimersByTimeAsync(100);
      await vi.advanceTimersByTimeAsync(200);
      await vi.advanceTimersByTimeAsync(0);

      expect(thrownError).toBeInstanceOf(Error);
      expect((thrownError as Error).message).toBe("Fatal connection error");
      expect(task).toHaveBeenCalledTimes(3); // 1 initial + 2 retries
    });

    it("aborts retry when shouldRetry returns false", async () => {
      const task = vi.fn().mockRejectedValue(new Error("404 Not Found"));

      const promise = retryWithBackoff(task, {
        maxRetries: 3,
        shouldRetry: (err) => !(err as Error).message.includes("404"),
      });

      await expect(promise).rejects.toThrow("404 Not Found");
      expect(task).toHaveBeenCalledTimes(1);
    });
  });
});
