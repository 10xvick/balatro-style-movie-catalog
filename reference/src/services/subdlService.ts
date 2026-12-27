import { tmdb } from "../api/tmdb";
import { preferencesService } from "./preferencesService";

export interface SubtitleTrack {
  url: string;
  language: string;
  label: string;
  serverName: string;
  mimeType: string;
}

const OPENSUBTITLES_V3_BASE = "https://opensubtitles-v3.strem.io/subtitles";

/**
 * ISO 639-1 (2-letter) to ISO 639-2/B (3-letter) mapping for common subtitle languages.
 * Stremio's OpenSubtitles v3 addon returns 3-letter `lang` codes (e.g. "eng", "hin").
 */
const ISO2_TO_ISO3: Record<string, string[]> = {
  en: ["eng"],
  hi: ["hin"],
  es: ["spa"],
  fr: ["fre", "fra"],
  de: ["ger", "deu"],
  it: ["ita"],
  pt: ["por", "pob"],
  ru: ["rus"],
  ja: ["jpn"],
  ko: ["kor"],
  zh: ["chi", "zho", "zht"],
  ar: ["ara"],
  tr: ["tur"],
  nl: ["dut", "nld"],
  pl: ["pol"],
  sv: ["swe"],
  da: ["dan"],
  no: ["nor"],
  fi: ["fin"],
  cs: ["cze", "ces"],
  hu: ["hun"],
  ro: ["rum", "ron"],
  el: ["gre", "ell"],
  he: ["heb"],
  th: ["tha"],
  vi: ["vie"],
  id: ["ind"],
  ms: ["may", "msa"],
  uk: ["ukr"],
  bn: ["ben"],
  ta: ["tam"],
  te: ["tel"],
  ml: ["mal"],
  mr: ["mar"],
  pa: ["pan"],
  ur: ["urd"],
  fa: ["per", "fas"],
};

const ISO3_TO_ISO2: Record<string, string> = Object.entries(ISO2_TO_ISO3).reduce(
  (acc, [iso2, iso3List]) => {
    for (const iso3 of iso3List) {
      acc[iso3] = iso2;
    }
    return acc;
  },
  {} as Record<string, string>,
);

export function normalizeSubtitleLanguage(lang: string): string {
  const lower = (lang || "").trim().toLowerCase();
  if (!lower) return "en";
  return ISO3_TO_ISO2[lower] || lower;
}

function expandLanguageFilter(languages: string): Set<string> {
  const allowed = new Set<string>();
  for (const raw of languages.split(",")) {
    const code = raw.trim().toLowerCase();
    if (!code) continue;
    allowed.add(code);
    const mapped = ISO2_TO_ISO3[code];
    if (mapped) {
      for (const m of mapped) allowed.add(m);
    }
  }
  return allowed;
}

export function isMatchingTvEpisode(
  sub: any,
  file: any | undefined,
  targetSeason: number,
  targetEpisode: number,
): boolean {
  const fileName = file?.name || sub?.subtitleFileName || "";
  const subName = sub?.release_name || sub?.name || sub?.movieReleaseName || "";

  // Helper to parse season & episode from string
  const parseSE = (str: string) => {
    if (!str) return null;
    const m1 = str.match(
      /(?:s|season\s*)0*(\d+)[.\s_-]*(?:e|ep|episode\s*)0*(\d+)/i,
    );
    if (m1) return { season: parseInt(m1[1], 10), episode: parseInt(m1[2], 10) };
    const m2 = str.match(/\b0*(\d+)x0*(\d+)\b/i);
    if (m2) return { season: parseInt(m2[1], 10), episode: parseInt(m2[2], 10) };
    const mSpace = str.match(/\b0*(\d{1,2})\s+0*(\d{1,2})\b/);
    if (mSpace)
      return { season: parseInt(mSpace[1], 10), episode: parseInt(mSpace[2], 10) };
    return null;
  };

  const fileParsed = parseSE(fileName);
  if (fileParsed) {
    return (
      fileParsed.season === targetSeason && fileParsed.episode === targetEpisode
    );
  }

  // If file starts with episode number (e.g. "06 The Iron Throne.srt") inside a season pack
  const fileEpOnly = fileName.match(/^(?:\[.*?\]\s*)?0*(\d+)\b/);
  if (fileEpOnly) {
    const epNum = parseInt(fileEpOnly[1], 10);
    const subSeason =
      typeof sub.season === "number"
        ? sub.season
        : parseInt(String(sub.season), 10);
    if (!isNaN(subSeason)) {
      return subSeason === targetSeason && epNum === targetEpisode;
    }
  }

  // Check metadata on sub object
  const subSeason =
    typeof sub.season === "number"
      ? sub.season
      : parseInt(String(sub.season), 10);
  const subEpisode =
    typeof sub.episode === "number"
      ? sub.episode
      : parseInt(String(sub.episode), 10);

  if (!isNaN(subSeason) && !isNaN(subEpisode)) {
    return subSeason === targetSeason && subEpisode === targetEpisode;
  }

  const subParsed = parseSE(subName);
  if (subParsed) {
    return (
      subParsed.season === targetSeason && subParsed.episode === targetEpisode
    );
  }

  return false;
}

