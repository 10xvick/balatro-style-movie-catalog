export interface DownloadItem {
  fileName: string;
  title: string;
  sizeBytes: number;
  totalBytes?: number;
  lastModified?: number;
  uri?: string;
  status: "downloading" | "completed" | "failed";
  progress: number;
}

export interface CivetBridgeInterface {
  hideKeyboard?: () => void;
  playStream?: (url: string, title?: string, ...args: any[]) => void;
  playStreamWithTracks?: (
    url: string,
    title?: string,
    headersJson?: string,
    fallbackStreamsJson?: string,
    serverName?: string,
    subtitlesJson?: string,
    startPositionSeconds?: number,
    audioTracksJson?: string,
  ) => void;
  clearAppCache?: () => void;
  getCacheSizeBytes?: () => number;
  setCurrentServer?: (server: string | null, title: string | null) => void;
  setBackgroundExtractionActive?: (active: boolean) => void;
  onExtractionStarted?: (id: number, type: string, season?: number, episode?: number) => void;
  fetchSubtitles?: (id: number, type: string, season?: number, episode?: number) => void;
  updateTrackOptions?: (payload: string) => void;
  getPreference?: (key: string) => string | null;
  setPreference?: (key: string, value: string) => void;
  removePreference?: (key: string) => void;
  clearPreferences?: () => void;
  getAllPreferences?: () => string;
  isTV?: () => boolean;
  hasTouchSupport?: () => boolean;
  getScreenDensity?: () => number;
  showMenu?: () => void;
  getContractHash?: () => string;
  getAppVersion?: () => string;
  getAppVersionCode?: () => number;
  startSelfUpdate?: (apkUrl: string) => void;
  downloadMedia?: (
    url: string,
    title?: string,
    headersJson?: string,
    subtitleUrl?: string,
    subtitleLang?: string,
  ) => void;
  getDownloadsJson?: () => string;
  cancelDownload?: (fileName?: string) => void;
  deleteDownloadedFile?: (fileName: string) => boolean;
  playDownloadedFile?: (fileName: string) => void;
  isDebug?: () => boolean;
}

/**
 * Universal Native Android Bridge Facade.
 * Safely wraps Android WebView javascript interface methods with null checks and error guards.
 */
export const nativeBridge = {
  get raw(): CivetBridgeInterface | null {
    if (typeof window !== "undefined") {
      return (window as any).CivetBridge || null;
    }
    return null;
  },

  isTV(): boolean {
    try {
      if (typeof this.raw?.isTV === "function") {
        return Boolean(this.raw.isTV());
      }
    } catch {}
    if (typeof window !== "undefined") {
      const isCoarse = window.matchMedia?.("(pointer: coarse)").matches;
      return !isCoarse;
    }
    return true;
  },

  isDebug(): boolean {
    if (typeof window !== "undefined") {
      try {
        const urlParams = new URLSearchParams(window.location.search);
        const debugParam = urlParams.get("debug");
        if (debugParam === "1" || debugParam === "true") {
          return true;
        }
        if (debugParam === "0" || debugParam === "false") {
          return false;
        }
      } catch {}
    }
    try {
      if (typeof this.raw?.isDebug === "function") {
        return Boolean(this.raw.isDebug());
      }
    } catch {}
    if (typeof import.meta !== "undefined" && import.meta.env?.DEV) {
      return true;
    }
    // When running in a standard web browser (CivetBridge absent), enable debug mode by default
    return !this.raw;
  },

  hasTouchSupport(): boolean {
    try {
      if (typeof this.raw?.hasTouchSupport === "function") {
        return Boolean(this.raw.hasTouchSupport());
      }
    } catch {}
    return false;
  },

  getScreenDensity(): number {
    try {
      if (typeof this.raw?.getScreenDensity === "function") {
        return Number(this.raw.getScreenDensity());
      }
    } catch {}
    return typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
  },

  hideKeyboard(): void {
    try {
      this.raw?.hideKeyboard?.();
    } catch {}
  },

  clearAppCache(): void {
    try {
      this.raw?.clearAppCache?.();
    } catch {}
  },

  getCacheSizeBytes(): number {
    try {
      return typeof this.raw?.getCacheSizeBytes === "function"
        ? this.raw.getCacheSizeBytes()
        : 0;
    } catch {
      return 0;
    }
  },

  setCurrentServer(server: string | null, title: string | null): void {
    try {
      this.raw?.setCurrentServer?.(server, title);
    } catch {}
  },

  showMenu(): void {
    try {
      this.raw?.showMenu?.();
    } catch {}
  },

  isNativePlatform(): boolean {
    return Boolean(this.raw);
  },

  getContractHash(): string | null {
    try {
      return typeof this.raw?.getContractHash === "function"
        ? this.raw.getContractHash()
        : null;
    } catch {
      return null;
    }
  },

  getAppVersion(): string | null {
    try {
      return typeof this.raw?.getAppVersion === "function"
        ? this.raw.getAppVersion()
        : null;
    } catch {
      return null;
    }
  },

  getAppVersionCode(): number | null {
    try {
      return typeof this.raw?.getAppVersionCode === "function"
        ? this.raw.getAppVersionCode()
        : null;
    } catch {
      return null;
    }
  },

  startSelfUpdate(apkUrl: string): void {
    try {
      this.raw?.startSelfUpdate?.(apkUrl);
    } catch (err) {
      console.error("Failed to invoke native startSelfUpdate:", err);
    }
  },

  downloadMedia(
    url: string,
    title?: string,
    headers?: Record<string, string>,
    subtitleUrl?: string,
    subtitleLang?: string,
  ): void {
    try {
      this.raw?.downloadMedia?.(
        url,
        title,
        headers ? JSON.stringify(headers) : undefined,
        subtitleUrl,
        subtitleLang,
      );
    } catch (err) {
      console.error("Failed to invoke native downloadMedia:", err);
    }
  },

  getDownloads(): DownloadItem[] {
    try {
      if (typeof this.raw?.getDownloadsJson === "function") {
        const json = this.raw.getDownloadsJson();
        if (json) {
          return JSON.parse(json);
        }
      }
    } catch (err) {
      console.error("Failed to parse downloads from native bridge:", err);
    }
    return [];
  },

  cancelDownload(fileName?: string): void {
    try {
      this.raw?.cancelDownload?.(fileName);
    } catch (err) {
      console.error("Failed to invoke native cancelDownload:", err);
    }
  },

  deleteDownloadedFile(fileName: string): boolean {
    try {
      return Boolean(this.raw?.deleteDownloadedFile?.(fileName));
    } catch (err) {
      console.error("Failed to invoke native deleteDownloadedFile:", err);
      return false;
    }
  },

  playDownloadedFile(fileName: string): void {
    try {
      this.raw?.playDownloadedFile?.(fileName);
    } catch (err) {
      console.error("Failed to invoke native playDownloadedFile:", err);
    }
  },
};

/**
 * Initializes device classification classes on the document root element.
 * - 'device-tv': When running on a physical Android TV or TV hardware mode.
 * - 'device-touch': When running on a touch-enabled screen or non-TV device.
 */
export function initDeviceClasses(): void {
  if (typeof document === "undefined") return;
  const isTv = nativeBridge.isTV();
  const hasTouch = nativeBridge.hasTouchSupport();
  document.documentElement.classList.toggle("device-tv", isTv);
  document.documentElement.classList.toggle("device-touch", hasTouch || !isTv);
}
