import { describe, it, expect, beforeEach } from "vitest";
import { watchlistService } from "../services/watchlistService";
import type { Movie } from "../api/tmdb";

describe("watchlistService", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  const dummyMovie1: Movie = {
    id: 101,
    title: "Inception",
    overview: "Dream within a dream",
    poster_path: "/inception.jpg",
    backdrop_path: "/inception_bg.jpg",
    vote_average: 8.8,
    release_date: "2010-07-16",
    popularity: 99,
  };

  const dummyMovie2: Movie = {
    id: 202,
    name: "Breaking Bad",
    overview: "Chemistry teacher turns kingpin",
    poster_path: "/bb.jpg",
    backdrop_path: "/bb_bg.jpg",
    vote_average: 9.5,
    first_air_date: "2008-01-20",
    popularity: 120,
  };

  it("initializes with default watchlist", () => {
    const lists = watchlistService.getWatchlists();
    expect(lists.length).toBe(1);
    expect(lists[0].name).toBe("My Watchlist");
    expect(lists[0].items).toEqual([]);
  });

  it("creates, renames, and deletes watchlists", () => {
    const list1 = watchlistService.createWatchlist("Weekend Movies");
    expect(list1.name).toBe("Weekend Movies");
    expect(watchlistService.getWatchlists().length).toBe(2);

    const renamed = watchlistService.renameWatchlist(list1.id, "Epic Movies");
    expect(renamed).toBe(true);
    expect(watchlistService.getWatchlist(list1.id)?.name).toBe("Epic Movies");

    const deleted = watchlistService.deleteWatchlist(list1.id);
    expect(deleted).toBe(true);
    expect(watchlistService.getWatchlist(list1.id)).toBeUndefined();
  });

  it("adds and removes items properly without duplicate entries", () => {
    const lists = watchlistService.getWatchlists();
    const defaultId = lists[0].id;

    // Add movie 1
    const added1 = watchlistService.addItemToWatchlist(defaultId, dummyMovie1);
    expect(added1).toBe(true);
    expect(watchlistService.isItemInWatchlist(defaultId, 101)).toBe(true);
    expect(watchlistService.isItemInAnyWatchlist(101)).toBe(true);

    // Duplicate add should be rejected
    const addedDup = watchlistService.addItemToWatchlist(defaultId, dummyMovie1);
    expect(addedDup).toBe(false);

    // Add TV show 2
    watchlistService.addItemToWatchlist(defaultId, dummyMovie2);
    expect(watchlistService.getWatchlist(defaultId)?.items.length).toBe(2);

    // Remove movie 1
    const removed = watchlistService.removeItemFromWatchlist(defaultId, 101);
    expect(removed).toBe(true);
    expect(watchlistService.isItemInWatchlist(defaultId, 101)).toBe(false);
    expect(watchlistService.isItemInAnyWatchlist(101)).toBe(false);
    expect(watchlistService.getWatchlist(defaultId)?.items.length).toBe(1);
  });

  it("correctly identifies the most recent watchlist with items", async () => {
    expect(watchlistService.getMostRecentWatchlist()).toBeNull();

    const listA = watchlistService.createWatchlist("List A");
    const listB = watchlistService.createWatchlist("List B");

    watchlistService.addItemToWatchlist(listA.id, dummyMovie1);
    expect(watchlistService.getMostRecentWatchlist()?.id).toBe(listA.id);

    // Add to List B later
    watchlistService.addItemToWatchlist(listB.id, dummyMovie2);
    expect(watchlistService.getMostRecentWatchlist()?.id).toBe(listB.id);

    // If List B items are all removed, List A becomes most recent
    watchlistService.removeItemFromWatchlist(listB.id, 202);
    expect(watchlistService.getMostRecentWatchlist()?.id).toBe(listA.id);
  });

  it("getWatchlistsContainingItem returns all matching watchlist IDs", () => {
    const listA = watchlistService.createWatchlist("List A");
    const listB = watchlistService.createWatchlist("List B");

    watchlistService.addItemToWatchlist(listA.id, dummyMovie1);
    watchlistService.addItemToWatchlist(listB.id, dummyMovie1);

    const containing = watchlistService.getWatchlistsContainingItem(101);
    expect(containing).toContain(listA.id);
    expect(containing).toContain(listB.id);
  });
});
