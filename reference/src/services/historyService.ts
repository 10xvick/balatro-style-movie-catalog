import { storageService } from "./storage";
import { profileService } from "./profileService";
import { preferencesService } from "./preferencesService";

export interface EpisodeProgress {
  season: number;
  episode: number;
  playbackPosition: number;
  duration?: number;
  updatedAt: number;
}

export interface HistoryItem {
  id: number;
  media_type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average: number;
  release_date?: string;
  first_air_date?: string;
  season?: number;
  episode?: number;
  subtitle?: string;
  serverName?: string;
  watchedAt: number;
  playbackPosition?: number; // Exact last played second
  duration?: number; // Total length in seconds if known
  episodeProgress?: Record<string, EpisodeProgress>;
}

const STORAGE_KEY = "civettv_watch_history";
export const DEFAULT_MAX_HISTORY_ITEMS = 50;

export function getMaxHistoryLimit(): number {
  try {
    return preferencesService.getMaxHistoryItems();
  } catch {
    return DEFAULT_MAX_HISTORY_ITEMS;
  }
}

function getScopedKey(baseKey: string): string {
  const profileId = profileService.getActiveProfileId();
  return profileId === "default" ? baseKey : `${baseKey}_${profileId}`;
}

function notifyHistoryUpdate() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("civettv:historyUpdated"));
  }
}

// In-memory active playback item pointer
let activePlayingItem: {
  id: number;
  media_type: "movie" | "tv";
  season?: number;
  episode?: number;
} | null = null;

let cachedHistory: HistoryItem[] | null = null;
let pendingHistoryTimer: ReturnType<typeof setTimeout> | null = null;
let pendingHistoryKey: string | null = null;
let pendingHistoryData: HistoryItem[] | null = null;

export function flushPendingHistory(): void {
  if (pendingHistoryTimer !== null) {
    clearTimeout(pendingHistoryTimer);
    pendingHistoryTimer = null;
    if (pendingHistoryKey && pendingHistoryData) {
      storageService.set(pendingHistoryKey, pendingHistoryData);
    }
    pendingHistoryKey = null;
    pendingHistoryData = null;
  }
}

export function resetHistoryServiceState(): void {
  if (pendingHistoryTimer !== null) {
    clearTimeout(pendingHistoryTimer);
    pendingHistoryTimer = null;
  }
  pendingHistoryKey = null;
  pendingHistoryData = null;
  cachedHistory = null;
  activePlayingItem = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("civettv:storageCleared", () => {
    resetHistoryServiceState();
  });

  window.addEventListener("civettv:beforeProfileChanged", () => {
    flushPendingHistory();
  });

  window.addEventListener("civettv:profileChanged", () => {
    flushPendingHistory();
    cachedHistory = null;
    activePlayingItem = null;
    notifyHistoryUpdate();
  });

  window.addEventListener("civettv:nativePlayerClosed", () => {
    flushPendingHistory();
    notifyHistoryUpdate();
  });

  window.addEventListener("civettv:playbackEnded", () => {
    flushPendingHistory();
    notifyHistoryUpdate();
  });

  window.addEventListener("civettv:preferencesUpdated", (e: any) => {
    const limit = e?.detail?.maxHistoryItems;
    if (typeof limit === "number") {
      historyService.trimToLimit(limit);
    }
  });

  window.addEventListener("beforeunload", () => {
    flushPendingHistory();
  });
}

