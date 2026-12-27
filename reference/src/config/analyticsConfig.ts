export interface AnalyticsConfig {
  workerUrl: string;
  enabled: boolean;
  startupDelayMs: number; // Deferred delay after app startup before checking daily sync (default: 45s)
  maxDailyRetries: number; // Max retries on failure (default: 3)
}

const DEFAULT_WORKER_URL =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_ANALYTICS_WORKER_URL
    ? (import.meta.env.VITE_ANALYTICS_WORKER_URL as string)
    : "https://civet-analytics.vickyhifive10.workers.dev/api/analytics/ping";

export const analyticsConfig: AnalyticsConfig = {
  workerUrl: DEFAULT_WORKER_URL,
  enabled: true,
  startupDelayMs: 45 * 1000, // 45 seconds buffer after boot
  maxDailyRetries: 3,
};

export function getAnalyticsWorkerUrl(): string {
  if (typeof window !== "undefined") {
    const override = localStorage.getItem("civettv_analytics_worker_url");
    if (override) return override;
  }
  return analyticsConfig.workerUrl;
}

export function setAnalyticsWorkerUrl(url: string): void {
  analyticsConfig.workerUrl = url;
  if (typeof window !== "undefined") {
    if (url) {
      localStorage.setItem("civettv_analytics_worker_url", url);
    } else {
      localStorage.removeItem("civettv_analytics_worker_url");
    }
  }
}
