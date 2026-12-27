import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { tmdb } from "../api/tmdb";
import {
  subdlService,
  isMatchingTvEpisode,
  normalizeSubtitleLanguage,
} from "../services/subdlService";

describe("Keyless Subtitle Service (OpenSubtitles v3)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    subdlService.clearCache();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("normalizes ISO 639-2/B codes to 2-letter ISO 639-1 codes", () => {
    expect(normalizeSubtitleLanguage("eng")).toBe("en");
    expect(normalizeSubtitleLanguage("HIN")).toBe("hi");
    expect(normalizeSubtitleLanguage("spa")).toBe("es");
    expect(normalizeSubtitleLanguage("fre")).toBe("fr");
    expect(normalizeSubtitleLanguage("en")).toBe("en");
    expect(normalizeSubtitleLanguage("xyz")).toBe("xyz");
  });

  it("fetches movie subtitles keyless via TMDB external_ids -> OpenSubtitles v3", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: "tt0137523" });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        subtitles: [
          {
            id: "1",
            url: "https://subs5.strem.io/en/download/file/111",
            SubEncoding: "CP1252",
            lang: "eng",
            subtitleFileName: "Fight.Club.1999.CP1252.srt",
          },
          {
            id: "2",
            url: "https://subs5.strem.io/en/download/file/222",
            SubEncoding: "UTF-8",
            lang: "eng",
            subtitleFileName: "Fight.Club.1999.UTF8.srt",
          },
          {
            id: "3",
            url: "https://subs5.strem.io/en/download/file/333",
            SubEncoding: "UTF-8",
            lang: "spa",
            subtitleFileName: "Fight.Club.1999.ES.srt",
          },
          {
            id: "4",
            url: "https://subs5.strem.io/en/download/file/222",
            SubEncoding: "UTF-8",
            lang: "eng",
            subtitleFileName: "Duplicate.srt",
          },
        ],
      }),
    } as Response);

    const tracks = await subdlService.fetchSubtitles(550, "movie", undefined, undefined, "en");

    expect(tmdb.getExternalIds).toHaveBeenCalledWith("movie", 550);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://opensubtitles-v3.strem.io/subtitles/movie/tt0137523.json",
    );

    expect(tracks).toHaveLength(2);
    // UTF-8 entry sorted first
    expect(tracks[0]).toEqual({
      url: "https://subs5.strem.io/en/download/file/222",
      language: "en",
      label: "Fight.Club.1999.UTF8.srt",
      serverName: "SubDL",
      mimeType: "application/x-subrip",
    });
    expect(tracks[1].url).toBe("https://subs5.strem.io/en/download/file/111");
  });

  it("fetches TV subtitles using series/{imdb}:{season}:{episode}.json and filters mismatched episodes", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: "tt0944947" });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        subtitles: [
          {
            id: "10",
            url: "https://subs5.strem.io/en/download/file/s1e1.vtt",
            SubEncoding: "UTF-8",
            lang: "eng",
            season: 1,
            episode: 1,
            subtitleFileName: "GoT.S01E01.vtt",
          },
          {
            id: "11",
            url: "https://subs5.strem.io/en/download/file/s1e2.srt",
            SubEncoding: "UTF-8",
            lang: "eng",
            season: 1,
            episode: 2,
            subtitleFileName: "GoT.S01E02.srt",
          },
        ],
      }),
    } as Response);

    const tracks = await subdlService.fetchSubtitles(1399, "tv", 1, 1, "en");

    expect(tmdb.getExternalIds).toHaveBeenCalledWith("tv", 1399);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://opensubtitles-v3.strem.io/subtitles/series/tt0944947:1:1.json",
    );
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toEqual({
      url: "https://subs5.strem.io/en/download/file/s1e1.vtt",
      language: "en",
      label: "GoT.S01E01.vtt",
      serverName: "SubDL",
      mimeType: "text/vtt",
    });
  });

  it("returns empty array when TMDB has no valid imdb_id", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: null });
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy;

    const tracks = await subdlService.fetchSubtitles(12345, "movie");
    expect(tracks).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns empty array for TV requests missing season or episode", async () => {
    const extSpy = vi.spyOn(tmdb, "getExternalIds");
    const tracks = await subdlService.fetchSubtitles(1399, "tv");
    expect(tracks).toEqual([]);
    expect(extSpy).not.toHaveBeenCalled();
  });

  it("filters using default preference languages (en, hi) when omitted", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: "tt0133093" });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        subtitles: [
          { url: "https://subs5.strem.io/en", lang: "eng", subtitleFileName: "en.srt" },
          { url: "https://subs5.strem.io/hi", lang: "hin", subtitleFileName: "hi.srt" },
          { url: "https://subs5.strem.io/de", lang: "ger", subtitleFileName: "de.srt" },
        ],
      }),
    } as Response);

    const tracks = await subdlService.fetchSubtitles(603, "movie");
    expect(tracks.map((t) => t.language)).toEqual(["en", "hi"]);
  });

  it("handles HTTP errors and network failures gracefully", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: "tt0137523" });

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      statusText: "Internal Server Error",
    } as Response);
    expect(await subdlService.fetchSubtitles(550, "movie")).toEqual([]);

    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network down"));
    expect(await subdlService.fetchSubtitles(550, "movie")).toEqual([]);
  });

  it("caches non-empty results in memory and respects clearCache()", async () => {
    vi.spyOn(tmdb, "getExternalIds").mockResolvedValue({ imdb_id: "tt0137523" });

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        subtitles: [
          { url: "https://subs5.strem.io/1", lang: "eng", subtitleFileName: "1.srt" },
        ],
      }),
    } as Response);
    globalThis.fetch = fetchMock;

    const first = await subdlService.fetchSubtitles(550, "movie", undefined, undefined, "en");
    const second = await subdlService.fetchSubtitles(550, "movie", undefined, undefined, "en");
    expect(first).toEqual(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    subdlService.clearCache();
    await subdlService.fetchSubtitles(550, "movie", undefined, undefined, "en");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  describe("isMatchingTvEpisode", () => {
    it("matches target season and episode from filename or OpenSubtitles fields", () => {
      expect(isMatchingTvEpisode({}, { name: "MobLand.S01E06.1080p.srt" }, 1, 6)).toBe(true);
      expect(isMatchingTvEpisode({ subtitleFileName: "Show.s01e06.vtt" }, undefined, 1, 6)).toBe(true);
      expect(isMatchingTvEpisode({}, { name: "Show.1x06.srt" }, 1, 6)).toBe(true);
      expect(isMatchingTvEpisode({ season: 1, episode: 6 }, undefined, 1, 6)).toBe(true);
    });

    it("rejects wrong season or wrong episode", () => {
      expect(isMatchingTvEpisode({}, { name: "MobLand S02E05 eng.srt" }, 1, 6)).toBe(false);
      expect(isMatchingTvEpisode({}, { name: "MobLand S01E05 eng.srt" }, 1, 6)).toBe(false);
      expect(isMatchingTvEpisode({ season: 1, episode: 5 }, undefined, 1, 6)).toBe(false);
    });
  });
});
