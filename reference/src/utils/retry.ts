export interface BackoffOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitterMs?: number;
}

export const DEFAULT_BACKOFF_OPTIONS: Required<BackoffOptions> = {
  baseDelayMs: 800,
  maxDelayMs: 5000,
  jitterMs: 300,
};

/**
 * Calculates exponential backoff delay with random jitter.
 */
export function calculateBackoffDelay(
  retryCount: number,
  options?: BackoffOptions
): number {
  const baseDelayMs = options?.baseDelayMs ?? DEFAULT_BACKOFF_OPTIONS.baseDelayMs;
  const maxDelayMs = options?.maxDelayMs ?? DEFAULT_BACKOFF_OPTIONS.maxDelayMs;
  const jitterMs = options?.jitterMs ?? DEFAULT_BACKOFF_OPTIONS.jitterMs;

  const exponential = baseDelayMs * Math.pow(2, Math.max(0, retryCount - 1));
  const capped = Math.min(exponential, maxDelayMs);
  const jitter = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
  return capped + jitter;
}

/**
 * Returns a fallback URL or cache-busted URL for retrying image loads.
 * Specifically converts throttled WordPress proxy URLs (*.wp.com/image.tmdb.org)
 * directly to origin TMDB (image.tmdb.org) on the first retry, and appends
 * timestamped query parameters on subsequent retries.
 */
export function getRetryImageUrl(currentUrl: string, retryCount: number): string {
  if (!currentUrl) return "";

  if (currentUrl.includes(".wp.com/image.tmdb.org")) {
    return currentUrl.replace(/https?:\/\/i[0-3]\.wp\.com\/image\.tmdb\.org/, "https://image.tmdb.org");
  }

  try {
    const parsed = new URL(currentUrl, typeof window !== "undefined" ? window.location.href : "https://localhost");
    parsed.searchParams.set("_retry", `${retryCount}_${Date.now()}`);
    return parsed.toString();
  } catch {
    const separator = currentUrl.includes("?") ? "&" : "?";
    return `${currentUrl}${separator}_retry=${retryCount}_${Date.now()}`;
  }
}

/**
 * Simple promise-based delay utility.
 */
export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export interface RetryOptions extends BackoffOptions {
  maxRetries?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
}

/**
 * Executes an async task with automatic retry and exponential backoff with jitter.
 */
export async function retryWithBackoff<T>(
  task: (attempt: number) => Promise<T>,
  options?: RetryOptions
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 3;
  let attempt = 0;

  while (true) {
    try {
      return await task(attempt);
    } catch (err) {
      attempt++;
      if (attempt > maxRetries || (options?.shouldRetry && !options.shouldRetry(err, attempt))) {
        throw err;
      }
      const delay = calculateBackoffDelay(attempt, options);
      await sleep(delay);
    }
  }
}
