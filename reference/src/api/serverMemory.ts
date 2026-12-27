import { storageService } from "../services/storage";
import { profileService } from "../services/profileService";
import { networkService } from "../services/networkService";

const STREAM_TIME_KEY = "civettv_server_stream_time";
const LATENCY_KEY = "civettv_server_latencies";
const FAILURES_KEY = "civettv_server_failures";
const FAILED_SECONDS_KEY = "civettv_server_failed_seconds";
const REAWAKENED_KEY = "civettv_reawakened_servers";
export const MISSING_MEDIA_KEY = "civettv_server_missing_media";

const serverMissingMediaMap = new Map<string, Set<string>>();

export const DEFAULT_DEAD_FAILURE_THRESHOLD = 5;
export const DEFAULT_MIN_TIMEOUT_SECONDS = 30;

function getScopedKey(baseKey: string): string {
  const profileId = profileService.getActiveProfileId();
  return profileId === "default" ? baseKey : `${baseKey}_${profileId}`;
}

export function getServerFailures(): Record<string, number> {
  const data = storageService.get<Record<string, number>>(
    getScopedKey(FAILURES_KEY),
    {},
  );
  return data && typeof data === "object" ? data : {};
}

export function getServerFailedSeconds(): Record<string, number> {
  const data = storageService.get<Record<string, number>>(
    getScopedKey(FAILED_SECONDS_KEY),
    {},
  );
  return data && typeof data === "object" ? data : {};
}

export function getServerMissingMedia(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const [serverName, mediaSet] of serverMissingMediaMap.entries()) {
    result[serverName] = Array.from(mediaSet);
  }
  return result;
}

export function recordServerMissingMedia(
  serverName: string,
  mediaId: string | number,
): void {
  if (!serverName || !mediaId) return;
  const strId = String(mediaId);
  let mediaSet = serverMissingMediaMap.get(serverName);
  if (!mediaSet) {
    mediaSet = new Set<string>();
    serverMissingMediaMap.set(serverName, mediaSet);
  }
  mediaSet.add(strId);
}

export function isServerMissingMedia(
  serverName: string,
  mediaId: string | number,
): boolean {
  if (!serverName || !mediaId) return false;
  const mediaSet = serverMissingMediaMap.get(serverName);
  return mediaSet ? mediaSet.has(String(mediaId)) : false;
}

export function clearServerMissingMedia(): void {
  serverMissingMediaMap.clear();
  storageService.remove(getScopedKey(MISSING_MEDIA_KEY));
}

export function recordServerTimeout(
  serverName: string,
  elapsedSeconds: number,
  minConsiderTimeoutSeconds = DEFAULT_MIN_TIMEOUT_SECONDS,
): { failureCount: number; isDead: boolean } {
  if (!serverName) return { failureCount: 0, isDead: false };

  // Guard: if client network is down, pause server failure scoring completely
  if (!networkService.isOnline()) {
    const failures = getServerFailures()[serverName] || 0;
    return { failureCount: failures, isDead: false };
  }

  // Only consider timeouts that exceeded the minimum threshold (default: 30s)
  if (elapsedSeconds < minConsiderTimeoutSeconds) {
    const failures = getServerFailures()[serverName] || 0;
    return { failureCount: failures, isDead: false };
  }

  // Keep failedSeconds in storage for informational / metrics display
  const failedMap = getServerFailedSeconds();
  failedMap[serverName] = (failedMap[serverName] || 0) + elapsedSeconds;
  storageService.set(getScopedKey(FAILED_SECONDS_KEY), failedMap);

  const failCountMap = getServerFailures();
  const newCount = (failCountMap[serverName] || 0) + 1;
  failCountMap[serverName] = newCount;
  storageService.set(getScopedKey(FAILURES_KEY), failCountMap);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("civettv:serverHealthUpdated", {
        detail: {
          serverName,
          failures: newCount,
          isDead: false,
        },
      }),
    );
  }

  return {
    failureCount: newCount,
    isDead: false,
  };
}

export function recordServerFailure(serverName: string): number {
  if (!networkService.isOnline()) {
    return getServerFailures()[serverName] || 0;
  }
  return recordServerTimeout(serverName, 30, 0).failureCount;
}