export const historyService = {
  getHistory(mediaType?: "movie" | "tv"): HistoryItem[] {
    let raw: HistoryItem[] | null = null;
    if (pendingHistoryTimer !== null && pendingHistoryData !== null) {
      raw = pendingHistoryData;
    } else {
      raw = storageService.get<HistoryItem[] | null>(
        getScopedKey(STORAGE_KEY),
        null,
      );
    }
    if (!Array.isArray(raw)) {
      cachedHistory = [];
      return [];
    }

    // Deduplicate: Each title (id + media_type) MUST appear strictly once in history.
    // If raw list contains multiple episodes of the same show from older sessions, consolidate them.
    const map = new Map<string, HistoryItem>();

    for (const item of raw) {
          if (!item || !item.id || !item.media_type) continue;
          const key = `${item.id}_${item.media_type}`;
          const existing = map.get(key);

          if (!existing) {
            const initialEpisodeProgress: Record<string, EpisodeProgress> = {
              ...(item.episodeProgress || {}),
            };
            if (
              item.media_type === "tv" &&
              item.season !== undefined &&
              item.episode !== undefined
            ) {
              const epKey = `s${item.season}e${item.episode}`;
              if (!initialEpisodeProgress[epKey]) {
                initialEpisodeProgress[epKey] = {
                  season: item.season,
                  episode: item.episode,
                  playbackPosition: item.playbackPosition || 0,
                  duration: item.duration,
                  updatedAt: item.watchedAt || 0,
                };
              }
            }
            map.set(key, {
              ...item,
              episodeProgress:
                item.media_type === "tv" ? initialEpisodeProgress : undefined,
            });
          } else {
            // Consolidate: Keep the more recent watch metadata
            const isMoreRecent = (item.watchedAt || 0) > (existing.watchedAt || 0);
            const primary = isMoreRecent ? item : existing;
            const secondary = isMoreRecent ? existing : item;

            const mergedEpisodeProgress: Record<string, EpisodeProgress> = {
              ...(secondary.episodeProgress || {}),
              ...(primary.episodeProgress || {}),
            };

            for (const target of [secondary, primary]) {
              if (
                target.media_type === "tv" &&
                target.season !== undefined &&
                target.episode !== undefined
              ) {
                const epKey = `s${target.season}e${target.episode}`;
                if (!mergedEpisodeProgress[epKey]) {
                  mergedEpisodeProgress[epKey] = {
                    season: target.season,
                    episode: target.episode,
                    playbackPosition: target.playbackPosition || 0,
                    duration: target.duration,
                    updatedAt: target.watchedAt || 0,
                  };
                }
              }
            }

            map.set(key, {
              ...primary,
              episodeProgress:
                primary.media_type === "tv" ? mergedEpisodeProgress : undefined,
            });
          }
        }

        cachedHistory = Array.from(map.values()).sort(
          (a, b) => (b.watchedAt || 0) - (a.watchedAt || 0),
        );

    if (mediaType) {
      return cachedHistory.filter((h) => h.media_type === mediaType);
    }

    return [...cachedHistory];
  },

  getHistoryItem(
    id: number,
    media_type: "movie" | "tv",
  ): HistoryItem | undefined {
    return this.getHistory().find(
      (h) => h.id === id && h.media_type === media_type,
    );
  },

  getPlaybackPosition(
    id: number,
    media_type: "movie" | "tv",
    season?: number,
    episode?: number,
  ): number {
    const item = this.getHistoryItem(id, media_type);
    if (!item) return 0;

    if (media_type === "tv" && season !== undefined && episode !== undefined) {
      const epKey = `s${season}e${episode}`;
      if (item.episodeProgress?.[epKey]?.playbackPosition !== undefined) {
        return item.episodeProgress[epKey].playbackPosition;
      }
      if (
        item.season === season &&
        item.episode === episode &&
        typeof item.playbackPosition === "number"
      ) {
        return item.playbackPosition;
      }
      return 0;
    }

    return item.playbackPosition || 0;
  },

  getResumeTime(
    id: number,
    media_type: "movie" | "tv",
    season?: number,
    episode?: number,
  ): number {
    const item = this.getHistoryItem(id, media_type);
    if (!item) return 0;

    let position = 0;
    let duration: number | undefined = item.duration;

    if (media_type === "tv" && season !== undefined && episode !== undefined) {
      const epKey = `s${season}e${episode}`;
      const epProgress = item.episodeProgress?.[epKey];
      if (epProgress?.playbackPosition !== undefined) {
        position = epProgress.playbackPosition;
        duration = epProgress.duration ?? item.duration;
      } else if (item.season === season && item.episode === episode) {
        position = item.playbackPosition || 0;
      }
    } else {
      position = item.playbackPosition || 0;
    }

    // If watched less than 10 seconds (e.g. initial buffer / opening logos), start from beginning
    if (position < 10) return 0;
    // If reached credits / end of video (within last 15s of known duration), start over from beginning
    if (duration && duration > 0 && position >= duration - 15) return 0;

    // Resume at the saved position with a brief 3s continuity buffer
    return Math.max(0, position - 3);
  },

  addHistory(item: {
    id: number;
    media_type: "movie" | "tv";
    title: string;
    poster_path?: string | null;
    backdrop_path?: string | null;
    vote_average?: number;
    release_date?: string;
    first_air_date?: string;
    season?: number;
    episode?: number;
    serverName?: string;
    playbackPosition?: number;
    duration?: number;
  }): HistoryItem {
    flushPendingHistory();
    const history = this.getHistory();
    const watchedAt = Date.now();

    // Deduplicate: Each title (TV show or movie) appears strictly once in history.
    const existing = history.find(
      (h) => h.id === item.id && h.media_type === item.media_type,
    );
    const filtered = history.filter(
      (h) => !(h.id === item.id && h.media_type === item.media_type)
    );

    const subText =
      item.media_type === "tv" && item.season && item.episode
        ? `S${item.season} E${item.episode}`
        : item.release_date?.substring(0, 4) ||
          item.first_air_date?.substring(0, 4) ||
          "";

    const episodeProgress: Record<string, EpisodeProgress> = {
      ...(existing?.episodeProgress || {}),
    };

    let playbackPosition = item.playbackPosition;

    if (item.media_type === "tv") {
      if (item.season !== undefined && item.episode !== undefined) {
        const epKey = `s${item.season}e${item.episode}`;
        if (playbackPosition === undefined) {
          playbackPosition =
            episodeProgress[epKey]?.playbackPosition ??
            (existing?.season === item.season && existing?.episode === item.episode
              ? existing.playbackPosition
              : 0);
        }
        episodeProgress[epKey] = {
          season: item.season,
          episode: item.episode,
          playbackPosition: playbackPosition || 0,
          duration:
            item.duration ??
            episodeProgress[epKey]?.duration ??
            existing?.duration,
          updatedAt: watchedAt,
        };
      }
    } else {
      if (playbackPosition === undefined) {
        playbackPosition = existing?.playbackPosition || 0;
      }
    }

    const newItem: HistoryItem = {
      id: item.id,
      media_type: item.media_type,
      title: item.title,
      poster_path: item.poster_path ?? existing?.poster_path ?? null,
      backdrop_path: item.backdrop_path ?? existing?.backdrop_path ?? null,
      vote_average: item.vote_average ?? existing?.vote_average ?? 0,
      release_date: item.release_date ?? existing?.release_date,
      first_air_date: item.first_air_date ?? existing?.first_air_date,
      season: item.season ?? existing?.season,
      episode: item.episode ?? existing?.episode,
      subtitle: subText,
      serverName: item.serverName ?? existing?.serverName,
      watchedAt,
      playbackPosition: playbackPosition || 0,
      duration: item.duration ?? existing?.duration,
      episodeProgress: item.media_type === "tv" ? episodeProgress : undefined,
    };

    const limit = getMaxHistoryLimit();
    const updated = [newItem, ...filtered].slice(0, limit);
    if (pendingHistoryTimer !== null) {
      clearTimeout(pendingHistoryTimer);
      pendingHistoryTimer = null;
    }
    cachedHistory = updated;
    storageService.set(getScopedKey(STORAGE_KEY), updated);

    this.setActivePlayingItem({
      id: item.id,
      media_type: item.media_type,
      season: item.season,
      episode: item.episode,
    });

    notifyHistoryUpdate();
    return newItem;
  },

  updatePlaybackPosition(
    id: number,
    media_type: "movie" | "tv",
    positionSeconds: number,
    durationSeconds?: number,
    season?: number,
    episode?: number,
  ): void {
    if (!id || !Number.isFinite(positionSeconds) || positionSeconds < 0) return;
    const history = this.getHistory();
    const existingIndex = history.findIndex(
      (h) => h.id === id && h.media_type === media_type,
    );
    if (existingIndex === -1) return;

    const item = { ...history[existingIndex] };
    const now = Date.now();
    item.watchedAt = now;

    if (media_type === "tv" && season !== undefined && episode !== undefined) {
      item.season = season;
      item.episode = episode;
      item.subtitle = `S${season} E${episode}`;
      const epKey = `s${season}e${episode}`;
      const progress: Record<string, EpisodeProgress> = {
        ...(item.episodeProgress || {}),
      };
      progress[epKey] = {
        season,
        episode,
        playbackPosition: positionSeconds,
        duration: durationSeconds ?? progress[epKey]?.duration ?? item.duration,
        updatedAt: now,
      };
      item.episodeProgress = progress;
      item.playbackPosition = positionSeconds;
      if (durationSeconds) item.duration = durationSeconds;
    } else {
      item.playbackPosition = positionSeconds;
      if (durationSeconds) item.duration = durationSeconds;
    }

    history[existingIndex] = item;
    // Keep sorted by watchedAt (bump to front)
    history.sort((a, b) => (b.watchedAt || 0) - (a.watchedAt || 0));
    cachedHistory = history;
    notifyHistoryUpdate();

    const targetKey = getScopedKey(STORAGE_KEY);
    pendingHistoryKey = targetKey;
    pendingHistoryData = history;

    // Debounce storage writes by 2 seconds to protect TV storage/CPU during playback progress reports
    if (pendingHistoryTimer !== null) {
      clearTimeout(pendingHistoryTimer);
    }
    pendingHistoryTimer = setTimeout(() => {
      flushPendingHistory();
    }, 2000);
  },

  setActivePlayingItem(
    item: {
      id: number;
      media_type: "movie" | "tv";
      season?: number;
      episode?: number;
    } | null,
  ): void {
    activePlayingItem = item;
  },

  getActivePlayingItem() {
    return activePlayingItem;
  },

  updateActivePlaybackProgress(
    positionSeconds: number,
    durationSeconds?: number,
  ): void {
    if (!activePlayingItem) return;
    this.updatePlaybackPosition(
      activePlayingItem.id,
      activePlayingItem.media_type,
      positionSeconds,
      durationSeconds,
      activePlayingItem.season,
      activePlayingItem.episode,
    );
  },

  removeHistoryItem(id: number, season?: number, episode?: number): void {
    const history = this.getHistory();
    const updated = history
      .map((h) => {
        if (h.id !== id) return h;
        if (
          h.media_type === "tv" &&
          season !== undefined &&
          episode !== undefined &&
          h.episodeProgress
        ) {
          const epKey = `s${season}e${episode}`;
          const copy = { ...h.episodeProgress };
          delete copy[epKey];
          const remainingKeys = Object.keys(copy);
          if (remainingKeys.length === 0) {
            return null;
          }
          return { ...h, episodeProgress: copy };
        }
        return null;
      })
      .filter((h): h is HistoryItem => h !== null);

    if (pendingHistoryTimer !== null) {
      clearTimeout(pendingHistoryTimer);
      pendingHistoryTimer = null;
    }
    cachedHistory = updated;
    storageService.set(getScopedKey(STORAGE_KEY), updated);
    notifyHistoryUpdate();
  },

  trimToLimit(limit?: number): void {
    const max = limit ?? getMaxHistoryLimit();
    const history = this.getHistory();
    if (history.length > max) {
      const trimmed = history.slice(0, max);
      if (pendingHistoryTimer !== null) {
        clearTimeout(pendingHistoryTimer);
        pendingHistoryTimer = null;
      }
      cachedHistory = trimmed;
      storageService.set(getScopedKey(STORAGE_KEY), trimmed);
      notifyHistoryUpdate();
    }
  },

  clearHistory(): void {
    if (pendingHistoryTimer !== null) {
      clearTimeout(pendingHistoryTimer);
      pendingHistoryTimer = null;
    }
    pendingHistoryKey = null;
    pendingHistoryData = null;
    storageService.remove(getScopedKey(STORAGE_KEY));
    cachedHistory = [];
    activePlayingItem = null;
    notifyHistoryUpdate();
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("civettv:playbackProgress", (event: Event) => {
    const detail = (
      event as CustomEvent<{ position?: number; duration?: number }>
    ).detail;
    if (detail && typeof detail.position === "number") {
      historyService.updateActivePlaybackProgress(
        detail.position,
        detail.duration,
      );
    }
  });
}

export default historyService;
