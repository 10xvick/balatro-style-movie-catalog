import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { profileService } from "../services/profileService";
import { preferencesService, flushPendingDebounces } from "../services/preferencesService";
import { historyService, flushPendingHistory } from "../services/historyService";
import { watchlistService } from "../services/watchlistService";
import {
  recordServerTimeout,
  getServerFailures,
  recordServerLatency,
  getServerLatencies,
  recordServerStreamTime,
  getServerStreamTimeSeconds,
  flushPendingServerMemory,
} from "../api/serverMemory";
import { storageService } from "../services/storage";

describe("Per-Profile Storage Isolation & Slider Debouncing", () => {
  let profileAId: string;
  let profileBId: string;

  beforeEach(() => {
    localStorage.clear();
    profileService.resetToDefault();
    preferencesService.resetPreferences();
    historyService.clearHistory();

    const pA = profileService.createProfile("Profile A");
    const pB = profileService.createProfile("Profile B");
    profileAId = pA.id;
    profileBId = pB.id;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("Preferences Isolation", () => {
    it("isolates selectedCountry and selectedGenres between Profile A and Profile B", () => {
      profileService.setActiveProfile(profileAId);
      preferencesService.setSelectedCountry("KR");
      preferencesService.setSelectedGenres(["action", "comedy"]);

      expect(preferencesService.getSelectedCountry()).toBe("KR");
      expect(preferencesService.getSelectedGenres()).toEqual(["action", "comedy"]);

      // Switch to Profile B
      profileService.setActiveProfile(profileBId);
      expect(preferencesService.getSelectedCountry()).toBe("ALL");
      expect(preferencesService.getSelectedGenres()).toEqual(["action", "comedy", "scifi", "animation"]);

      preferencesService.setSelectedCountry("IN");
      expect(preferencesService.getSelectedCountry()).toBe("IN");

      // Switch back to Profile A
      profileService.setActiveProfile(profileAId);
      expect(preferencesService.getSelectedCountry()).toBe("KR");
      expect(preferencesService.getSelectedGenres()).toEqual(["action", "comedy"]);
    });

    it("isolates genre selection across categories per profile", () => {
      profileService.setActiveProfile(profileAId);
      preferencesService.setLastSelectedGenre("scifi", "movie");
      expect(preferencesService.getLastSelectedGenre("movie")).toBe("scifi");

      profileService.setActiveProfile(profileBId);
      expect(preferencesService.getLastSelectedGenre("movie")).toBeNull();

      preferencesService.setLastSelectedGenre("horror", "movie");
      expect(preferencesService.getLastSelectedGenre("movie")).toBe("horror");

      profileService.setActiveProfile(profileAId);
      expect(preferencesService.getLastSelectedGenre("movie")).toBe("scifi");
    });
  });

  describe("Watch History Isolation", () => {
    it("isolates watch history and playback positions between profiles", () => {
      profileService.setActiveProfile(profileAId);
      historyService.addHistory({
        id: 101,
        media_type: "movie",
        title: "Inception",
        playbackPosition: 1200,
        duration: 8800,
      });

      expect(historyService.getHistory()).toHaveLength(1);
      expect(historyService.getHistory()[0].title).toBe("Inception");
      expect(historyService.getPlaybackPosition(101, "movie")).toBe(1200);

      // Switch to Profile B
      profileService.setActiveProfile(profileBId);
      expect(historyService.getHistory()).toHaveLength(0);
      expect(historyService.getPlaybackPosition(101, "movie")).toBe(0);

      historyService.addHistory({
        id: 202,
        media_type: "movie",
        title: "Interstellar",
        playbackPosition: 300,
        duration: 9000,
      });

      expect(historyService.getHistory()).toHaveLength(1);
      expect(historyService.getHistory()[0].title).toBe("Interstellar");

      // Switch back to Profile A
      profileService.setActiveProfile(profileAId);
      const aHistory = historyService.getHistory();
      expect(aHistory).toHaveLength(1);
      expect(aHistory[0].title).toBe("Inception");
      expect(historyService.getPlaybackPosition(101, "movie")).toBe(1200);
    });
  });

  describe("Watchlist Isolation", () => {
    it("isolates watchlists between Profile A and Profile B", () => {
      profileService.setActiveProfile(profileAId);
      const wlA = watchlistService.createWatchlist("Anime Hits");
      watchlistService.addItemToWatchlist(wlA.id, {
        id: 550,
        title: "Fight Club",
      } as any);

      expect(watchlistService.getWatchlists().some((w) => w.name === "Anime Hits")).toBe(true);
      const retrievedWlA = watchlistService.getWatchlist(wlA.id);
      expect(retrievedWlA?.items).toHaveLength(1);

      // Switch to Profile B
      profileService.setActiveProfile(profileBId);
      expect(watchlistService.getWatchlists().some((w) => w.name === "Anime Hits")).toBe(false);
      expect(watchlistService.getWatchlist(wlA.id)).toBeUndefined();

      const wlB = watchlistService.createWatchlist("B Movies");
      expect(wlB.name).toBe("B Movies");
      expect(watchlistService.getWatchlists().some((w) => w.name === "B Movies")).toBe(true);

      // Switch back to Profile A
      profileService.setActiveProfile(profileAId);
      expect(watchlistService.getWatchlists().some((w) => w.name === "Anime Hits")).toBe(true);
      expect(watchlistService.getWatchlists().some((w) => w.name === "B Movies")).toBe(false);
    });
  });

  describe("Server Memory Isolation", () => {
    it("isolates server failures, latencies, and stream time per profile", () => {
      profileService.setActiveProfile(profileAId);
      recordServerTimeout("VidFast", 35, 30);
      recordServerLatency("VidFast", 240);
      recordServerStreamTime("VidFast", 500);

      expect(getServerFailures()["VidFast"]).toBe(1);
      expect(getServerLatencies()["VidFast"]).toBe(240);
      expect(getServerStreamTimeSeconds("VidFast")).toBe(500);

      // Switch to Profile B
      profileService.setActiveProfile(profileBId);
      expect(getServerFailures()["VidFast"]).toBeUndefined();
      expect(getServerLatencies()["VidFast"]).toBeUndefined();
      expect(getServerStreamTimeSeconds("VidFast")).toBe(0);

      // Switch back to Profile A
      profileService.setActiveProfile(profileAId);
      expect(getServerFailures()["VidFast"]).toBe(1);
      expect(getServerLatencies()["VidFast"]).toBe(240);
      expect(getServerStreamTimeSeconds("VidFast")).toBe(500);
    });
  });

  describe("Slider 350ms Debouncing & 60fps Immediate UI", () => {
    it("updates in-memory preferences immediately on rapid slider changes while debouncing persistent disk writes", () => {
      vi.useFakeTimers();
      profileService.setActiveProfile(profileAId);

      const setSpy = vi.spyOn(storageService, "set");

      const updateListener = vi.fn();
      window.addEventListener("civettv:preferencesUpdated", updateListener);

      // 10 rapid calls in 50ms
      for (let i = 1; i <= 10; i++) {
        preferencesService.setExtractionTimeoutSeconds(10 + i);
        vi.advanceTimersByTime(5);

        // Immediate in-memory reflection at 60fps
        expect(preferencesService.getPreferences().extractionTimeoutSeconds).toBe(10 + i);
      }

      // UI was notified 10 times immediately for 60fps rendering
      expect(updateListener).toHaveBeenCalledTimes(10);

      // Persistent storage has NOT been written yet due to 2000ms (2s) debounce
      const callsForPrefsBefore = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("preferences")
      );
      expect(callsForPrefsBefore.length).toBe(0);

      // Fast-forward 1990ms (still within 2000ms debounce window)
      vi.advanceTimersByTime(1990);
      const callsBefore2000 = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("preferences")
      );
      expect(callsBefore2000.length).toBe(0);

      // Advance remaining 10ms to reach 2000ms since last change
      vi.advanceTimersByTime(10);

      const callsAfter2000 = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("preferences")
      );
      expect(callsAfter2000.length).toBe(1);
      expect(callsAfter2000[0][1]).toEqual(
        expect.objectContaining({ extractionTimeoutSeconds: 20 })
      );

      window.removeEventListener("civettv:preferencesUpdated", updateListener);
      setSpy.mockRestore();
    });

    it("supports flushPendingDebounces to immediately commit in-flight debounces", () => {
      vi.useFakeTimers();
      profileService.setActiveProfile(profileAId);

      const setSpy = vi.spyOn(storageService, "set");

      preferencesService.setParallelExtractors(5);
      expect(preferencesService.getPreferences().maxConcurrentIframes).toBe(5);

      // Flush immediately
      flushPendingDebounces();

      const calls = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("preferences")
      );
      expect(calls.length).toBe(1);
      expect(calls[0][1]).toEqual(
        expect.objectContaining({ maxConcurrentIframes: 5 })
      );

      // Advancing timer does not write a duplicate
      vi.advanceTimersByTime(2500);
      const callsAfter = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("preferences")
      );
      expect(callsAfter.length).toBe(1);

      setSpy.mockRestore();
    });

    it("debounces history playback position storage writes by 2000ms while updating memory immediately", () => {
      vi.useFakeTimers();
      profileService.setActiveProfile(profileAId);

      // Add initial item
      historyService.addHistory({
        id: 101,
        media_type: "movie",
        title: "Test Movie",
        poster_path: null,
        vote_average: 8.0,
      });

      const setSpy = vi.spyOn(storageService, "set");

      // 10 rapid playback position ticks (e.g. 1 tick per second or rapidly)
      for (let sec = 1; sec <= 10; sec++) {
        historyService.updatePlaybackPosition(101, "movie", sec, 100);
        vi.advanceTimersByTime(100);

        // Immediate in-memory reflection
        const item = historyService.getHistoryItem(101, "movie");
        expect(item?.playbackPosition).toBe(sec);
      }

      // No storage writes during the rapid 1000ms period
      const historyWritesBefore = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_watch_history")
      );
      expect(historyWritesBefore.length).toBe(0);

      // Advance 1990ms (still within 2000ms debounce)
      vi.advanceTimersByTime(990);
      const historyWritesBefore2000 = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_watch_history")
      );
      expect(historyWritesBefore2000.length).toBe(0);

      // Reach 2000ms
      vi.advanceTimersByTime(1010);
      const historyWritesAfter2000 = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_watch_history")
      );
      expect(historyWritesAfter2000.length).toBe(1);

      // flushPendingHistory commits pending if any
      historyService.updatePlaybackPosition(101, "movie", 15, 100);
      flushPendingHistory();
      const historyWritesFlushed = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_watch_history")
      );
      expect(historyWritesFlushed.length).toBe(2);

      setSpy.mockRestore();
    });

    it("debounces server stream time and latencies by 2000ms while updating memory immediately", () => {
      vi.useFakeTimers();
      profileService.setActiveProfile(profileAId);

      const setSpy = vi.spyOn(storageService, "set");

      // Stream time continuous updates
      for (let i = 1; i <= 5; i++) {
        recordServerStreamTime("AlphaServer", 1);
        vi.advanceTimersByTime(200);
        expect(getServerStreamTimeSeconds("AlphaServer")).toBe(i);
      }

      // No disk writes yet
      const streamTimeWrites = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_server_stream_time")
      );
      expect(streamTimeWrites.length).toBe(0);

      // Advance past 2000ms
      vi.advanceTimersByTime(2000);
      const streamTimeWritesAfter = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_server_stream_time")
      );
      expect(streamTimeWritesAfter.length).toBe(1);

      // Server latency rapid writes
      recordServerLatency("BetaServer", 120);
      recordServerLatency("GammaServer", 240);
      expect(getServerLatencies()["BetaServer"]).toBe(120);
      expect(getServerLatencies()["GammaServer"]).toBe(240);

      // Flush server memory directly
      flushPendingServerMemory();
      const latencyWrites = setSpy.mock.calls.filter(
        ([key]) => typeof key === "string" && key.includes("civettv_server_latencies")
      );
      expect(latencyWrites.length).toBe(1);

      setSpy.mockRestore();
    });
  });
});
