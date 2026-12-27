import type { Movie, MovieDetail } from "../api/tmdb";
import { mediaTitle, mediaType } from "../api/tmdb";
import { storageService } from "./storage";
import { profileService } from "./profileService";

export interface WatchlistItem {
  id: number;
  media_type: "movie" | "tv";
  title: string;
  poster_path: string | null;
  backdrop_path?: string | null;
  vote_average: number;
  release_date?: string;
  first_air_date?: string;
  addedAt: number;
}

export interface Watchlist {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  items: WatchlistItem[];
}

const STORAGE_KEY = "civettv_watchlists";
const DEFAULT_WATCHLIST_NAME = "My Watchlist";

function getScopedKey(baseKey: string): string {
  const profileId = profileService.getActiveProfileId();
  return profileId === "default" ? baseKey : `${baseKey}_${profileId}`;
}

let lastTimestamp = 0;
function uniqueTimestamp(): number {
  const now = Date.now();
  lastTimestamp = now > lastTimestamp ? now : lastTimestamp + 1;
  return lastTimestamp;
}

function notifyWatchlistUpdate() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("civettv:watchlistUpdated"));
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("civettv:profileChanged", () => {
    notifyWatchlistUpdate();
  });
}

export const watchlistService = {
  getWatchlists(): Watchlist[] {
    const key = getScopedKey(STORAGE_KEY);
    const raw = storageService.get<Watchlist[] | null>(key, null);
    if (!raw) {
      // Initialize with default empty watchlist
      const defaultList: Watchlist = {
        id: "default",
        name: DEFAULT_WATCHLIST_NAME,
        createdAt: uniqueTimestamp(),
        updatedAt: uniqueTimestamp(),
        items: [],
      };
      storageService.set(key, [defaultList]);
      return [{ ...defaultList, items: [] }];
    }
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((w) => ({ ...w, items: [...w.items] }));
    }
    return [];
  },

  saveWatchlists(lists: Watchlist[]): void {
    const cloned = lists.map((w) => ({ ...w, items: [...w.items] }));
    storageService.set(getScopedKey(STORAGE_KEY), cloned);
    notifyWatchlistUpdate();
  },

  getWatchlist(id: string): Watchlist | undefined {
    return this.getWatchlists().find((w) => w.id === id);
  },

  createWatchlist(name: string): Watchlist {
    const trimmed = name.trim();
    const finalName = trimmed.length > 0 ? trimmed : "New Watchlist";
    const lists = this.getWatchlists();
    const id = "wl_" + uniqueTimestamp() + "_" + Math.random().toString(36).substring(2, 7);
    const newList: Watchlist = {
      id,
      name: finalName,
      createdAt: uniqueTimestamp(),
      updatedAt: uniqueTimestamp(),
      items: [],
    };
    lists.push(newList);
    this.saveWatchlists(lists);
    return newList;
  },

  deleteWatchlist(id: string): boolean {
    const lists = this.getWatchlists();
    const filtered = lists.filter((w) => w.id !== id);
    if (filtered.length !== lists.length) {
      // If user deletes all watchlists, ensure at least one empty default watchlist exists
      if (filtered.length === 0) {
        filtered.push({
          id: "default",
          name: DEFAULT_WATCHLIST_NAME,
          createdAt: uniqueTimestamp(),
          updatedAt: uniqueTimestamp(),
          items: [],
        });
      }
      this.saveWatchlists(filtered);
      return true;
    }
    return false;
  },

  renameWatchlist(id: string, newName: string): boolean {
    const trimmed = newName.trim();
    if (!trimmed) return false;
    const lists = this.getWatchlists();
    const target = lists.find((w) => w.id === id);
    if (target) {
      target.name = trimmed;
      target.updatedAt = uniqueTimestamp();
      this.saveWatchlists(lists);
      return true;
    }
    return false;
  },

  addItemToWatchlist(watchlistId: string, item: Movie | MovieDetail): boolean {
    const lists = this.getWatchlists();
    let target = lists.find((w) => w.id === watchlistId);
    if (!target && lists.length > 0) {
      target = lists[0];
    } else if (!target) {
      target = this.createWatchlist(DEFAULT_WATCHLIST_NAME);
      lists.push(target);
    }

    if (target.items.some((i) => i.id === item.id)) {
      return false; // Already in watchlist
    }

    const type = mediaType(item as Movie);
    const watchlistItem: WatchlistItem = {
      id: item.id,
      media_type: type,
      title: mediaTitle(item as Movie),
      poster_path: item.poster_path || null,
      backdrop_path: item.backdrop_path || null,
      vote_average: item.vote_average || 0,
      release_date: (item as any).release_date,
      first_air_date: (item as any).first_air_date,
      addedAt: uniqueTimestamp(),
    };

    target.items.unshift(watchlistItem);
    target.updatedAt = uniqueTimestamp();
    this.saveWatchlists(lists);
    return true;
  },

  removeItemFromWatchlist(watchlistId: string, itemId: number): boolean {
    const lists = this.getWatchlists();
    const target = lists.find((w) => w.id === watchlistId);
    if (target) {
      const originalLength = target.items.length;
      target.items = target.items.filter((i) => i.id !== itemId);
      if (target.items.length !== originalLength) {
        target.updatedAt = uniqueTimestamp();
        this.saveWatchlists(lists);
        return true;
      }
    }
    return false;
  },

  isItemInWatchlist(watchlistId: string, itemId: number): boolean {
    const target = this.getWatchlist(watchlistId);
    return !!target?.items.some((i) => i.id === itemId);
  },

  isItemInAnyWatchlist(itemId: number): boolean {
    const lists = this.getWatchlists();
    return lists.some((w) => w.items.some((i) => i.id === itemId));
  },

  getWatchlistsContainingItem(itemId: number): string[] {
    const lists = this.getWatchlists();
    return lists.filter((w) => w.items.some((i) => i.id === itemId)).map((w) => w.id);
  },

  getMostRecentWatchlist(): Watchlist | null {
    const lists = this.getWatchlists();
    const withItems = lists.filter((w) => w.items.length > 0);
    if (withItems.length === 0) return null;

    // Sort by most recently updated
    return withItems.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0] || null;
  },
};
