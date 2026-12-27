import { preferencesService } from "./preferencesService";
import { networkService } from "./networkService";
import {
  sortServersByStreamTime,
  recordServerFailure,
  recordServerMissingMedia,
  recordServerSuccess,
  penalizeServerWatchTime,
} from "../api/serverMemory";
import { getServers, type Server } from "../api/servers";
import { subdlService } from "./subdlService";
import { getExtractor } from "../extractors/registry";
import {
  MediaSessionStore,
  isSubtitleUrl,
  isAudioUrl,
  isVideoUrl,
  sanitizeMediaHeaders,
  type VideoSource,
  type AudioTrack,
  type SubtitleTrack,
  type MediaSessionTracks,
} from "./mediaSessionStore";

export * from "./mediaSessionStore";

export interface ExtractedStream {
  url: string;
  serverName: string;
  headers?: Record<string, string>;
  title?: string;
  timestamp?: number;
  trackType?: "video" | "audio" | "subtitle";
  language?: string;
  label?: string;
  mimeType?: string;
  quality?: string;
  qualities?: string[];
  source?: "embed" | "subdl" | "external";
  sourceServer?: string;
}

export type StreamReadyCallback = (stream: ExtractedStream) => void;
export type AllExhaustedCallback = () => void;

export interface BackgroundExtractorOptions {
  maxConcurrent?: number;
  timeoutMs?: number;
  servers?: Server[];
  preferredServer?: string;
  stopOnFirstMatch?: boolean;
}

interface ActiveSlot {
  server: Server;
  iframe: HTMLIFrameElement;
  timerId: any;
  startTime: number;
  settling?: boolean;
}

const CONTAINER_ID = "civet-bg-extractor-container";
const DISCOVERED_STREAMS_KEY_PREFIX = "civettv_discovered_streams:";

class BackgroundExtractorService {
  private active = false;
  private pendingQueue: Server[] = [];
  private activeSlots = new Map<string, ActiveSlot>();
  private onStreamReadyCb: StreamReadyCallback | null = null;
  private onExhaustedCb: AllExhaustedCallback | null = null;
  private options: BackgroundExtractorOptions = {};
  private currentSessionId = 0;
  private sessionStore: MediaSessionStore = new MediaSessionStore();
  private sessionsByMediaKey = new Map<string, MediaSessionStore>();
  private currentMediaKey = "";
  private currentMedia: {
    id: number;
    type: "movie" | "tv";
    season: number;
    episode: number;
  } | null = null;

  private isNativePlayerActive = false;

  private nativePlayerOpenedHandler = () => {
    this.isNativePlayerActive = true;
    if (this.active) {
      this.fillSlots(this.currentSessionId);
    }
  };

  private nativePlayerClosedHandler = () => {
    this.isNativePlayerActive = false;
    if (this.active) {
      this.fillSlots(this.currentSessionId);
    }
  };

