import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { storageService } from "../services/storage";
import {
  getServerStreamTimeSeconds,
  recordServerStreamTime,
  setServerStreamTime,
  penalizeServerWatchTime,
  sortServersByStreamTime,
  startServerStreamTimeTracking,
  stopServerStreamTimeTracking,
  recordServerTimeout,
  isServerDead,
  getDeadServerNames,
  reawakenServer,
  reawakenAllServers,
  clearServerFailures,
  resetServerMemoryCache,
  DEFAULT_MIN_TIMEOUT_SECONDS,
  MISSING_MEDIA_KEY,
  getServerMissingMedia,
  recordServerMissingMedia,
  isServerMissingMedia,
  clearServerMissingMedia,
} from "../api/serverMemory";

describe("Server stream-time memory", () => {
  beforeEach(() => {
    stopServerStreamTimeTracking();
    clearServerFailures();
    resetServerMemoryCache();
    clearServerMissingMedia();
    localStorage.clear();
  });

  afterEach(() => {
    stopServerStreamTimeTracking();
    resetServerMemoryCache();
    vi.useRealTimers();
  });

  it("defaults each server to zero seconds", () => {
    expect(getServerStreamTimeSeconds("CineSrc")).toBe(0);
  });

  it("accumulates elapsed seconds for each server", () => {
    recordServerStreamTime("CineSrc", 60);
    recordServerStreamTime("CineSrc", 30);
    expect(getServerStreamTimeSeconds("CineSrc")).toBe(90);
  });

  it("tracks elapsed playback time and accepts native ExoPlayer progress", () => {
    vi.useFakeTimers();
    const stop = startServerStreamTimeTracking("CineSrc");
    vi.advanceTimersByTime(3500);
    stop();

    window.dispatchEvent(
      new CustomEvent("civettv:serverPlaybackTime", {
        detail: { serverName: "EmbedBandit", elapsedSeconds: 60 },
      }),
    );

    expect(getServerStreamTimeSeconds("CineSrc")).toBe(3.5);
    expect(getServerStreamTimeSeconds("EmbedBandit")).toBe(60);
  });

  it("sorts by descending stream time and preserves input order for ties", () => {
    recordServerStreamTime("ServerC", 60);
    recordServerStreamTime("ServerA", 120);

    const servers = [
      { name: "ServerB" },
      { name: "ServerC" },
      { name: "ServerA" },
      { name: "ServerD" },
    ];

    const sorted = sortServersByStreamTime(servers);
    expect(sorted.map((s) => s.name)).toEqual([
      "ServerA",
      "ServerC",
      "ServerB",
      "ServerD",
    ]);
  });

  it("does not mutate the original list when sorting unknown servers", () => {
    const servers = [{ name: "ServerX" }, { name: "ServerY" }];
    const sorted = sortServersByStreamTime(servers);
    expect(sorted).toEqual(servers);
    expect(sorted).not.toBe(servers); // clone
  });

  it("ignores timeouts shorter than minConsiderTimeoutSeconds (default 30s)", () => {
    expect(DEFAULT_MIN_TIMEOUT_SECONDS).toBe(30);
    // 8s timeout should not accumulate into failures
    const result = recordServerTimeout("QuickFailServer", 8, 30);
    expect(result.failureCount).toBe(0);
    expect(result.isDead).toBe(false);
    expect(isServerDead("QuickFailServer")).toBe(false);
  });

  it("does not mark servers dead on timeouts and never blacklists servers", () => {
    for (let i = 1; i <= 10; i++) {
      const res = recordServerTimeout("FlakyServer", 35, 30);
      expect(res.isDead).toBe(false);
      expect(res.failureCount).toBe(i);
    }
    expect(isServerDead("FlakyServer")).toBe(false);
    expect(getDeadServerNames()).toEqual([]);
  });

  it("naturally sorts unwatched/failing servers with 0 stream time to the bottom", () => {
    recordServerStreamTime("ServerA", 200);
    recordServerStreamTime("ServerC", 100);

    const servers = [
      { name: "UnwatchedServerB" }, // 0s
      { name: "ServerA" },          // 200s
      { name: "ServerC" },          // 100s
      { name: "UnwatchedServerD" }, // 0s
    ];

    const sorted = sortServersByStreamTime(servers);
    expect(sorted.map((s) => s.name)).toEqual([
      "ServerA",
      "ServerC",
      "UnwatchedServerB",
      "UnwatchedServerD",
    ]);
  });

  it("reawakenServer and reawakenAllServers are safe no-ops and isServerDead is always false", () => {
    reawakenServer("ServerX");
    reawakenAllServers();
    expect(getDeadServerNames()).toEqual([]);
    expect(isServerDead("DeadOne")).toBe(false);
    expect(isServerDead("DeadTwo")).toBe(false);
  });

  it("tracks missing media in-memory without persisting to localStorage and clears on clearServerMissingMedia", () => {
    clearServerMissingMedia();
    expect(storageService.get(MISSING_MEDIA_KEY, {})).toEqual({});
    expect(storageService.get<any>(MISSING_MEDIA_KEY, undefined)).toBeUndefined();
    expect(localStorage.getItem(MISSING_MEDIA_KEY)).toBeNull();

    recordServerMissingMedia("ServerAlpha", "12345");
    recordServerMissingMedia("ServerAlpha", 67890);

    expect(isServerMissingMedia("ServerAlpha", "12345")).toBe(true);
    expect(isServerMissingMedia("ServerAlpha", 67890)).toBe(true);
    expect(isServerMissingMedia("ServerAlpha", "99999")).toBe(false);
    expect(isServerMissingMedia("ServerBeta", "12345")).toBe(false);

    expect(getServerMissingMedia()).toEqual({
      ServerAlpha: ["12345", "67890"],
    });

    // Verify localStorage / storageService remains untouched and empty
    expect(storageService.get(MISSING_MEDIA_KEY, {})).toEqual({});
    expect(storageService.get<any>(MISSING_MEDIA_KEY, undefined)).toBeUndefined();
    expect(localStorage.getItem(MISSING_MEDIA_KEY)).toBeNull();

    // Verify clearServerMissingMedia clears the in-memory map
    clearServerMissingMedia();
    expect(isServerMissingMedia("ServerAlpha", "12345")).toBe(false);
    expect(isServerMissingMedia("ServerAlpha", 67890)).toBe(false);
    expect(getServerMissingMedia()).toEqual({});
  });

  describe("Server penalty system (AIMD asymmetric floor)", () => {
    it("allows direct update of stream time via setServerStreamTime", () => {
      setServerStreamTime("ExplicitServer", 1500);
      expect(getServerStreamTimeSeconds("ExplicitServer")).toBe(1500);
    });

    it("halves watchtime on playback failure and clamps at minimum +1s", () => {
      recordServerStreamTime("ProvenServer", 4000);
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(4000);

      // 1st playback failure: 4000 * 0.5 = 2000
      penalizeServerWatchTime("ProvenServer", "playback");
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(2000);

      // 2nd playback failure: 2000 * 0.5 = 1000
      penalizeServerWatchTime("ProvenServer", "playback");
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(1000);

      // Repeated failures decay down but clamp strictly at +1s
      for (let i = 0; i < 15; i++) {
        penalizeServerWatchTime("ProvenServer", "playback");
      }
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(1);
    });

    it("reduces watchtime by 25% on timeout failure and clamps at minimum +1s", () => {
      recordServerStreamTime("ProvenServer", 4000);

      penalizeServerWatchTime("ProvenServer", "timeout");
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(3000);

      penalizeServerWatchTime("ProvenServer", "timeout");
      expect(getServerStreamTimeSeconds("ProvenServer")).toBe(2250);
    });

    it("immediately demotes servers with 0s watchtime to -1000s on failure", () => {
      expect(getServerStreamTimeSeconds("JunkServer")).toBe(0);

      penalizeServerWatchTime("JunkServer", "timeout");
      expect(getServerStreamTimeSeconds("JunkServer")).toBe(-1000);

      penalizeServerWatchTime("AnotherJunk", "playback");
      expect(getServerStreamTimeSeconds("AnotherJunk")).toBe(-1000);
    });

    it("sets hard dead servers directly to -1000s regardless of prior watchtime", () => {
      recordServerStreamTime("TopServer", 8000);
      expect(getServerStreamTimeSeconds("TopServer")).toBe(8000);

      penalizeServerWatchTime("TopServer", "dead");
      expect(getServerStreamTimeSeconds("TopServer")).toBe(-1000);
    });

    it("guarantees proven failing servers NEVER fall below untouched (0s) or dead (-1000s) servers", () => {
      // 1. Healthy server with 5000s
      recordServerStreamTime("HealthyProven", 5000);
      // 2. Proven server with repeated failures
      recordServerStreamTime("FailingProven", 2000);
      for (let i = 0; i < 20; i++) {
        penalizeServerWatchTime("FailingProven", "playback");
      }
      expect(getServerStreamTimeSeconds("FailingProven")).toBe(1);

      // 3. Untouched server has 0s
      // 4. Broken server that failed has -1000s
      penalizeServerWatchTime("NeverWorkedServer", "timeout");
      expect(getServerStreamTimeSeconds("NeverWorkedServer")).toBe(-1000);

      const servers = [
        { name: "NeverWorkedServer" }, // -1000s
        { name: "UntouchedServer" },    // 0s
        { name: "FailingProven" },      // +1s
        { name: "HealthyProven" },      // 5000s
      ];

      const sorted = sortServersByStreamTime(servers);
      expect(sorted.map((s) => s.name)).toEqual([
        "HealthyProven",      // 1st: 5000s
        "FailingProven",      // 2nd: +1s (still above 0s untouched!)
        "UntouchedServer",    // 3rd: 0s (above dead!)
        "NeverWorkedServer",  // 4th: -1000s (last)
      ]);
    });

    it("rehabilitates naturally when playback succeeds", () => {
      recordServerStreamTime("RecoveringServer", 1000);
      penalizeServerWatchTime("RecoveringServer", "playback");
      expect(getServerStreamTimeSeconds("RecoveringServer")).toBe(500);

      // Normal playback adds watchtime additively
      recordServerStreamTime("RecoveringServer", 300); // 5 minutes watched
      expect(getServerStreamTimeSeconds("RecoveringServer")).toBe(800);
    });
  });
});