class SubdlService {
  private cache = new Map<string, SubtitleTrack[]>();

  public clearCache(): void {
    this.cache.clear();
  }

  /**
   * Fetches keyless subtitles from Stremio's OpenSubtitles v3 addon using TMDB ID
   * resolved to IMDb ID via TMDB `/external_ids` (cached 24h client / 7d edge).
   */
  public async fetchSubtitles(
    tmdbId: number,
    type: "movie" | "tv",
    season?: number,
    episode?: number,
    languages?: string,
  ): Promise<SubtitleTrack[]> {
    if (!tmdbId || tmdbId <= 0) {
      return [];
    }

    const isTv =
      type === "tv" &&
      typeof season === "number" &&
      typeof episode === "number";

    if (type === "tv" && !isTv) {
      return [];
    }

    const effectiveLanguages =
      languages && languages.trim().length > 0
        ? languages
        : (
            preferencesService.getPreferences()?.subtitleLanguages || [
              "en",
              "hi",
            ]
          ).join(",");

    const cacheKey = `${tmdbId}:${type}:${season || 0}:${episode || 0}:${effectiveLanguages}`;
    if (this.cache.has(cacheKey)) {
      return [...this.cache.get(cacheKey)!];
    }

    try {
      const externalIds = await tmdb.getExternalIds(type, tmdbId);
      const imdbId = externalIds?.imdb_id?.trim() || "";
      if (!imdbId || !/^tt\d+$/.test(imdbId)) {
        return [];
      }

      const url = isTv
        ? `${OPENSUBTITLES_V3_BASE}/series/${imdbId}:${season}:${episode}.json`
        : `${OPENSUBTITLES_V3_BASE}/movie/${imdbId}.json`;

      const response = await fetch(url);
      if (!response.ok) {
        console.warn(
          `[Subtitles] OpenSubtitles v3 error ${response.status}: ${response.statusText}`,
        );
        return [];
      }

      const data = await response.json();
      if (!data || !Array.isArray(data.subtitles)) {
        return [];
      }

      const allowedLangs = effectiveLanguages
        ? expandLanguageFilter(effectiveLanguages)
        : null;
      const tracks: SubtitleTrack[] = [];
      const seenUrls = new Set<string>();

      // Prefer UTF-8 encoded entries when deduplicating/ordering
      const sortedSubs = [...data.subtitles].sort((a, b) => {
        const aUtf8 = String(a?.SubEncoding || "").toUpperCase() === "UTF-8" ? 1 : 0;
        const bUtf8 = String(b?.SubEncoding || "").toUpperCase() === "UTF-8" ? 1 : 0;
        return bUtf8 - aUtf8;
      });

      for (const sub of sortedSubs) {
        if (!sub?.url || typeof sub.url !== "string") continue;

        const rawLang = String(sub.lang || sub.language || "eng").toLowerCase();
        const normalizedLang = normalizeSubtitleLanguage(rawLang);
        if (
          allowedLangs &&
          allowedLangs.size > 0 &&
          !allowedLangs.has(rawLang) &&
          !allowedLangs.has(normalizedLang)
        ) {
          continue;
        }

        if (isTv && !isMatchingTvEpisode(sub, undefined, season, episode)) {
          continue;
        }

        const fullUrl = sub.url;
        if (seenUrls.has(fullUrl)) continue;
        seenUrls.add(fullUrl);

        const label =
          sub.subtitleFileName ||
          sub.movieReleaseName ||
          sub.release_name ||
          sub.name ||
          `Subtitles (${normalizedLang})`;

        tracks.push({
          url: fullUrl,
          language: normalizedLang,
          label,
          serverName: "SubDL",
          mimeType: fullUrl.toLowerCase().endsWith(".vtt")
            ? "text/vtt"
            : "application/x-subrip",
        });
      }

      if (tracks.length > 0) {
        this.cache.set(cacheKey, tracks);
      }
      return tracks;
    } catch (err) {
      console.warn("[Subtitles] Failed to fetch OpenSubtitles v3 subtitles:", err);
      return [];
    }
  }
}

export const subdlService = new SubdlService();
export default subdlService;
