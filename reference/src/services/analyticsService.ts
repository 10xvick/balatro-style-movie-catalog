import { getAnalyticsWorkerUrl, analyticsConfig } from "../config/analyticsConfig";
import { nativeBridge } from "./nativeBridge";
import { LATEST_RELEASE_INFO } from "../config/nativeContract";

export const DEVICE_ID_KEY = "civettv_analytics_device_id";
export const PENDING_RUNTIME_KEY = "civettv_analytics_pending_runtime";
export const LAST_SENT_DAY_KEY = "civettv_analytics_last_sent_day";
export const LAST_SENT_RUNTIME_KEY = "civettv_analytics_last_sent_runtime";

function generateUUID(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  // RFC4122 v4 fallback
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

class AnalyticsService {
  private activeTrackingStop: (() => void) | null = null;
  private startupTimeoutId: number | null = null;
  private retryTimeoutId: number | null = null;
  private isInitialized = false;
  private isSyncing = false;

  public getDeviceId(): string {
    if (typeof window === "undefined" || !window.localStorage) {
      return "ephemeral_device";
    }
    let id = window.localStorage.getItem(DEVICE_ID_KEY);
    if (!id || id.trim().length === 0) {
      id = generateUUID();
      window.localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  }

  public getPendingRuntime(): number {
    if (typeof window === "undefined" || !window.localStorage) {
      return 0;
    }
    const val = window.localStorage.getItem(PENDING_RUNTIME_KEY);
    const parsed = parseFloat(val || "0");
    return isNaN(parsed) || parsed < 0 ? 0 : parsed;
  }

  public setPendingRuntime(seconds: number): void {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    const clamped = Math.max(0, seconds);
    if (clamped === 0) {
      window.localStorage.removeItem(PENDING_RUNTIME_KEY);
    } else {
      window.localStorage.setItem(PENDING_RUNTIME_KEY, clamped.toString());
    }
  }

  public getLastSentDay(): string | null {
    if (typeof window === "undefined" || !window.localStorage) {
      return null;
    }
    return window.localStorage.getItem(LAST_SENT_DAY_KEY);
  }

  public getLastSentRuntime(): number {
    if (typeof window === "undefined" || !window.localStorage) {
      return 0;
    }
    const val = window.localStorage.getItem(LAST_SENT_RUNTIME_KEY);
    const parsed = parseFloat(val || "0");
    return isNaN(parsed) || parsed < 0 ? 0 : parsed;
  }

  public recordRuntime(seconds: number): void {
    if (typeof seconds !== "number" || isNaN(seconds) || seconds <= 0) {
      return;
    }
    const current = this.getPendingRuntime();
    this.setPendingRuntime(current + seconds);
  }

  public startTracking(): () => void {
    this.stopTracking();
    if (typeof window === "undefined") return () => {};

    let lastTime = Date.now();
    const timer = window.setInterval(() => {
      const now = Date.now();
      const elapsedSeconds = (now - lastTime) / 1000;
      lastTime = now;
      this.recordRuntime(elapsedSeconds);
    }, 1000);

    let stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(timer);
      const elapsedSeconds = (Date.now() - lastTime) / 1000;
      if (elapsedSeconds > 0) {
        this.recordRuntime(elapsedSeconds);
      }
      if (this.activeTrackingStop === stop) {
        this.activeTrackingStop = null;
      }
    };

    this.activeTrackingStop = stop;
    return stop;
  }

  public stopTracking(): void {
    if (this.activeTrackingStop) {
      this.activeTrackingStop();
      this.activeTrackingStop = null;
    }
  }

  public async checkDailySync(force = false): Promise<boolean> {
    const workerUrl = getAnalyticsWorkerUrl();
    if (!workerUrl || !analyticsConfig.enabled) {
      return false;
    }

    if (this.isSyncing) {
      return false;
    }

    const today = getTodayDateString();
    const lastSentDay = this.getLastSentDay();

    // Already synced today and not forced: do not send again today
    if (!force && lastSentDay === today) {
      return true;
    }

    return this.syncWithRetries(today, analyticsConfig.maxDailyRetries);
  }

  private async sendPayload(runtimeToSend: number): Promise<boolean> {
    const workerUrl = getAnalyticsWorkerUrl();
    if (!workerUrl || !analyticsConfig.enabled) {
      return false;
    }

    const deviceId = this.getDeviceId();
    const platform =
      typeof nativeBridge.isNativePlatform === "function" &&
      nativeBridge.isNativePlatform()
        ? "android_tv"
        : "web";
    const appVersion = LATEST_RELEASE_INFO.versionName;

    const payload = {
      deviceId,
      runtimeSeconds: runtimeToSend,
      platform,
      appVersion,
    };

    const response = await fetch(workerUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      keepalive: true,
    });

    return response.ok;
  }

  public async syncWithRetries(
    targetDay: string,
    retriesLeft: number,
  ): Promise<boolean> {
    if (this.isSyncing) return false;
    this.isSyncing = true;

    const pending = this.getPendingRuntime();
    const runtimeToSend = Math.floor(pending);

    let attempt = 0;
    const maxAttempts = Math.max(1, retriesLeft);

    while (attempt < maxAttempts) {
      try {
        const ok = await this.sendPayload(runtimeToSend);
        if (ok) {
          // Success: update localStorage records
          const currentPending = this.getPendingRuntime();
          const remainder = Math.max(0, currentPending - runtimeToSend);
          this.setPendingRuntime(remainder);

          if (typeof window !== "undefined" && window.localStorage) {
            window.localStorage.setItem(LAST_SENT_DAY_KEY, targetDay);
            window.localStorage.setItem(
              LAST_SENT_RUNTIME_KEY,
              runtimeToSend.toString(),
            );
          }
          this.isSyncing = false;
          return true;
        }
      } catch (e) {
        console.warn(`Analytics daily sync attempt ${attempt + 1} failed:`, e);
      }

      attempt++;
      if (attempt < maxAttempts) {
        // Backoff delays: attempt 1 -> 5s, attempt 2 -> 15s, attempt 3 -> 30s
        const backoffDelays = [5000, 15000, 30000];
        const delay = backoffDelays[attempt - 1] || 15000;
        await new Promise((resolve) => {
          this.retryTimeoutId = window.setTimeout(resolve, delay);
        });
        this.retryTimeoutId = null;
      }
    }

    // Retries exhausted: leave pending runtime intact in localStorage
    this.isSyncing = false;
    return false;
  }

  // Legacy method signature maintained for test compatibility
  public async flush(force = false): Promise<boolean> {
    return this.checkDailySync(force);
  }

  private handleServerPlaybackTime = (event: Event) => {
    const custom = event as CustomEvent<{
      serverName?: string;
      elapsedSeconds?: number;
    }>;
    const elapsed = custom.detail?.elapsedSeconds;
    if (typeof elapsed === "number" && elapsed > 0) {
      this.recordRuntime(elapsed);
    }
  };

  public init(): void {
    if (this.isInitialized || typeof window === "undefined") {
      return;
    }
    this.isInitialized = true;

    // Attach playback runtime listener (only accumulates locally in localStorage)
    window.addEventListener(
      "civettv:serverPlaybackTime",
      this.handleServerPlaybackTime,
    );

    // Defer daily sync by startupDelayMs (default 45s) to avoid hurting app boot / initial load
    if (analyticsConfig.startupDelayMs > 0) {
      this.startupTimeoutId = window.setTimeout(() => {
        this.startupTimeoutId = null;
        this.checkDailySync().catch(() => {});
      }, analyticsConfig.startupDelayMs);
    } else {
      this.checkDailySync().catch(() => {});
    }
  }

  public cleanup(): void {
    this.stopTracking();

    if (typeof window !== "undefined") {
      window.removeEventListener(
        "civettv:serverPlaybackTime",
        this.handleServerPlaybackTime,
      );

      if (this.startupTimeoutId !== null) {
        window.clearTimeout(this.startupTimeoutId);
        this.startupTimeoutId = null;
      }
      if (this.retryTimeoutId !== null) {
        window.clearTimeout(this.retryTimeoutId);
        this.retryTimeoutId = null;
      }
    }

    this.isSyncing = false;
    this.isInitialized = false;
  }
}

export const analyticsService = new AnalyticsService();