export function recordServerSuccess(serverName: string): void {
  if (!serverName) return;
  const failCountMap = getServerFailures();
  const failedMap = getServerFailedSeconds();

  if (failCountMap[serverName] || failedMap[serverName]) {
    delete failCountMap[serverName];
    delete failedMap[serverName];
    storageService.set(getScopedKey(FAILURES_KEY), failCountMap);
    storageService.set(getScopedKey(FAILED_SECONDS_KEY), failedMap);

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:serverHealthUpdated", {
          detail: { serverName, failures: 0, isDead: false },
        }),
      );
    }
  }
}

export function isServerDead(
  _serverName?: string,
  _thresholdFailures?: number,
): boolean {
  return false;
}

export function getDeadServerNames(_thresholdFailures?: number): string[] {
  return [];
}

export function getReawakenedServers(): Record<string, boolean> {
  return {};
}

export function isServerReawakened(_serverName: string): boolean {
  return false;
}

export function reawakenServer(_serverName: string): void {
  // No-op: dead server blacklisting removed
}

export function reawakenAllServers(_thresholdFailures?: number): void {
  // No-op: dead server blacklisting removed
}

export function clearServerFailures(): void {
  resetServerMemoryCache();
  storageService.remove(getScopedKey(FAILURES_KEY));
  storageService.remove(getScopedKey(FAILED_SECONDS_KEY));
  storageService.remove(getScopedKey(REAWAKENED_KEY));
  clearServerMissingMedia();
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("civettv:serverHealthUpdated", {
        detail: { cleared: true },
      }),
    );
  }
}

let streamTimesDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingStreamTimesKey: string | null = null;
let pendingStreamTimesData: Record<string, number> | null = null;

let latenciesDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let pendingLatenciesKey: string | null = null;
let pendingLatenciesData: Record<string, number> | null = null;

export function resetServerMemoryCache(): void {
  if (streamTimesDebounceTimer !== null) {
    clearTimeout(streamTimesDebounceTimer);
    streamTimesDebounceTimer = null;
  }
  if (latenciesDebounceTimer !== null) {
    clearTimeout(latenciesDebounceTimer);
    latenciesDebounceTimer = null;
  }
  pendingStreamTimesKey = null;
  pendingStreamTimesData = null;
  pendingLatenciesKey = null;
  pendingLatenciesData = null;
}

export function flushPendingServerMemory(): void {
  if (streamTimesDebounceTimer !== null) {
    clearTimeout(streamTimesDebounceTimer);
    streamTimesDebounceTimer = null;
    if (pendingStreamTimesKey && pendingStreamTimesData) {
      storageService.set(pendingStreamTimesKey, pendingStreamTimesData);
    }
    pendingStreamTimesKey = null;
    pendingStreamTimesData = null;
  }
  if (latenciesDebounceTimer !== null) {
    clearTimeout(latenciesDebounceTimer);
    latenciesDebounceTimer = null;
    if (pendingLatenciesKey && pendingLatenciesData) {
      storageService.set(pendingLatenciesKey, pendingLatenciesData);
    }
    pendingLatenciesKey = null;
    pendingLatenciesData = null;
  }
}

export function clearServerStreamTimes(): void {
  if (streamTimesDebounceTimer !== null) {
    clearTimeout(streamTimesDebounceTimer);
    streamTimesDebounceTimer = null;
  }
  pendingStreamTimesKey = null;
  pendingStreamTimesData = null;
  storageService.remove(getScopedKey(STREAM_TIME_KEY));
}

export function getServerStreamTimes(): Record<string, number> {
  if (streamTimesDebounceTimer !== null && pendingStreamTimesData !== null) {
    return { ...pendingStreamTimesData };
  }
  const times = storageService.get<Record<string, number>>(
    getScopedKey(STREAM_TIME_KEY),
    {},
  );
  return times && typeof times === "object" ? { ...times } : {};
}

export function getServerStreamTimeSeconds(serverName: string): number {
  return getServerStreamTimes()[serverName] || 0;
}