  private requestServerRefreshHandler = (event: Event) => {
    const customEvent = event as CustomEvent<{ serverName?: string }>;
    const serverName = customEvent.detail?.serverName;
    if (serverName) {
      console.log(`[BackgroundExtractor] [REFRESH_REQUESTED] Server ${serverName}`);
      penalizeServerWatchTime(serverName, "playback");
      this.refreshServer(serverName);
    }
  };

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener(
        "civettv:nativePlayerOpened",
        this.nativePlayerOpenedHandler,
      );
      window.addEventListener(
        "civettv:nativePlayerClosed",
        this.nativePlayerClosedHandler,
      );
      window.addEventListener(
        "civettv:requestServerRefresh",
        this.requestServerRefreshHandler,
      );
    }
  }

  private mediaGrabbedHandler = (event: Event) => {
    const customEvent = event as CustomEvent<{
      url?: string;
      originalUrl?: string;
      headers?: Record<string, string>;
      originalHeaders?: Record<string, string>;
      title?: string;
      serverName?: string;
      trackType?: "video" | "audio" | "subtitle";
      language?: string;
      label?: string;
      mimeType?: string;
    }>;
    const detail = customEvent.detail;
    if (!detail || !detail.url) return;

    this.handleStreamIntercepted(
      detail as {
        url: string;
        originalUrl?: string;
        headers?: Record<string, string>;
        originalHeaders?: Record<string, string>;
        title?: string;
        serverName?: string;
        trackType?: "video" | "audio" | "subtitle";
        language?: string;
        label?: string;
        mimeType?: string;
      },
    );
  };

  private messageHandler = (e: MessageEvent) => {
    try {
      const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      if (data?.type === "civettv:mediaGrabbed" && data.url) {
        let matchedServerName: string | undefined;
        for (const slot of this.activeSlots.values()) {
          if (slot.iframe && slot.iframe.contentWindow === e.source) {
            matchedServerName = slot.server.name;
            break;
          }
        }
        this.handleStreamIntercepted({
          url: data.url,
          originalUrl: data.url,
          serverName: matchedServerName,
          mimeType: data.mimeType || "application/x-mpegurl",
          trackType: "video",
          headers: data.headers || {},
          originalHeaders: data.headers || {},
        });
      }
    } catch {}
  };

  private extractionErrorHandler = (event: Event) => {
    const customEvent = event as CustomEvent<{
      url?: string;
      statusCode?: number;
      description?: string;
    }>;
    const detail = customEvent.detail;
    if (!detail || !detail.url) return;

    this.handleExtractionError(
      detail.url,
      detail.statusCode ?? 500,
      detail.description,
    );
  };

  /**
   * Starts background extraction for a movie or TV episode.
   */
  start(
    id: number,
    type: "movie" | "tv",
    season: number,
    episode: number,
    onStreamReady: StreamReadyCallback,
    onExhausted?: AllExhaustedCallback,
    options?: BackgroundExtractorOptions,
  ): void {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    // Clean up any existing extraction session
    this.stop();

    this.active = true;
    this.currentSessionId++;
    const sessionId = this.currentSessionId;
    this.onStreamReadyCb = onStreamReady;
    this.onExhaustedCb = onExhausted || null;
    this.options = options || {};
    this.currentMedia = { id, type, season, episode };
    this.currentMediaKey = `${id}:${type}:${season}:${episode}`;

    let store = this.sessionsByMediaKey.get(this.currentMediaKey);
    if (!store) {
      const cached = this.loadCachedSession(this.currentMediaKey);
      store = new MediaSessionStore(cached);
      this.sessionsByMediaKey.set(this.currentMediaKey, store);
    }
    this.sessionStore = store;

    // Notify Android bridge that background extraction is active (suppresses overlay HUD)
    try {
      (window as any).CivetBridge?.setBackgroundExtractionActive?.(true);
      (window as any).CivetBridge?.onExtractionStarted?.(id, type, season, episode);
      (window as any).CivetBridge?.fetchSubtitles?.(id, type, season, episode);
    } catch (e) {
      console.warn("Failed to notify CivetBridge of extraction start:", e);
    }

    // Determine target servers (keep all servers; watchtime sorting ranks them without blacklisting)
    const rawServers =
      this.options.servers ?? getServers(id, type, season, episode);
    const sortedServers = sortServersByStreamTime([...rawServers]);
    this.pendingQueue = sortedServers;

    // Attach media grabbed and extraction error event listeners
    window.addEventListener("civettv:mediaGrabbed", this.mediaGrabbedHandler);
    window.addEventListener(
      "civettv:extractionError",
      this.extractionErrorHandler,
    );
    window.addEventListener("message", this.messageHandler);

    this.getDiscoveredStreams().forEach((stream) => this.onStreamReadyCb?.(stream));
    this.broadcastTrackOptions();

    // Concurrently fetch subtitles via SubDL API
    subdlService
      .fetchSubtitles(id, type, season, episode)
      .then((subs) => {
        if (!this.active || this.currentSessionId !== sessionId) return;
        this.addSubtitleTracksBatch(subs);
      })
      .catch((err) => {
        console.warn("[BackgroundExtractor] SubDL subtitle fetch error:", err);
      });

    // Mount initial batch of iframes up to maxConcurrent
    this.fillSlots(sessionId);
    this.checkExhausted(sessionId);
  }

  /**
   * Stops extraction, removes all iframes from DOM, clears timeouts and unregisters listeners.
   */
  stop(): void {
    if (
      !this.active &&
      this.activeSlots.size === 0 &&
      this.pendingQueue.length === 0
    ) {
      return;
    }

    this.active = false;
    this.isNativePlayerActive = false;
    this.currentSessionId++;

    // Clear all timeouts and unmount all iframes
    for (const slot of this.activeSlots.values()) {
      window.clearTimeout(slot.timerId);
      this.cleanupIframe(slot.iframe);
    }
    this.activeSlots.clear();
    this.pendingQueue = [];

    // Remove event listeners
    if (typeof window !== "undefined") {
      window.removeEventListener(
        "civettv:mediaGrabbed",
        this.mediaGrabbedHandler,
      );
      window.removeEventListener(
        "civettv:extractionError",
        this.extractionErrorHandler,
      );
      window.removeEventListener("message", this.messageHandler);
      try {
        (window as any).CivetBridge?.setBackgroundExtractionActive?.(false);
      } catch (e) {
        console.warn("Failed to notify CivetBridge of extraction stop:", e);
      }
    }

    // Clean up container
    this.removeContainer();

    this.onStreamReadyCb = null;
    this.onExhaustedCb = null;
  }

  detachCallbacks(): void {
    this.onStreamReadyCb = null;
    this.onExhaustedCb = null;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getActiveCount(): number {
    return this.activeSlots.size;
  }

  public getQueueLength(): number {
    return this.pendingQueue.length;
  }

  public getVideoSources(): VideoSource[] {
    return this.sessionStore.getVideoSources();
  }

  public getAudioTracks(): AudioTrack[] {
    return this.sessionStore.getAudioTracks();
  }

  public getSubtitles(): SubtitleTrack[] {
    return this.sessionStore.getSubtitles();
  }

  public getVideoStreams(): ExtractedStream[] {
    return this.sessionStore.getVideoSources() as ExtractedStream[];
  }

  public getDiscoveredStreams(): ExtractedStream[] {
    return this.sessionStore.getAllTracks() as ExtractedStream[];
  }

  public clearDiscoveredStreams(): void {
    this.sessionsByMediaKey.clear();
    this.sessionStore = new MediaSessionStore();
    this.currentMediaKey = "";
    if (typeof window !== "undefined") {
      for (let index = window.sessionStorage.length - 1; index >= 0; index--) {
        const key = window.sessionStorage.key(index);
        if (key?.startsWith(DISCOVERED_STREAMS_KEY_PREFIX))
          window.sessionStorage.removeItem(key);
      }
    }
  }

  private loadCachedSession(mediaKey: string): MediaSessionTracks {
    const memory = this.sessionsByMediaKey.get(mediaKey);
    if (memory) return memory.toJSON();
    try {
      const stored = window.sessionStorage.getItem(
        `${DISCOVERED_STREAMS_KEY_PREFIX}${mediaKey}`,
      );
      if (!stored) {
        return { videoSources: [], audioTracks: [], subtitles: [] };
      }
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed)) {
        // Migration from legacy flat array format
        const store = new MediaSessionStore();
        for (const item of parsed) {
          if (item.trackType === "subtitle") {
            store.addSubtitleTrack({
              url: item.url,
              language: item.language,
              label: item.label,
              source: item.source || "embed",
              sourceServer: item.sourceServer || item.serverName || "External Subtitles",
              serverName: item.serverName || item.sourceServer || "External Subtitles",
              mimeType: item.mimeType,
              headers: item.headers,
            });
          } else if (item.trackType === "audio") {
            store.addAudioTrack({
              url: item.url,
              language: item.language,
              label: item.label,
              sourceServer: item.sourceServer || item.serverName || "Unknown",
              serverName: item.serverName || item.sourceServer || "Unknown",
              mimeType: item.mimeType,
              headers: item.headers,
            });
          } else {
            store.addVideoSource({
              serverName: item.serverName,
              url: item.url,
              headers: item.headers,
              title: item.title,
              timestamp: item.timestamp,
              mimeType: item.mimeType,
              quality: item.quality,
              qualities: item.qualities,
            });
          }
        }
        return store.toJSON();
      }
      if (parsed && typeof parsed === "object") {
        return {
          videoSources: Array.isArray(parsed.videoSources) ? parsed.videoSources : [],
          audioTracks: Array.isArray(parsed.audioTracks) ? parsed.audioTracks : [],
          subtitles: Array.isArray(parsed.subtitles) ? parsed.subtitles : [],
        };
      }
    } catch {}
    return { videoSources: [], audioTracks: [], subtitles: [] };
  }

  private persistCurrentSession(): void {
    if (!this.currentMediaKey) return;
    const sessionData = {
      ...this.sessionStore.toJSON(),
      tracks: this.sessionStore.getAllTracks(),
    };
    try {
      window.sessionStorage.setItem(
        `${DISCOVERED_STREAMS_KEY_PREFIX}${this.currentMediaKey}`,
        JSON.stringify(sessionData),
      );
    } catch (error) {
      console.warn("Failed to cache discovered streams for this session:", error);
    }
  }

  private getMaxConcurrent(): number {
    if (this.isNativePlayerActive) {
      return 1;
    }
    if (
      typeof this.options.maxConcurrent === "number" &&
      this.options.maxConcurrent > 0
    ) {
      return this.options.maxConcurrent;
    }
    try {
      const prefs = preferencesService.getPreferences();
      if (prefs?.maxConcurrentIframes && prefs.maxConcurrentIframes > 0) {
        return prefs.maxConcurrentIframes;
      }
    } catch {}
    return 2;
  }

  private getTimeoutMs(): number {
    if (
      typeof this.options.timeoutMs === "number" &&
      this.options.timeoutMs > 0
    ) {
      return this.options.timeoutMs;
    }
    try {
      const prefs = preferencesService.getPreferences();
      if (
        prefs?.extractionTimeoutSeconds &&
        prefs.extractionTimeoutSeconds > 0
      ) {
        return prefs.extractionTimeoutSeconds * 1000;
      }
    } catch {}
    return 60000;
  }

  private getOrCreateContainer(): HTMLElement | null {
    if (typeof document === "undefined" || !document.body) return null;
    let container = document.getElementById(CONTAINER_ID);
    if (!container) {
      container = document.createElement("div");
      container.id = CONTAINER_ID;
      container.style.cssText =
        "position:fixed;top:-9999px;left:-9999px;width:64px;height:64px;overflow:hidden;pointer-events:none;opacity:0.01;z-index:-999;";
      container.setAttribute("aria-hidden", "true");
      document.body.appendChild(container);
    }
    return container;
  }

  private removeContainer(): void {
    if (typeof document === "undefined") return;
    const container = document.getElementById(CONTAINER_ID);
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }

  private cleanupIframe(iframe: HTMLIFrameElement): void {
    try {
      iframe.src = "about:blank";
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    } catch {}
  }

  private createServerIframe(server: Server): HTMLIFrameElement {
    const iframe = document.createElement("iframe");
    iframe.style.cssText =
      "position:absolute;top:0;left:0;width:64px;height:64px;border:none;pointer-events:none;opacity:0.01;";
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    iframe.referrerPolicy = "no-referrer";
    iframe.setAttribute("referrerpolicy", "no-referrer");

    const extraction = server.extraction;
    if (extraction?.sandbox === false) {
      // Omit sandbox attribute (e.g. for anti-sandbox embed hosts)
    } else if (typeof extraction?.sandbox === "string") {
      iframe.setAttribute("sandbox", extraction.sandbox);
    } else {
      iframe.setAttribute(
        "sandbox",
        "allow-scripts allow-same-origin allow-forms allow-presentation",
      );
    }
    iframe.setAttribute(
      "allow",
      extraction?.allow ||
        "autoplay; fullscreen; encrypted-media; picture-in-picture",
    );
    iframe.setAttribute("data-server-name", server.name);

    iframe.onload = () => {
      try {
        const doc = iframe.contentDocument || iframe.contentWindow?.document;
        if (doc) {
          doc.querySelectorAll("video, audio").forEach((m: any) => {
            try {
              m.muted = true;
              m.volume = 0;
              m.defaultMuted = true;
            } catch {}
          });
        }
      } catch {}
    };

    return iframe;
  }

  public refreshServer(serverName: string): boolean {
    if (!serverName) return false;

    let server: Server | undefined;
    if (this.currentMedia) {
      const servers = getServers(
        this.currentMedia.id,
        this.currentMedia.type,
        this.currentMedia.season,
        this.currentMedia.episode,
      );
      server = servers.find(
        (s) => s.name.toLowerCase() === serverName.toLowerCase(),
      );
    }
    if (!server && this.options.servers) {
      server = this.options.servers.find(
        (s) => s.name.toLowerCase() === serverName.toLowerCase(),
      );
    }
    if (!server) {
      console.warn(`[BackgroundExtractor] [REFRESH] Unknown server ${serverName}`);
      return false;
    }

    const existingSlot = this.activeSlots.get(server.name);
    if (existingSlot) {
      window.clearTimeout(existingSlot.timerId);
      this.cleanupIframe(existingSlot.iframe);
      this.activeSlots.delete(server.name);
    }

    if (typeof window !== "undefined") {
      window.removeEventListener("civettv:mediaGrabbed", this.mediaGrabbedHandler);
      window.removeEventListener("civettv:extractionError", this.extractionErrorHandler);
      window.removeEventListener("message", this.messageHandler);
      window.addEventListener("civettv:mediaGrabbed", this.mediaGrabbedHandler);
      window.addEventListener("civettv:extractionError", this.extractionErrorHandler);
      window.addEventListener("message", this.messageHandler);
    }

    const container = this.getOrCreateContainer();
    if (!container) return false;

    this.sessionStore.markServerRefreshing(server.name);
    const iframe = this.createServerIframe(server);
    console.log(`[BackgroundExtractor] [REFRESH] Probing fresh stream for server ${server.name} (${server.url})`);

    container.appendChild(iframe);
    iframe.src = server.url;

    this.active = true;
    const sessionId = this.currentSessionId;
    const timeoutMs = this.getTimeoutMs();
    const timerId = window.setTimeout(() => {
      this.handleTimeout(server.name, sessionId);
    }, timeoutMs);

    this.activeSlots.set(server.name, {
      server,
      iframe,
      timerId,
      startTime: Date.now(),
    });

    return true;
  }

  private fillSlots(sessionId: number): void {
    if (!this.active || this.currentSessionId !== sessionId) return;

    const maxConcurrent = this.getMaxConcurrent();
    const timeoutMs = this.getTimeoutMs();
    const container = this.getOrCreateContainer();
    if (!container) return;

    while (
      this.activeSlots.size < maxConcurrent &&
      this.pendingQueue.length > 0
    ) {
      const server = this.pendingQueue.shift()!;
      const iframe = this.createServerIframe(server);

      console.log(`[BackgroundExtractor] [PROBING] ${server.name} (${server.url})`);

      container.appendChild(iframe);
      iframe.src = server.url;

      const timerId = window.setTimeout(() => {
        this.handleTimeout(server.name, sessionId);
      }, timeoutMs);

      this.activeSlots.set(server.name, {
        server,
        iframe,
        timerId,
        startTime: Date.now(),
      });
    }
  }

  private handleTimeout(serverName: string, sessionId: number): void {
    if (!this.active || this.currentSessionId !== sessionId) return;

    const slot = this.activeSlots.get(serverName);
    if (!slot) return;

    const elapsedSeconds = slot
      ? Math.round((Date.now() - slot.startTime) / 1000)
      : 0;

    console.log(
      `[BackgroundExtractor] [TIMEOUT] ${serverName} timed out after ${elapsedSeconds}s on ${this.currentMediaKey}`,
    );

    // Extraction sniffer timeout is title-specific: record missing media so we do not re-probe this title
    if (this.currentMedia) {
      recordServerMissingMedia(serverName, this.currentMediaKey);
    }
    penalizeServerWatchTime(serverName, "timeout");

    // Remove from active slots & clear timer
    this.activeSlots.delete(serverName);
    window.clearTimeout(slot.timerId);

    // Remove iframe from DOM immediately (critical for TV RAM)
    this.cleanupIframe(slot.iframe);

    // Advance queue: spawn next server iframe in the freed slot
    this.fillSlots(sessionId);
    this.checkExhausted(sessionId);
  }

  private handleExtractionError(
    url: string,
    statusCode: number,
    description?: string,
  ): void {
    if (!this.active) return;

    const matchedSlot = this.matchSlot({ url });
    if (!matchedSlot) return;

    // Never abort a slot that already found a stream or is settling
    if (
      matchedSlot.settling ||
      this.sessionStore.getVideoSources().some((s) => s.serverName === matchedSlot.server.name)
    ) {
      return;
    }

    const serverName = matchedSlot.server.name;
    const elapsedSeconds = Math.round(
      (Date.now() - matchedSlot.startTime) / 1000,
    );

    // Identify genuine dead server infrastructure failures:
    // - DNS resolution failure: -2 (WebView ERROR_HOST_LOOKUP) or ERR_NAME_NOT_RESOLVED
    // - Connection refused: -6 (WebView ERROR_CONNECT) or ERR_CONNECTION_REFUSED
    // - Unreachable host address: ERR_ADDRESS_UNREACHABLE
    // - HTTP 410 (Gone): permanent service decommissioning
    // - Cloudflare 521 (Web Server Down), 523 (Origin Unreachable), 525 (Origin SSL Handshake Failed)
    const descLower = (description || "").toLowerCase();
    const isHardDeadStatus =
      statusCode === -2 ||
      statusCode === -6 ||
      statusCode === 410 ||
      statusCode === 521 ||
      statusCode === 523 ||
      statusCode === 525 ||
      descLower.includes("err_name_not_resolved") ||
      descLower.includes("err_connection_refused") ||
      descLower.includes("err_address_unreachable") ||
      descLower.includes("dns lookup failure") ||
      descLower.includes("connection refused");

    // Check if error URL belongs to the server's own origin/host
    let isServerHost = false;
    let isNonFatalSubresource = false;
    try {
      const parsedError = new URL(url, matchedSlot.server.url);
      const serverHost = new URL(matchedSlot.server.url).hostname.toLowerCase();
      const errorHost = parsedError.hostname.toLowerCase();
      isServerHost =
        errorHost === serverHost ||
        errorHost.endsWith("." + serverHost) ||
        serverHost.endsWith("." + errorHost);

      const isAnalyticsSubdomain = /^(umami|stats|analytics|tracker|beacon|telemetry|log)\./i.test(errorHost);
      const isStaticAsset = /\.(js|css|json|jpe?g|png|webp|svg|ico|gif|vtt|srt|ass|woff2?|ttf|eot|otf)(\?|$)/i.test(parsedError.pathname);
      isNonFatalSubresource = isAnalyticsSubdomain || isStaticAsset;
    } catch {
      isServerHost = false;
    }

    const isHardDeadError = isHardDeadStatus && !isNonFatalSubresource;

    // Check if the failing URL is the root embed document URL itself (not a subresource or API)
    const isMainDocExact = url === matchedSlot.server.url;
    let isMainDocument = isMainDocExact;

    if (!isMainDocument) {
      try {
        const parsedUrl = new URL(url, matchedSlot.server.url);
        const parsedServer = new URL(matchedSlot.server.url);

        const sameOrigin = parsedUrl.origin.toLowerCase() === parsedServer.origin.toLowerCase();
        const normPath = (p: string) => p.toLowerCase().replace(/\/+$/, "") || "/";
        const samePath = normPath(parsedUrl.pathname) === normPath(parsedServer.pathname);
        const sameSearch = parsedUrl.search === parsedServer.search;

        const lowerUrl = url.toLowerCase();
        const isSubresourceOrApi =
          lowerUrl.includes("/api/") ||
          lowerUrl.includes("/ajax/") ||
          lowerUrl.includes("/source/") ||
          lowerUrl.includes("provider=") ||
          /\.(js|css|json|jpe?g|png|webp|svg|ico|gif|vtt|srt|ass|woff2?|ttf|eot|otf|m3u8|mp4|ts|m4s)(\?|$)/i.test(parsedUrl.pathname);

        if (sameOrigin && samePath && sameSearch && !isSubresourceOrApi) {
          isMainDocument = true;
        }
      } catch {
        isMainDocument = false;
      }
    }

    if (isHardDeadError && isServerHost) {
      console.log(
        `[BackgroundExtractor] [FAST-FAIL] ${serverName} hard dead error ${statusCode} (${description || ""}) after ${elapsedSeconds}s (${url})`,
      );
      recordServerFailure(serverName);
      penalizeServerWatchTime(serverName, "dead");
      if (this.currentMedia) {
        recordServerMissingMedia(serverName, this.currentMediaKey);
      }
    } else if (isMainDocument) {
      console.log(
        `[BackgroundExtractor] [FAST-FAIL] ${serverName} main document error ${statusCode} (${description || ""}) after ${elapsedSeconds}s (${url})`,
      );
      if (statusCode === 404) {
        if (this.currentMedia) {
          recordServerMissingMedia(serverName, this.currentMedia.id);
          recordServerMissingMedia(serverName, this.currentMediaKey);
        }
      } else {
        // 403 (bot check/referer guard), 429 (rate limit), 500/502/503/504 (temporary server glitch)
        penalizeServerWatchTime(serverName, "timeout");
        if (this.currentMedia) {
          recordServerMissingMedia(serverName, this.currentMediaKey);
        }
      }
    } else {
      // Subresource / secondary API request failure: do not fast-fail the slot.
      // Allow embed player script to try fallback providers or let the slot timeout naturally.
      return;
    }

    const sessionId = this.currentSessionId;

    // Remove from active slots & clear timer
    this.activeSlots.delete(serverName);
    window.clearTimeout(matchedSlot.timerId);

    // Remove iframe from DOM immediately
    this.cleanupIframe(matchedSlot.iframe);

    // Advance queue: immediately fill slot with next candidate server
    this.fillSlots(sessionId);
    this.checkExhausted(sessionId);
  }

  private matchSlot(detail: {
    url: string;
    originalUrl?: string;
    headers?: Record<string, string>;
    originalHeaders?: Record<string, string>;
    title?: string;
    serverName?: string;
  }): ActiveSlot | undefined {
    // 1. Direct serverName match
    if (detail.serverName) {
      if (this.activeSlots.has(detail.serverName)) {
        return this.activeSlots.get(detail.serverName);
      }
      const lower = detail.serverName.toLowerCase();
      for (const slot of this.activeSlots.values()) {
        if (slot.server.name.toLowerCase() === lower) {
          return slot;
        }
      }
    }

    // 2. Referer or Origin header match (prioritize originalHeaders to match source embed iframe)
    const refererCandidates = [
      detail.originalHeaders?.Referer,
      detail.originalHeaders?.referer,
      detail.originalHeaders?.Origin,
      detail.originalHeaders?.origin,
      detail.headers?.Referer,
      detail.headers?.referer,
      detail.headers?.Origin,
      detail.headers?.origin,
    ].filter(Boolean) as string[];

    for (const referer of refererCandidates) {
      try {
        const refUrl = new URL(referer);
        for (const slot of this.activeSlots.values()) {
          try {
            const sUrl = new URL(slot.server.url);
            if (
              refUrl.hostname === sUrl.hostname ||
              refUrl.origin === sUrl.origin ||
              sUrl.hostname.includes(refUrl.hostname) ||
              refUrl.hostname.includes(sUrl.hostname)
            ) {
              return slot;
            }
          } catch {
            if (slot.server.url.includes(refUrl.hostname)) {
              return slot;
            }
          }
        }
      } catch {
        for (const slot of this.activeSlots.values()) {
          if (
            slot.server.url.includes(referer) ||
            referer.includes(slot.server.name.toLowerCase())
          ) {
            return slot;
          }
        }
      }
    }

    // 3. Custom server extraction pattern match (from JSON config)
    const urlsToTest = [detail.originalUrl, detail.url].filter(Boolean) as string[];
    for (const slot of this.activeSlots.values()) {
      const patterns = slot.server.extraction?.patterns;
      if (patterns?.exclude) {
        const isExcluded = patterns.exclude.some((pat) =>
          urlsToTest.some((u) => {
            try {
              return new RegExp(pat, "i").test(u);
            } catch {
              return false;
            }
          }),
        );
        if (isExcluded) continue;
      }
      if (patterns?.include) {
        const isIncluded = patterns.include.some((pat) =>
          urlsToTest.some((u) => {
            try {
              return new RegExp(pat, "i").test(u);
            } catch {
              return false;
            }
          }),
        );
        if (isIncluded) {
          return slot;
        }
      }
    }

    // 4. Stream URL or Original URL domain match
    for (const testUrl of urlsToTest) {
      try {
        const mediaUrl = new URL(testUrl);
        for (const slot of this.activeSlots.values()) {
          try {
            const sUrl = new URL(slot.server.url);
            if (
              mediaUrl.hostname === sUrl.hostname ||
              mediaUrl.origin === sUrl.origin ||
              sUrl.hostname.includes(mediaUrl.hostname) ||
              mediaUrl.hostname.includes(sUrl.hostname) ||
              slot.server.url.includes(mediaUrl.hostname) ||
              testUrl.includes(sUrl.hostname)
            ) {
              return slot;
            }
          } catch {}
        }
      } catch {}
    }

    // 4. Server name in URL check
    for (const slot of this.activeSlots.values()) {
      const serverKey = slot.server.name.toLowerCase().replace(/[^a-z0-9]/g, "");
      for (const testUrl of urlsToTest) {
        if (serverKey.length >= 4 && testUrl.toLowerCase().includes(serverKey)) {
          return slot;
        }
      }
    }

    // No blind FIFO fallback: return undefined if no matching active slot
    return undefined;
  }

  private handleStreamIntercepted(detail: {
    url: string;
    originalUrl?: string;
    headers?: Record<string, string>;
    originalHeaders?: Record<string, string>;
    title?: string;
    serverName?: string;
    trackType?: "video" | "audio" | "subtitle";
    language?: string;
    label?: string;
    mimeType?: string;
  }): void {
    if (!this.active || this.activeSlots.size === 0) return;

    const matchedSlot = this.matchSlot(detail);
    if (!matchedSlot) return;

    const { server } = matchedSlot;

    let trackType = detail.trackType;
    if (isAudioUrl(detail.url)) {
      trackType = "audio";
    } else if (isSubtitleUrl(detail.url)) {
      trackType = "subtitle";
    } else if (isVideoUrl(detail.url, detail.mimeType)) {
      trackType = "video";
    } else if (trackType === "video" && !isVideoUrl(detail.url, detail.mimeType)) {
      // Discard invalid or non-media URLs falsely flagged as video
      return;
    } else if (!trackType) {
      const lowerMime = (detail.mimeType || "").toLowerCase();
      if (
        lowerMime.includes("vtt") ||
        lowerMime.includes("subrip") ||
        lowerMime.includes("subtitle")
      ) {
        trackType = "subtitle";
      } else if (lowerMime.includes("audio")) {
        trackType = "audio";
      } else if (isVideoUrl(detail.url, detail.mimeType)) {
        trackType = "video";
      } else {
        return;
      }
    }

    const defaultHeaders: Record<string, string> = {};
    const embedUrl = matchedSlot.server?.url || matchedSlot.iframe?.src;
    if (embedUrl) {
      try {
        const parsedEmbed = new URL(embedUrl);
        defaultHeaders["Referer"] = embedUrl;
        defaultHeaders["Origin"] = parsedEmbed.origin;
      } catch {}
    }

    let streamForCallback: ExtractedStream | null = null;
    const effectiveHeaders = sanitizeMediaHeaders({
      ...defaultHeaders,
      ...(server.extraction?.headers || {}),
      ...(detail.headers || {}),
    });

    if (trackType === "video") {
      const { added, source } = this.sessionStore.addVideoSource({
        serverName: server.name,
        url: detail.url,
        headers: effectiveHeaders,
        title: detail.title,
        timestamp: Date.now(),
        mimeType: detail.mimeType,
      });

      if (!added) {
        // Video stream already exists for this server; updated qualities instead of creating duplicate servers
        this.persistCurrentSession();
        this.broadcastTrackOptions();
        return;
      }
      console.log(`[BackgroundExtractor] [EXTRACTED] ${server.name} -> ${detail.url}`);
      recordServerSuccess(server.name);
      streamForCallback = source as ExtractedStream;

      getExtractor(server.name).then((extractor) => {
        if (extractor?.parseManifest && (detail as any).manifestContent) {
          const parsed = extractor.parseManifest(detail.url, (detail as any).manifestContent);
          if (parsed?.audioTracks && parsed.audioTracks.length > 0) {
            for (const audio of parsed.audioTracks) {
              this.sessionStore.addAudioTrack(audio);
            }
            this.broadcastTrackOptions();
            this.persistCurrentSession();
          }
        }
      }).catch(() => {});

      // When a server gets a video stream, give it a 1000ms settle window to capture any concurrent subtitle tracks,
      // then tear down that specific slot's iframe and advance the queue.
      if (!matchedSlot.settling) {
        matchedSlot.settling = true;
        window.clearTimeout(matchedSlot.timerId);
        const sessionId = this.currentSessionId;
        const serverName = server.name;
        matchedSlot.timerId = window.setTimeout(() => {
          if (!this.active || this.currentSessionId !== sessionId) return;
          const currentSlot = this.activeSlots.get(serverName);
          if (!currentSlot) return;

          this.activeSlots.delete(serverName);
          this.cleanupIframe(currentSlot.iframe);

          this.fillSlots(sessionId);
          this.checkExhausted(sessionId);
        }, 1000);
      }
    } else if (trackType === "audio") {
      const { added, track } = this.sessionStore.addAudioTrack({
        sourceServer: server.name,
        serverName: server.name,
        url: detail.url,
        language: detail.language,
        label: detail.label,
        mimeType: detail.mimeType,
        headers: effectiveHeaders,
      });

      if (!added) return;
      streamForCallback = track as ExtractedStream;
    } else if (trackType === "subtitle") {
      const { added, track } = this.sessionStore.addSubtitleTrack({
        sourceServer: server.name,
        serverName: server.name,
        source: "embed",
        url: detail.url,
        language: detail.language,
        label: detail.label,
        mimeType: detail.mimeType,
        headers: effectiveHeaders,
      });

      if (!added) return;
      streamForCallback = track as ExtractedStream;
    }

    if (!streamForCallback) return;

    this.persistCurrentSession();
    this.broadcastTrackOptions();

    // Trigger onStreamReady callback
    try {
      this.onStreamReadyCb?.(streamForCallback);
    } catch (e) {
      console.error("Error in onStreamReady callback:", e);
    }

    // Also dispatch CustomEvent
    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(
          new CustomEvent("civettv:streamReady", {
            detail: streamForCallback,
          }),
        );
        window.dispatchEvent(
          new CustomEvent("civettv:streamRefreshed", {
            detail: streamForCallback,
          }),
        );
      } catch {}
    }

    // If stopOnFirstMatch requested and this is a playable video stream, stop now
    if (
      this.options.stopOnFirstMatch &&
      trackType === "video"
    ) {
      this.stop();
      return;
    }
  }

  /**
   * Adds an external subtitle track (e.g. from OpenSubtitles/SubDL or native APK).
   */
  addSubtitleTrack(subtitle: {
    url: string;
    language?: string;
    label?: string;
    serverName?: string;
    headers?: Record<string, string>;
    mimeType?: string;
    source?: "embed" | "subdl" | "external";
  }): void {
    if (!this.currentMediaKey) return;
    const sourceServer = subtitle.serverName || "External Subtitles";
    const source =
      subtitle.source ||
      (sourceServer.toLowerCase() === "subdl" ? "subdl" : "external");

    const { added, track } = this.sessionStore.addSubtitleTrack({
      url: subtitle.url,
      language: subtitle.language,
      label: subtitle.label,
      source,
      sourceServer,
      serverName: sourceServer,
      headers: subtitle.headers,
      mimeType: subtitle.mimeType || "text/vtt",
    });

    if (!added) return;

    this.persistCurrentSession();
    this.broadcastTrackOptions();

    if (typeof window !== "undefined") {
      try {
        window.dispatchEvent(
          new CustomEvent("civettv:streamReady", {
            detail: track as ExtractedStream,
          }),
        );
      } catch {}
    }
  }

  public addSubtitleTracksBatch(
    subtitlesList: Array<{
      url: string;
      language?: string;
      label?: string;
      serverName?: string;
      headers?: Record<string, string>;
      mimeType?: string;
      source?: "embed" | "subdl" | "external";
    }>,
  ): void {
    if (!this.currentMediaKey || !Array.isArray(subtitlesList) || subtitlesList.length === 0) return;
    let anyAdded = false;
    for (const subtitle of subtitlesList) {
      if (!subtitle || !subtitle.url) continue;
      const sourceServer = subtitle.serverName || "External Subtitles";
      const source =
        subtitle.source ||
        (sourceServer.toLowerCase() === "subdl" ? "subdl" : "external");

      const { added, track } = this.sessionStore.addSubtitleTrack({
        url: subtitle.url,
        language: subtitle.language,
        label: subtitle.label,
        source,
        sourceServer,
        serverName: sourceServer,
        headers: subtitle.headers,
        mimeType: subtitle.mimeType || "text/vtt",
      });

      if (added) {
        anyAdded = true;
        if (typeof window !== "undefined") {
          try {
            window.dispatchEvent(
              new CustomEvent("civettv:streamReady", {
                detail: track as ExtractedStream,
              }),
            );
          } catch {}
        }
      }
    }

    if (anyAdded) {
      this.persistCurrentSession();
      this.broadcastTrackOptions();
    }
  }

  private broadcastTrackOptions(): void {
    if (!this.currentMedia || typeof window === "undefined") return;
    const videoSources = this.sessionStore.getVideoSources();
    const audioTracks = this.sessionStore.getAudioTracks();
    const subtitles = this.sessionStore.getSubtitles();
    const tracks = this.sessionStore.getAllTracks() as ExtractedStream[];

    const payload = JSON.stringify({
      ...this.currentMedia,
      videoSources,
      audioTracks,
      subtitles,
      tracks,
    });
    try {
      window.dispatchEvent(
        new CustomEvent("civettv:trackOptionsUpdated", {
          detail: JSON.parse(payload),
        }),
      );
      (window as any).CivetBridge?.updateTrackOptions?.(payload);
    } catch (error) {
      console.warn("Failed to update native track options:", error);
    }
  }

  private checkExhausted(sessionId: number): void {
    if (!this.active || this.currentSessionId !== sessionId) return;

    if (this.activeSlots.size === 0 && this.pendingQueue.length === 0) {
      const streamsCount = this.sessionStore.getAllTracks().length;

      // Notify exhausted callback
      try {
        this.onExhaustedCb?.();
      } catch (e) {
        console.error("Error in onExhausted callback:", e);
      }

      // Notify window event
      if (typeof window !== "undefined") {
        if (streamsCount === 0) {
          if (!networkService.isOnline()) {
            window.dispatchEvent(new CustomEvent("civettv:offlineDetected"));
          } else {
            networkService.checkOnline(2000).then((isOnline) => {
              if (!isOnline && typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("civettv:offlineDetected"));
              }
            });
          }
        }
        try {
          window.dispatchEvent(
            new CustomEvent("civettv:extractionComplete", {
              detail: {
                streamsCount,
                discoveredStreams: this.getDiscoveredStreams(),
                videoSources: this.getVideoSources(),
                audioTracks: this.getAudioTracks(),
                subtitles: this.getSubtitles(),
              },
            }),
          );
        } catch {}
      }

      // Mark extraction inactive on Android bridge
      try {
        (window as any).CivetBridge?.setBackgroundExtractionActive?.(false);
      } catch {}

      window.removeEventListener(
        "civettv:mediaGrabbed",
        this.mediaGrabbedHandler,
      );
      window.removeEventListener(
        "civettv:extractionError",
        this.extractionErrorHandler,
      );
      window.removeEventListener("message", this.messageHandler);

      this.active = false;
      this.onStreamReadyCb = null;
      this.onExhaustedCb = null;
      this.removeContainer();
    }
  }
}

export const backgroundExtractor = new BackgroundExtractorService();
export default backgroundExtractor;
