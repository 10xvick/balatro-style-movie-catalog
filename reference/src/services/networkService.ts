type NetworkStatusListener = (online: boolean) => void;

class NetworkService {
  private _isOnline: boolean = typeof navigator !== "undefined" ? (navigator.onLine ?? true) : true;
  private listeners: Set<NetworkStatusListener> = new Set();
  private checkInFlight: Promise<boolean> | null = null;

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => this.handleStatusChange(true));
      window.addEventListener("offline", () => this.handleStatusChange(false));
    }
  }

  public isOnline(): boolean {
    return this._isOnline;
  }

  public setOnline(online: boolean): void {
    this.handleStatusChange(online);
  }

  public subscribe(listener: NetworkStatusListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private handleStatusChange(online: boolean): void {
    if (this._isOnline === online) return;
    this._isOnline = online;
    this.listeners.forEach((fn) => {
      try {
        fn(online);
      } catch (err) {
        console.error("[NetworkService] Listener error:", err);
      }
    });

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:networkStatusChanged", {
          detail: { online },
        }),
      );
      if (!online) {
        window.dispatchEvent(new CustomEvent("civettv:offlineDetected"));
      }
    }
  }

  /**
   * Proactively verifies actual Internet connectivity via a lightweight ping.
   */
  public async checkOnline(timeoutMs = 3000): Promise<boolean> {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      this.handleStatusChange(false);
      return false;
    }

    if (this.checkInFlight) {
      return this.checkInFlight;
    }

    this.checkInFlight = (async () => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);

        const pingUrl = `https://civet-analytics.vickyhifive10.workers.dev/api/tmdb/configuration?_ping=${Date.now()}`;
        const res = await fetch(pingUrl, {
          method: "HEAD",
          cache: "no-store",
          signal: controller.signal,
        }).catch(() => null);

        clearTimeout(timeout);

        const online = res !== null && res.status >= 200 && res.status < 500;
        this.handleStatusChange(online);
        return online;
      } catch {
        this.handleStatusChange(false);
        return false;
      } finally {
        this.checkInFlight = null;
      }
    })();

    return this.checkInFlight;
  }
}

export const networkService = new NetworkService();