export function setServerStreamTime(
  serverName: string,
  newTime: number,
): void {
  if (!serverName || !Number.isFinite(newTime)) return;
  const current = getServerStreamTimes();
  current[serverName] = newTime;

  const currentSnapshot = { ...current };
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("civettv:serverStreamTimeUpdated", { detail: currentSnapshot }),
    );
  }

  const targetKey = getScopedKey(STREAM_TIME_KEY);
  pendingStreamTimesKey = targetKey;
  pendingStreamTimesData = currentSnapshot;

  if (streamTimesDebounceTimer !== null) {
    clearTimeout(streamTimesDebounceTimer);
  }
  streamTimesDebounceTimer = setTimeout(() => {
    streamTimesDebounceTimer = null;
    if (pendingStreamTimesKey && pendingStreamTimesData) {
      storageService.set(pendingStreamTimesKey, pendingStreamTimesData);
    }
    pendingStreamTimesKey = null;
    pendingStreamTimesData = null;
  }, 2000);
}

export function penalizeServerWatchTime(
  serverName: string,
  errorType: "dead" | "playback" | "timeout",
): number {
  if (!serverName) return 0;
  const times = getServerStreamTimes();
  const current = times[serverName] ?? 0;

  let updated: number;
  if (errorType === "dead") {
    // Physical infrastructure is down (DNS dead, CF 521/523/525, HTTP 410) -> demote behind untouched servers
    updated = -1000;
  } else if (current > 0) {
    // Proven server with historical watchtime:
    // Playback crash: halve watchtime (0.50)
    // Timeout/glitch: reduce by 25% (0.75)
    // Asymmetric floor at +1s guarantees it NEVER falls below untouched (0s) or dead (-1000s) servers
    const multiplier = errorType === "playback" ? 0.50 : 0.75;
    updated = Math.max(1, Math.round(current * multiplier));
  } else {
    // Never worked (0s or already negative) and failed again -> demote to dead tier
    updated = -1000;
  }

  setServerStreamTime(serverName, updated);
  return updated;
}

export function recordServerStreamTime(
  serverName: string,
  elapsedSeconds: number,
): void {
  if (!serverName || !Number.isFinite(elapsedSeconds) || elapsedSeconds <= 0)
    return;
  const current = getServerStreamTimes();
  current[serverName] = (current[serverName] || 0) + elapsedSeconds;

  const currentSnapshot = { ...current };
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("civettv:serverStreamTimeUpdated", { detail: currentSnapshot }),
    );
  }

  // Debounce storage writes by 2 seconds to protect TV storage/CPU during continuous playback ticks
  const targetKey = getScopedKey(STREAM_TIME_KEY);
  pendingStreamTimesKey = targetKey;
  pendingStreamTimesData = currentSnapshot;

  if (streamTimesDebounceTimer !== null) {
    clearTimeout(streamTimesDebounceTimer);
  }
  streamTimesDebounceTimer = setTimeout(() => {
    streamTimesDebounceTimer = null;
    if (pendingStreamTimesKey && pendingStreamTimesData) {
      storageService.set(pendingStreamTimesKey, pendingStreamTimesData);
    }
    pendingStreamTimesKey = null;
    pendingStreamTimesData = null;
  }, 2000);
}

export function sortServersByStreamTime<T extends { name: string }>(
  servers: T[],
): T[] {
  const times = getServerStreamTimes();
  return servers
    .map((server, index) => ({
      server,
      index,
    }))
    .sort((a, b) => {
      const timeA = times[a.server.name] ?? 0;
      const timeB = times[b.server.name] ?? 0;
      return timeB - timeA || a.index - b.index;
    })
    .map(({ server }) => server);
}

let activePlaybackStop: (() => void) | null = null;

export function stopServerStreamTimeTracking(): void {
  activePlaybackStop?.();
  activePlaybackStop = null;
}

