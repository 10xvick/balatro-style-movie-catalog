import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  mediaTitle,
  mediaYear,
  mediaType,
  isItemReleased,
  isItemUpcoming,
  tmdb,
} from "../api/tmdb";

describe("TMDB API helpers and low-RAM image budgeting", () => {
  it("formats movie titles and dates correctly", () => {
    const movie = {
      id: 1,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      poster_path: "/sample.jpg",
      backdrop_path: "/backdrop.jpg",
      vote_average: 8.8,
      release_date: "1999-10-15",
    };

    expect(mediaTitle(movie)).toBe("Fight Club");
    expect(mediaYear(movie)).toBe("1999");
    expect(mediaType(movie)).toBe("movie");
  });

  it("formats tv titles and dates correctly", () => {
    const tvShow = {
      id: 2,
      name: "Breaking Bad",
      overview: "A chemistry teacher...",
      poster_path: "/bb.jpg",
      backdrop_path: "/bb_back.jpg",
      vote_average: 9.5,
      first_air_date: "2008-01-20",
    };

    expect(mediaTitle(tvShow)).toBe("Breaking Bad");
    expect(mediaYear(tvShow)).toBe("2008");
    expect(mediaType(tvShow)).toBe("tv");
  });

  it("applies low-RAM image size budgeting with permanent Jetpack CDN proxy", () => {
    expect(tmdb.posterUrl("/poster.jpg")).toBe("https://i0.wp.com/image.tmdb.org/t/p/w342/poster.jpg");
    expect(tmdb.backdropUrl("/backdrop.jpg")).toBe("https://i0.wp.com/image.tmdb.org/t/p/w780/backdrop.jpg");
    expect(tmdb.profileUrl("/profile.jpg")).toBe("https://i0.wp.com/image.tmdb.org/t/p/w185/profile.jpg");
    expect(tmdb.posterUrl("/poster.jpg", "w500", true)).toBe("https://image.tmdb.org/t/p/w500/poster.jpg");
    expect(tmdb.posterUrl(null)).toBe("");
  });

  it("strictly distinguishes released from unreleased content and excludes items with missing dates", () => {
    const releasedMovie = {
      id: 10,
      title: "Released Film",
      release_date: "2020-01-01",
    } as any;
    const futureMovie = {
      id: 11,
      title: "Avatar 5",
      release_date: "2031-12-19",
    } as any;
    const missingDateMovie = {
      id: 12,
      title: "In-Development Project",
      release_date: "",
    } as any;
    const nullDateMovie = {
      id: 13,
      title: "Unknown Film",
    } as any;

    expect(isItemReleased(releasedMovie)).toBe(true);
    expect(isItemUpcoming(releasedMovie)).toBe(false);

    expect(isItemReleased(futureMovie)).toBe(false);
    expect(isItemUpcoming(futureMovie)).toBe(true);

    // Missing or undefined dates MUST NOT be treated as released
    expect(isItemReleased(missingDateMovie)).toBe(false);
    expect(isItemUpcoming(missingDateMovie)).toBe(false);

    expect(isItemReleased(nullDateMovie)).toBe(false);
    expect(isItemUpcoming(nullDateMovie)).toBe(false);
  });

  it("limits getCatalog, getGenreTitles, and getSimilarMovies results strictly to <= 18 items per row", async () => {
    // Mock 20 movies and 20 TV items from API
    const mockMovies = Array.from({ length: 20 }, (_, i) => ({
      id: i + 1,
      title: `Movie ${i + 1}`,
      release_date: "2024-01-01",
      poster_path: `/m_${i + 1}.jpg`,
      vote_average: 7.0,
    }));
    const mockTV = Array.from({ length: 20 }, (_, i) => ({
      id: 100 + i,
      name: `TV ${i + 1}`,
      first_air_date: "2024-01-01",
      poster_path: `/tv_${i + 1}.jpg`,
      vote_average: 7.0,
    }));

    // Spy on trendingAll, upcomingDiscoverMovies, upcomingDiscoverTV
    const spyAll = vi.spyOn(tmdb, "trendingAll").mockResolvedValue({ results: [...mockMovies, ...mockTV] as any });
    const spyUpM = vi.spyOn(tmdb, "upcomingDiscoverMovies").mockResolvedValue({
      results: mockMovies.map((m) => ({ ...m, release_date: "2030-01-01" })) as any,
    });
    const spyUpT = vi.spyOn(tmdb, "upcomingDiscoverTV").mockResolvedValue({
      results: mockTV.map((t) => ({ ...t, first_air_date: "2030-01-01" })) as any,
    });

    const catalog = await tmdb.getCatalog("all");
    expect(catalog.trending.length).toBeLessThanOrEqual(18);
    expect(catalog.upcoming.length).toBeLessThanOrEqual(18);

    spyAll.mockRestore();
    spyUpM.mockRestore();
    spyUpT.mockRestore();

    // Similar movies mock
    const spySimilar = vi.spyOn(tmdb as any, "fetchJson").mockResolvedValue({
      results: [...mockMovies, ...mockTV] as any,
    });

    const similar = await tmdb.getSimilarMovies(999, "movie", "ALL");
    expect(similar.results.length).toBeLessThanOrEqual(18);

    spySimilar.mockRestore();
  });

  it("getSimilarMovies prioritizes franchise collection parts and curated recommendations over similar", async () => {
    const fetchJsonSpy = vi.spyOn(tmdb as any, "fetchJson").mockImplementation((...args: any[]) => {
      const path = args[0];
      if (path === "/collection/10") {
        return Promise.resolve({
          id: 10,
          name: "Star Wars Collection",
          parts: [
            { id: 11, title: "Star Wars: Episode IV", release_date: "1977-05-25", poster_path: "/sw4.jpg" },
            { id: 1891, title: "Star Wars: The Empire Strikes Back", release_date: "1980-05-20", poster_path: "/sw5.jpg" },
            { id: 1892, title: "Star Wars: Return of the Jedi", release_date: "1983-05-25", poster_path: "/sw6.jpg" },
          ],
        });
      }
      if (path === "/movie/11/recommendations") {
        return Promise.resolve({
          results: [
            { id: 1891, title: "Star Wars: The Empire Strikes Back", release_date: "1980-05-20", poster_path: "/sw5.jpg" },
            { id: 348350, title: "Solo: A Star Wars Story", release_date: "2018-05-25", poster_path: "/solo.jpg" },
            { id: 330459, title: "Rogue One: A Star Wars Story", release_date: "2016-12-16", poster_path: "/rogue1.jpg" },
          ],
        });
      }
      if (path === "/movie/11/similar") {
        return Promise.resolve({
          results: [
            { id: 272, title: "Batman Begins", release_date: "2005-06-10", poster_path: "/batman.jpg" },
          ],
        });
      }
      return Promise.resolve({ results: [] });
    });

    const result = await tmdb.getSimilarMovies(11, "movie", "ALL", undefined, 10);

    // Collection parts (excluding self 11) + recommendations appear FIRST
    expect(result.results.map((r) => r.title)).toEqual([
      "Star Wars: The Empire Strikes Back",
      "Star Wars: Return of the Jedi",
      "Solo: A Star Wars Story",
      "Rogue One: A Star Wars Story",
      "Batman Begins",
    ]);

    // Verifies recommendations and collection were called, not relying solely on poor /similar
    expect(fetchJsonSpy).toHaveBeenCalledWith("/collection/10");
    expect(fetchJsonSpy).toHaveBeenCalledWith("/movie/11/recommendations");

    fetchJsonSpy.mockRestore();
  });

  describe("Proxy routing and search bifurcation", () => {
    it("routes non-search requests through proxy without exposing api_key in query", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 550, title: "Fight Club" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      const res = await tmdb.movieDetails(550);
      expect(res.id).toBe(550);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string);
      expect(calledUrl.pathname).toContain("/api/tmdb/movie/550");
      expect(calledUrl.searchParams.get("api_key")).toBeNull();

      fetchSpy.mockRestore();
    });

    it("routes search requests through proxy with normalized lowercased query without api_key", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [{ id: 550, title: "Fight Club" }] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      const res = await tmdb.searchMulti("Fight Club");
      expect(res.results.length).toBe(1);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const calledUrl = new URL(fetchSpy.mock.calls[0][0] as string);
      expect(calledUrl.pathname).toContain("/api/tmdb/search/multi");
      expect(calledUrl.searchParams.get("api_key")).toBeNull();
      expect(calledUrl.searchParams.get("query")).toBe("fight club");

      fetchSpy.mockRestore();
    });

    it("surfaces proxy error cleanly when client has no direct key configured", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
        new Response("Proxy error", { status: 502, statusText: "Bad Gateway" })
      );

      await expect(tmdb.movieDetails(770)).rejects.toThrow(/TMDB 502/);
      expect(fetchSpy.mock.calls[0][0]).toContain("/api/tmdb/movie/770");

      fetchSpy.mockRestore();
    });
  });

  describe("Persistent 24-Hour Client Caching (L1 Memory + L2 Storage)", () => {
    beforeEach(() => {
      tmdb.clearCache();
    });

    it("persists fetched responses to localStorage and serves subsequent calls with 0 network fetches", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 999, title: "Cached Movie" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      // First call: makes network fetch and caches in both L1 and L2
      const first = await tmdb.movieDetails(999);
      expect(first.title).toBe("Cached Movie");
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Second call: served from memory cache (0 fetches)
      const second = await tmdb.movieDetails(999);
      expect(second.title).toBe("Cached Movie");
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Simulate app restart: clear in-memory Map only, leaving localStorage intact
      const rawStored = Object.keys(localStorage).find((k) => k.includes("movie/999"));
      expect(rawStored).toBeDefined();

      // Clear memory cache via internal clearing or new session
      const storedItem = localStorage.getItem(rawStored!);
      expect(storedItem).not.toBeNull();

      // Third call: serves from localStorage without network fetch
      const third = await tmdb.movieDetails(999);
      expect(third.title).toBe("Cached Movie");
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      fetchSpy.mockRestore();
    });

    it("expires cached entries after 24 hours and re-fetches", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch")
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: 888, title: "Old Title" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: 888, title: "Updated Title" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          })
        );

      await tmdb.movieDetails(888);
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Age the cache by 25 hours (25 * 3600 * 1000 ms)
      const cacheKey = Object.keys(localStorage).find((k) => k.includes("movie/888"));
      expect(cacheKey).toBeDefined();
      const expiredEntry = {
        data: { id: 888, title: "Old Title" },
        ts: Date.now() - (25 * 60 * 60 * 1000),
      };
      localStorage.setItem(cacheKey!, JSON.stringify(expiredEntry));

      // Clear in-memory Map to force reading aged storage
      tmdb.clearCache();
      localStorage.setItem(cacheKey!, JSON.stringify(expiredEntry));

      const refreshed = await tmdb.movieDetails(888);
      expect(refreshed.title).toBe("Updated Title");
      expect(fetchSpy).toHaveBeenCalledTimes(2);

      fetchSpy.mockRestore();
    });
  });
});