export function startServerStreamTimeTracking(serverName: string): () => void {
  stopServerStreamTimeTracking();
  if (!serverName || typeof window === "undefined") return () => {};

  let lastRecordedAt = Date.now();
  const timer = window.setInterval(() => {
    const now = Date.now();
    const elapsedSeconds = (now - lastRecordedAt) / 1000;
    lastRecordedAt = now;
    recordServerStreamTime(serverName, elapsedSeconds);
  }, 1000);

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    window.clearInterval(timer);
    const elapsedSeconds = (Date.now() - lastRecordedAt) / 1000;
    if (elapsedSeconds > 0) recordServerStreamTime(serverName, elapsedSeconds);
    if (activePlaybackStop === stop) activePlaybackStop = null;
  };
  activePlaybackStop = stop;
  return stop;
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    flushPendingServerMemory();
  });
  window.addEventListener("civettv:beforeProfileChanged", () => {
    flushPendingServerMemory();
  });
  window.addEventListener(
    "civettv:nativePlayerClosed",
    () => {
      stopServerStreamTimeTracking();
      flushPendingServerMemory();
    },
  );
  window.addEventListener("civettv:serverPlaybackTime", (event: Event) => {
    const { serverName, elapsedSeconds } =
      (event as CustomEvent<{ serverName?: string; elapsedSeconds?: number }>)
        .detail || {};
    if (serverName && typeof elapsedSeconds === "number") {
      recordServerStreamTime(serverName, elapsedSeconds);
    }
  });
  window.addEventListener("civettv:profileChanged", () => {
    resetServerMemoryCache();
    stopServerStreamTimeTracking();
    if (typeof window.dispatchEvent === "function") {
      window.dispatchEvent(
        new CustomEvent("civettv:serverHealthUpdated", {
          detail: { profileChanged: true },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("civettv:serverStreamTimeUpdated", {
          detail: getServerStreamTimes(),
        }),
      );
    }
  });
}

export function getServerLatencies(): Record<string, number> {
  if (latenciesDebounceTimer !== null && pendingLatenciesData !== null) {
    return { ...pendingLatenciesData };
  }
  const map = storageService.get<Record<string, number>>(
    getScopedKey(LATENCY_KEY),
    {},
  );
  return map && typeof map === "object" ? { ...map } : {};
}

export function recordServerLatency(
  serverName: string,
  latencyMs: number,
): void {
  if (!serverName) {
    return;
  }
  const map = getServerLatencies();
  map[serverName] = latencyMs;
  const snapshot = { ...map };

  // Debounce rapid server latency probe writes by 2 seconds
  const targetKey = getScopedKey(LATENCY_KEY);
  pendingLatenciesKey = targetKey;
  pendingLatenciesData = snapshot;

  if (latenciesDebounceTimer !== null) {
    clearTimeout(latenciesDebounceTimer);
  }
  latenciesDebounceTimer = setTimeout(() => {
    latenciesDebounceTimer = null;
    if (pendingLatenciesKey && pendingLatenciesData) {
      storageService.set(pendingLatenciesKey, pendingLatenciesData);
    }
    pendingLatenciesKey = null;
    pendingLatenciesData = null;
  }, 2000);
}

export function clearServerLatencies(): void {
  if (latenciesDebounceTimer !== null) {
    clearTimeout(latenciesDebounceTimer);
    latenciesDebounceTimer = null;
  }
  pendingLatenciesKey = null;
  pendingLatenciesData = null;
  storageService.remove(getScopedKey(LATENCY_KEY));
}

/**
 * Computes dynamic green-to-red button color styles based on how fast the server
 * was verified online (verification latency in ms).
 * - Fast (< 300ms): Emerald Green (Hue 140)
 * - Good (600ms): Green (Hue 125)
 * - Medium (1500ms): Lime/Yellow (Hue 90)
 * - Moderate (2500ms): Amber (Hue 60)
 * - Slow (3500ms): Orange (Hue 30)
 * - Very slow (>= 5000ms): Red (Hue 0)
 */
export function getLatencyColor(latencyMs?: number): {
  border: string;
  bg: string;
  accent: string;
} | null {
  if (typeof latencyMs !== "number" || latencyMs <= 0) {
    return null;
  }

  const clamped = Math.min(Math.max(latencyMs, 200), 5000);
  const ratio = (clamped - 200) / 4800; // 0.0 (fastest) to 1.0 (slowest)
  const hue = Math.round(140 - ratio * 140);

  return {
    accent: `hsl(${hue}, 85%, 55%)`,
    border: `hsla(${hue}, 85%, 45%, 0.65)`,
    bg: `hsla(${hue}, 85%, 18%, 0.22)`,
  };
}
