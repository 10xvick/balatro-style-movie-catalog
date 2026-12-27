import { networkService } from "../services/networkService";
import { preferencesService } from "../services/preferencesService";

const CLIENT_API_KEY =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_TMDB_API_KEY
    ? (import.meta.env.VITE_TMDB_API_KEY as string)
    : "";
const BASE_URL = "https://api.themoviedb.org/3";
const TMDB_PROXY_URL =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_TMDB_PROXY_URL
    ? (import.meta.env.VITE_TMDB_PROXY_URL as string)
    : "https://civet-analytics.vickyhifive10.workers.dev/api/tmdb";

export interface Movie {
  id: number;
  title?: string;
  name?: string; // TV shows use name instead of title
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  vote_average: number;
  vote_count?: number;
  popularity?: number;
  release_date?: string;
  first_air_date?: string;
  genre_ids?: number[];
  media_type?: string;
  character?: string;
  job?: string;
  department?: string;
  adult?: boolean;
}

export interface Genre {
  id: number;
  name: string;
}

export interface DynamicGenreItem {
  id: string;
  name: string;
  movieGenreId?: number;
  tvGenreId?: number;
}

let cachedMovieGenres: Genre[] | null = null;
let cachedTVGenres: Genre[] | null = null;

export interface Episode {
  id: number;
  name: string;
  overview: string;
  episode_number: number;
  season_number: number;
  still_path: string | null;
  runtime: number;
  air_date: string | null;
}

export interface Season {
  id: number;
  name: string;
  overview: string;
  season_number: number;
  episode_count: number;
  poster_path: string | null;
  air_date: string | null;
}

export interface CastMember {
  id: number;
  name: string;
  character: string;
  profile_path: string | null;
}

export interface CrewMember {
  id: number;
  name: string;
  job: string;
  department: string;
  profile_path: string | null;
}

export interface Credits {
  cast: CastMember[];
  crew: CrewMember[];
}

export interface PersonDetail {
  id: number;
  name: string;
  biography?: string;
  birthday?: string | null;
  deathday?: string | null;
  place_of_birth?: string | null;
  profile_path: string | null;
  known_for_department?: string;
  also_known_as?: string[];
  popularity?: number;
}

export interface PersonCredits {
  cast: (Movie & { character?: string })[];
  crew: (Movie & { job?: string; department?: string })[];
}

export interface MovieDetail extends Movie {
  runtime?: number | null;
  episode_run_time?: number[] | null;
  number_of_seasons?: number | null;
  number_of_episodes?: number | null;
  genres: Genre[];
  tagline?: string;
  status?: string;
  cast?: CastMember[];
  credits?: Credits;
  created_by?: { id: number; name: string; profile_path: string | null }[];
  seasons?: Season[];
  belongs_to_collection?: {
    id: number;
    name: string;
    poster_path: string | null;
    backdrop_path: string | null;
  } | null;
}

export function mediaTitle(item: Movie): string {
  return item.title || item.name || "Untitled";
}

export function mediaDate(item: Movie): string {
  return item.release_date || item.first_air_date || "";
}

export function mediaYear(item: Movie): string {
  const d = mediaDate(item);
  return d ? d.substring(0, 4) : "";
}

export function mediaExactDate(item: Movie): string {
  const d = mediaDate(item);
  if (!d) return "";
  try {
    const parts = d.split("-");
    if (parts.length < 3) return d;
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const date = new Date(year, month, day);
    return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
  } catch {
    return d;
  }
}

export function mediaCreditRole(item: {
  character?: string;
  job?: string;
  role?: string;
  isDirector?: boolean;
}): string {
  if (item.character && item.character.trim()) {
    return item.character.trim();
  }
  if (item.isDirector) {
    return "Director";
  }
  if (item.role && item.role.trim()) {
    return item.role.trim();
  }
  if (item.job && item.job.trim()) {
    return item.job.trim();
  }
  return "";
}

export function mediaCreditSubtitle(item: any): string {
  const role = mediaCreditRole(item);
  const date = mediaExactDate(item) || mediaYear(item);
  if (role && date) {
    return `${role} • ${date}`;
  }
  return role || date || "";
}

export function isItemReleased(item: Movie): boolean {
  const d = mediaDate(item);
  if (!d || d.trim() === "") return false;
  const today = new Date().toISOString().split("T")[0];
  return d <= today;
}

export function isItemUpcoming(item: Movie): boolean {
  const d = mediaDate(item);
  if (!d) return false;
  const today = new Date().toISOString().split("T")[0];
  return d > today;
}

export function isUnreleasedContent(
  detail: (Movie & { status?: string }) | null | undefined,
  type?: "movie" | "tv",
  episodeAirDate?: string | null,
  seasonAirDate?: string | null,
): boolean {
  if (!detail) return false;

  const today = new Date().toISOString().split("T")[0];

  // 1. Check TV episode air date if provided
  if (type === "tv" && episodeAirDate) {
    if (episodeAirDate > today) return true;
  }

  // 2. Check TV season air date if provided
  if (type === "tv" && seasonAirDate) {
    if (seasonAirDate > today) return true;
  }

  // 3. Check title release / first air date
  const d = mediaDate(detail);
  if (d && d > today) {
    return true;
  }

  // 4. Check explicit TMDB production status
  if (detail.status) {
    const s = detail.status.toLowerCase().trim();
    if (
      s === "planned" ||
      s === "in production" ||
      s === "post production" ||
      s === "upcoming"
    ) {
      return true;
    }
  }

  return false;
}

export function mediaType(item: Movie): "movie" | "tv" {
  if (item.media_type === "tv") return "tv";
  if (item.media_type === "movie") return "movie";
  return item.name && !item.title ? "tv" : "movie";
}

// Two-tier 24-hour cache: L1 In-Memory Map (0ms) + L2 Persistent Storage (localStorage)
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CACHE_PREFIX = "civettv_tmdb_cache:";
const fetchCache = new Map<string, { data: unknown; ts: number }>();

function getCachedResponse<T>(key: string): T | null {
  const now = Date.now();
  // 1. Check L1 in-memory cache
  const memCached = fetchCache.get(key);
  if (memCached && now - memCached.ts < CACHE_TTL_MS) {
    return memCached.data as T;
  }

  // 2. Check L2 persistent disk storage (localStorage)
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(CACHE_PREFIX + key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.ts === "number" && now - parsed.ts < CACHE_TTL_MS) {
          fetchCache.set(key, parsed);
          return parsed.data as T;
        } else {
          window.localStorage.removeItem(CACHE_PREFIX + key);
        }
      }
    } catch {
      // Storage read error ignored
    }
  }

  return null;
}

function setCachedResponse(key: string, data: unknown): void {
  const entry = { data, ts: Date.now() };
  fetchCache.set(key, entry);

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Quota exceeded: clean expired keys and retry
      try {
        pruneExpiredCache();
        window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
      } catch {
        // Fallback to in-memory only
      }
    }
  }
}

function pruneExpiredCache(): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  const now = Date.now();
  const keysToRemove: string[] = [];

  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith(CACHE_PREFIX)) {
      try {
        const val = window.localStorage.getItem(k);
        if (val) {
          const parsed = JSON.parse(val);
          if (!parsed.ts || now - parsed.ts >= CACHE_TTL_MS) {
            keysToRemove.push(k);
          }
        }
      } catch {
        keysToRemove.push(k);
      }
    }
  }

  for (const k of keysToRemove) {
    window.localStorage.removeItem(k);
  }
}

export const tmdb = {
  clearCache(): void {
    fetchCache.clear();
    if (typeof window !== "undefined" && window.localStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(CACHE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.localStorage.removeItem(k);
      }
    }
  },
  // Low-RAM TV budgeted image sizing with permanent CDN edge caching
  posterUrl(path: string | null, size: "w342" | "w500" = "w342", direct = false): string {
    if (!path) return "";
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const base = direct ? "https://image.tmdb.org/t/p" : "https://i0.wp.com/image.tmdb.org/t/p";
    return `${base}/${size}${cleanPath}`;
  },

  backdropUrl(path: string | null, size: "w780" | "w1280" = "w780", direct = false): string {
    if (!path) return "";
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const base = direct ? "https://image.tmdb.org/t/p" : "https://i0.wp.com/image.tmdb.org/t/p";
    return `${base}/${size}${cleanPath}`;
  },

  profileUrl(path: string | null, size: "w185" | "w45" | "h632" | "original" = "w185", direct = false): string {
    if (!path) return "";
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    const base = direct ? "https://image.tmdb.org/t/p" : "https://i0.wp.com/image.tmdb.org/t/p";
    return `${base}/${size}${cleanPath}`;
  },

  async fetchJson<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const useProxy = Boolean(TMDB_PROXY_URL);
    const targetBase = useProxy ? TMDB_PROXY_URL : BASE_URL;

    const url = new URL(`${targetBase}${path}`);
    if (!useProxy && CLIENT_API_KEY) {
      url.searchParams.set("api_key", CLIENT_API_KEY);
    }
    for (const [k, v] of Object.entries(params)) {
      if (k === "query" && typeof v === "string") {
        url.searchParams.set(k, v.trim().toLowerCase());
      } else {
        url.searchParams.set(k, v);
      }
    }
    const key = url.toString();

    const cached = getCachedResponse<T>(key);
    if (cached !== null) {
      return cached;
    }

    const maxRetries = 3;
    let attempt = 0;
    let lastError: any = null;

    while (attempt < maxRetries) {
      attempt++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        let res: Response;
        try {
          res = await fetch(key, { signal: controller.signal });
        } catch (networkErr) {
          if (useProxy && CLIENT_API_KEY) {
            const directUrl = new URL(`${BASE_URL}${path}`);
            directUrl.searchParams.set("api_key", CLIENT_API_KEY);
            for (const [k, v] of Object.entries(params)) directUrl.searchParams.set(k, v);
            res = await fetch(directUrl.toString(), { signal: controller.signal });
          } else {
            throw networkErr;
          }
        }

        if (!res.ok && useProxy && CLIENT_API_KEY) {
          const directUrl = new URL(`${BASE_URL}${path}`);
          directUrl.searchParams.set("api_key", CLIENT_API_KEY);
          for (const [k, v] of Object.entries(params)) directUrl.searchParams.set(k, v);
          res = await fetch(directUrl.toString(), { signal: controller.signal });
        }

        if (!res.ok) {
          if (res.status >= 400 && res.status < 500) {
            throw new Error(`TMDB ${res.status}: ${res.statusText}`);
          }
          throw new Error(`TMDB ${res.status}: ${res.statusText}`);
        }

        const data = await res.json();
        setCachedResponse(key, data);
        return data as T;
      } catch (err: any) {
        lastError = err;
        // Don't retry if it was a 4xx client error
        if (err?.message?.startsWith("TMDB 4")) {
          throw err;
        }
        if (attempt < maxRetries) {
          await new Promise((resolve) => setTimeout(resolve, attempt * 1000));
        }
      } finally {
        clearTimeout(timer);
      }
    }

    if (typeof window !== "undefined" && typeof navigator !== "undefined" && !navigator.onLine) {
      networkService.setOnline(false);
    }
    throw lastError;
  },

  trendingAll(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/trending/all/week", { page: String(page) });
  },

  trendingMovies(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/trending/movie/week", { page: String(page) });
  },

  trendingTV(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/trending/tv/week", { page: String(page) });
  },

  upcomingDiscoverMovies(page = 1): Promise<{ results: Movie[] }> {
    const today = new Date().toISOString().split("T")[0];
    return this.fetchJson("/discover/movie", {
      page: String(page),
      "primary_release_date.gte": today,
      sort_by: "popularity.desc",
    });
  },

  upcomingDiscoverTV(page = 1): Promise<{ results: Movie[] }> {
    const today = new Date().toISOString().split("T")[0];
    return this.fetchJson("/discover/tv", {
      page: String(page),
      "first_air_date.gte": today,
      sort_by: "popularity.desc",
    });
  },

  popularMovies(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/movie/popular", { page: String(page) });
  },

  popularTV(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/tv/popular", { page: String(page) });
  },

  topRatedMovies(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/movie/top_rated", { page: String(page) });
  },

  topRatedTV(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/tv/top_rated", { page: String(page) });
  },

  upcomingMovies(page = 1): Promise<{ results: Movie[] }> {
    return this.fetchJson("/movie/upcoming", { page: String(page) });
  },

  movieDetails(id: number): Promise<MovieDetail> {
    return this.fetchJson(`/movie/${id}`, { append_to_response: "credits,videos" });
  },

  tvDetails(id: number): Promise<MovieDetail> {
    return this.fetchJson(`/tv/${id}`, { append_to_response: "credits,videos" });
  },

  tvSeason(id: number, season: number): Promise<{ episodes: Episode[] }> {
    return this.fetchJson(`/tv/${id}/season/${season}`);
  },

  collection(collectionId: number): Promise<{ id: number; name: string; parts: Movie[] }> {
    return this.fetchJson(`/collection/${collectionId}`);
  },

  async getSimilarMovies(
    id: number,
    type: "movie" | "tv" = "movie",
    country: string = "ALL",
    genreIds?: number[],
    collectionId?: number | null,
  ): Promise<{ results: Movie[] }> {
    const isFiltered = Boolean(country && country !== "ALL");
    const today = new Date().toISOString().split("T")[0];

    if (isFiltered) {
      const validGenreIds = (genreIds || []).filter(
        (g) => typeof g === "number" && !isNaN(g) && g > 0,
      );
      const params: Record<string, string> = {
        with_origin_country: country,
        sort_by: "popularity.desc",
        page: "1",
      };
      if (type === "tv") {
        params["first_air_date.lte"] = today;
      } else {
        params["primary_release_date.lte"] = today;
      }

      if (validGenreIds.length > 0) {
        params.with_genres = validGenreIds.join("|");
      }

      const res =
        type === "tv"
          ? await this.discoverTV(params)
          : await this.discoverMovies(params);
      let items: Movie[] = (res.results || [])
        .map((m) => ({ ...m, media_type: type }))
        .filter((m) => m.id !== id && isItemReleased(m) && Boolean(m.poster_path));

      // Fallback without genre constraint if country results are sparse (< 4 items)
      if (items.length < 4 && validGenreIds.length > 0) {
        const fallbackParams = { ...params };
        delete fallbackParams.with_genres;
        const fallbackRes =
          type === "tv"
            ? await this.discoverTV(fallbackParams)
            : await this.discoverMovies(fallbackParams);
        const fallbackItems: Movie[] = (fallbackRes.results || [])
          .map((m) => ({ ...m, media_type: type }))
          .filter(
            (m) => m.id !== id && isItemReleased(m) && Boolean(m.poster_path),
          );

        const seen = new Set(items.map((m) => m.id));
        for (const item of fallbackItems) {
          if (!seen.has(item.id)) {
            items.push(item);
            seen.add(item.id);
          }
        }
      }

      return { results: items.slice(0, 18) };
    }

    // Default / ALL:
    // 1. If movie belongs to a franchise collection (e.g. Star Wars, Harry Potter), fetch collection parts first.
    // 2. Query TMDB collaborative recommendations (/${type}/${id}/recommendations).
    // 3. Fallback to keyword/genre-similarity (/${type}/${id}/similar) only if < 18 items.
    const items: Movie[] = [];
    const seen = new Set<number>([id]);

    if (type === "movie" && collectionId) {
      try {
        const col = await this.collection(collectionId);
        const parts = (col.parts || [])
          .map((m) => ({ ...m, media_type: "movie" as const }))
          .filter(
            (m) => m.id !== id && isItemReleased(m) && Boolean(m.poster_path),
          );
        for (const p of parts) {
          if (!seen.has(p.id)) {
            seen.add(p.id);
            items.push(p);
          }
        }
      } catch {
        // ignore collection error
      }
    }

    try {
      const rec = await this.fetchJson<{ results?: Movie[] }>(
        `/${type}/${id}/recommendations`,
      );
      const recItems = (rec.results || [])
        .map((m: Movie) => ({ ...m, media_type: m.media_type || type }))
        .filter(
          (m: Movie) =>
            m.id !== id && isItemReleased(m) && Boolean(m.poster_path),
        );
      for (const r of recItems) {
        if (!seen.has(r.id)) {
          seen.add(r.id);
          items.push(r);
        }
      }
    } catch {
      // ignore recommendations error
    }

    if (items.length < 18) {
      try {
        const sim = await this.fetchJson<{ results?: Movie[] }>(
          `/${type}/${id}/similar`,
        );
        const simItems = (sim.results || [])
          .map((m: Movie) => ({ ...m, media_type: m.media_type || type }))
          .filter(
            (m: Movie) =>
              m.id !== id && isItemReleased(m) && Boolean(m.poster_path),
          );
        for (const s of simItems) {
          if (!seen.has(s.id)) {
            seen.add(s.id);
            items.push(s);
          }
        }
      } catch {
        // ignore similar error
      }
    }

    return { results: items.slice(0, 18) };
  },

  searchMulti(query: string, page = 1, includeAdult?: boolean): Promise<{ results: Movie[] }> {
    const shouldIncludeAdult =
      includeAdult !== undefined
        ? includeAdult
        : preferencesService.getIncludeAdultSearch();
    return this.fetchJson("/search/multi", {
      query,
      page: String(page),
      include_adult: shouldIncludeAdult ? "true" : "false",
    });
  },

  personCredits(personId: number): Promise<PersonCredits> {
    return this.fetchJson(`/person/${personId}/combined_credits`);
  },

  personDetails(personId: number): Promise<PersonDetail> {
    return this.fetchJson(`/person/${personId}`);
  },

  searchPerson(query: string, includeAdult?: boolean): Promise<{ results: { id: number; name: string; profile_path: string | null; known_for_department?: string }[] }> {
    const shouldIncludeAdult =
      includeAdult !== undefined
        ? includeAdult
        : preferencesService.getIncludeAdultSearch();
    return this.fetchJson("/search/person", {
      query,
      include_adult: shouldIncludeAdult ? "true" : "false",
    });
  },

  async searchUnified(query: string, personId?: number | null, includeAdult?: boolean): Promise<Movie[]> {
    const qTrim = (query || "").trim();
    const shouldIncludeAdult =
      includeAdult !== undefined
        ? includeAdult
        : preferencesService.getIncludeAdultSearch();

    // 1. If explicit personId provided (e.g. from cast or director tile click)
    if (personId) {
      try {
        const credits = await this.personCredits(personId);
        const directed = (credits.crew || []).filter(
          (c) => c.job === "Director" || c.department === "Directing"
        );
        const keyCrew = (credits.crew || []).filter(
          (c) =>
            c.job === "Director" ||
            c.department === "Directing" ||
            c.department === "Writing" ||
            c.job === "Creator" ||
            c.job === "Producer"
        );
        const allItems = [...directed, ...(credits.cast || []), ...keyCrew];
        const seen = new Set<number>();
        return allItems
          .filter((item) => {
            if (!item.id || !item.poster_path || seen.has(item.id)) return false;
            if (!shouldIncludeAdult && (item as any).adult === true) return false;
            seen.add(item.id);
            return true;
          })
          .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
      } catch (err) {
        console.error("Failed to fetch person credits:", err);
      }
    }

    if (!qTrim) return [];

    // 2. Query searchMulti
    let multiRes: { results?: (Movie & { known_for_department?: string; known_for?: Movie[] })[] } = { results: [] };
    try {
      multiRes =
        includeAdult !== undefined
          ? await this.searchMulti(qTrim, 1, includeAdult)
          : await this.searchMulti(qTrim);
    } catch (err) {
      console.error("searchMulti failed:", err);
    }

    const results = multiRes.results || [];
    const directTitles = results.filter(
      (r) =>
        (r.media_type === "movie" ||
          r.media_type === "tv" ||
          (!r.media_type && (r.title || r.name))) &&
        r.poster_path &&
        (shouldIncludeAdult || !(r as any).adult)
    );
    const persons = results.filter((r) => r.media_type === "person");

    // 3. If persons found, fetch their combined credits
    const personTitles: Movie[] = [];
    if (persons.length > 0) {
      const topPersons = persons.slice(0, 2);
      for (const p of topPersons) {
        try {
          const credits = await this.personCredits(p.id);
          const isDirector = p.known_for_department === "Directing";
          const pDirecting = (credits.crew || []).filter(
            (c) => c.job === "Director" || c.department === "Directing"
          );
          const keyCrew = (credits.crew || []).filter(
            (c) =>
              c.job === "Director" ||
              c.department === "Directing" ||
              c.department === "Writing" ||
              c.job === "Creator" ||
              c.job === "Producer"
          );
          const pItems = isDirector
            ? [...pDirecting, ...(credits.cast || []), ...keyCrew]
            : [...(credits.cast || []), ...pDirecting, ...keyCrew];
          personTitles.push(...pItems);
        } catch {}
      }
    }

    const seenPerson = new Set<number>();
    const sortedPersonTitles = personTitles
      .filter((item) => {
        if (!item.id || !item.poster_path || seenPerson.has(item.id)) return false;
        if (!shouldIncludeAdult && (item as any).adult === true) return false;
        seenPerson.add(item.id);
        return true;
      })
      .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));

    // Determine ranking:
    const exactTitleMatch = directTitles.find(
      (t) => (t.title || t.name || "").toLowerCase() === qTrim.toLowerCase()
    );

    const isPersonFirst =
      persons.length > 0 &&
      (!exactTitleMatch || directTitles.length <= 1);

    const combined = isPersonFirst
      ? [...sortedPersonTitles, ...directTitles]
      : [...directTitles, ...sortedPersonTitles];

    const finalSeen = new Set<number>();
    const finalResults: Movie[] = [];
    for (const item of combined) {
      if (item.id && item.poster_path && !finalSeen.has(item.id)) {
        finalSeen.add(item.id);
        finalResults.push(item);
      }
    }

    return finalResults;
  },

  movieGenres(): Promise<{ genres: Genre[] }> {
    return this.fetchJson("/genre/movie/list");
  },

  tvGenres(): Promise<{ genres: Genre[] }> {
    return this.fetchJson("/genre/tv/list");
  },

  discoverMovies(params: Record<string, string> = {}): Promise<{ results: Movie[]; total_pages?: number; total_results?: number }> {
    return this.fetchJson("/discover/movie", params);
  },

  discoverTV(params: Record<string, string> = {}): Promise<{ results: Movie[]; total_pages?: number; total_results?: number }> {
    return this.fetchJson("/discover/tv", params);
  },

  async getCatalog(
    category: "all" | "movie" | "tv" = "all",
    country: string = "ALL",
    _genres?: string[],
  ): Promise<CatalogData> {
    let trendingRaw: Movie[] = [];
    let upcomingRaw: Movie[] = [];
    const today = new Date().toISOString().split("T")[0];
    const isFiltered = Boolean(country && country !== "ALL");

    if (isFiltered) {
      if (category === "movie") {
        const [trendRes, upRes] = await Promise.all([
          this.discoverMovies({
            with_origin_country: country,
            "primary_release_date.lte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
          this.discoverMovies({
            with_origin_country: country,
            "primary_release_date.gte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
        ]);
        trendingRaw = (trendRes.results || []).map((m) => ({ ...m, media_type: "movie" }));
        upcomingRaw = (upRes.results || []).map((m) => ({ ...m, media_type: "movie" }));
      } else if (category === "tv") {
        const [trendRes, upRes] = await Promise.all([
          this.discoverTV({
            with_origin_country: country,
            "first_air_date.lte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
          this.discoverTV({
            with_origin_country: country,
            "first_air_date.gte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
        ]);
        trendingRaw = (trendRes.results || []).map((m) => ({ ...m, media_type: "tv" }));
        upcomingRaw = (upRes.results || []).map((m) => ({ ...m, media_type: "tv" }));
      } else {
        const [mTrend, tTrend, mUp, tUp] = await Promise.all([
          this.discoverMovies({
            with_origin_country: country,
            "primary_release_date.lte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
          this.discoverTV({
            with_origin_country: country,
            "first_air_date.lte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
          this.discoverMovies({
            with_origin_country: country,
            "primary_release_date.gte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
          this.discoverTV({
            with_origin_country: country,
            "first_air_date.gte": today,
            sort_by: "popularity.desc",
            page: "1",
          }),
        ]);
        const mTrendList = (mTrend.results || []).map((m) => ({ ...m, media_type: "movie" }));
        const tTrendList = (tTrend.results || []).map((m) => ({ ...m, media_type: "tv" }));
        const maxTrendLen = Math.max(mTrendList.length, tTrendList.length);
        for (let i = 0; i < maxTrendLen; i++) {
          if (mTrendList[i]) trendingRaw.push(mTrendList[i]);
          if (tTrendList[i]) trendingRaw.push(tTrendList[i]);
        }

        const mUpList = (mUp.results || []).map((m) => ({ ...m, media_type: "movie" }));
        const tUpList = (tUp.results || []).map((m) => ({ ...m, media_type: "tv" }));
        const maxUpLen = Math.max(mUpList.length, tUpList.length);
        for (let i = 0; i < maxUpLen; i++) {
          if (mUpList[i]) upcomingRaw.push(mUpList[i]);
          if (tUpList[i]) upcomingRaw.push(tUpList[i]);
        }
      }
    } else {
      if (category === "movie") {
        const [trendRes, upRes] = await Promise.all([
          this.trendingMovies(1),
          this.upcomingDiscoverMovies(1),
        ]);
        trendingRaw = (trendRes.results || []).map((m) => ({ ...m, media_type: "movie" }));
        upcomingRaw = (upRes.results || []).map((m) => ({ ...m, media_type: "movie" }));
      } else if (category === "tv") {
        const [trendRes, upRes] = await Promise.all([
          this.trendingTV(1),
          this.upcomingDiscoverTV(1),
        ]);
        trendingRaw = (trendRes.results || []).map((m) => ({ ...m, media_type: "tv" }));
        upcomingRaw = (upRes.results || []).map((m) => ({ ...m, media_type: "tv" }));
      } else {
        const [trendAll, upMovies, upTv] = await Promise.all([
          this.trendingAll(1),
          this.upcomingDiscoverMovies(1),
          this.upcomingDiscoverTV(1),
        ]);
        trendingRaw = trendAll.results || [];
        const mList = (upMovies.results || []).map((m) => ({ ...m, media_type: "movie" }));
        const tList = (upTv.results || []).map((m) => ({ ...m, media_type: "tv" }));
        const maxLen = Math.max(mList.length, tList.length);
        for (let i = 0; i < maxLen; i++) {
          if (mList[i]) upcomingRaw.push(mList[i]);
          if (tList[i]) upcomingRaw.push(tList[i]);
        }
      }
    }

    const releasedTrending = trendingRaw
      .filter((item) => isItemReleased(item) && item.poster_path)
      .slice(0, 18);
    const futureUpcoming = upcomingRaw
      .filter((item) => isItemUpcoming(item) && item.poster_path)
      .slice(0, 18);

    const genreSections: GenreSectionData[] = [];

    const newReleasesTitle =
      category === "movie"
        ? "New Movies"
        : category === "tv"
          ? "New TV Shows"
          : "New Releases";

    return {
      heroMovie: releasedTrending[0] || trendingRaw[0] || null,
      trending: releasedTrending,
      newReleases: releasedTrending,
      upcoming: futureUpcoming,
      trendingTitle: newReleasesTitle,
      newReleasesTitle,
      upcomingTitle:
        category === "movie"
          ? "Upcoming Movies"
          : category === "tv"
            ? "Upcoming TV Shows"
            : "Upcoming Releases",
      genreSections,
    };
  },

  async getMovieGenres(): Promise<Genre[]> {
    if (cachedMovieGenres && cachedMovieGenres.length > 0) return cachedMovieGenres;
    try {
      const res = await this.fetchJson<{ genres: Genre[] }>("/genre/movie/list");
      cachedMovieGenres = res.genres || [];
      return cachedMovieGenres;
    } catch {
      return [];
    }
  },

  async getTVGenres(): Promise<Genre[]> {
    if (cachedTVGenres && cachedTVGenres.length > 0) return cachedTVGenres;
    try {
      const res = await this.fetchJson<{ genres: Genre[] }>("/genre/tv/list");
      cachedTVGenres = res.genres || [];
      return cachedTVGenres;
    } catch {
      return [];
    }
  },

  async getDynamicGenres(category: "all" | "movie" | "tv" = "all"): Promise<DynamicGenreItem[]> {
    if (category === "movie") {
      const mList = await this.getMovieGenres();
      return mList.map((g) => ({
        id: String(g.id),
        name: g.name,
        movieGenreId: g.id,
      }));
    }
    if (category === "tv") {
      const tList = await this.getTVGenres();
      return tList.map((g) => ({
        id: String(g.id),
        name: g.name,
        tvGenreId: g.id,
      }));
    }

    // Unified for Home ("all")
    const [mList, tList] = await Promise.all([
      this.getMovieGenres(),
      this.getTVGenres(),
    ]);

    const result: DynamicGenreItem[] = [];
    const usedTvIds = new Set<number>();

    for (const mg of mList) {
      const matchingTv = tList.find((tg) => tg.name.toLowerCase() === mg.name.toLowerCase());
      if (matchingTv) {
        usedTvIds.add(matchingTv.id);
        result.push({
          id: String(mg.id),
          name: mg.name,
          movieGenreId: mg.id,
          tvGenreId: matchingTv.id,
        });
      } else if (mg.id === 28) {
        result.push({
          id: String(mg.id),
          name: "Action",
          movieGenreId: 28,
          tvGenreId: 10759,
        });
      } else if (mg.id === 12) {
        result.push({
          id: String(mg.id),
          name: "Adventure",
          movieGenreId: 12,
          tvGenreId: 10759,
        });
      } else if (mg.id === 878) {
        result.push({
          id: String(mg.id),
          name: "Sci-Fi & Fantasy",
          movieGenreId: 878,
          tvGenreId: 10765,
        });
      } else {
        result.push({
          id: String(mg.id),
          name: mg.name,
          movieGenreId: mg.id,
        });
      }
    }

    for (const tg of tList) {
      if (
        !usedTvIds.has(tg.id) &&
        tg.id !== 10759 &&
        tg.id !== 10765
      ) {
        result.push({
          id: `tv-${tg.id}`,
          name: tg.name,
          tvGenreId: tg.id,
        });
      }
    }

    return result;
  },

  async getGenreTitles(
    genreId: string,
    category: "all" | "movie" | "tv" = "all",
    country: string = "ALL",
    page: number = 1,
    sortBy: string = "popularity.desc",
  ): Promise<{ results: Movie[]; genreName: string; totalPages: number }> {
    const genres = await this.getDynamicGenres(category);
    const matchedGenre =
      genres.find(
        (g) =>
          g.id === genreId ||
          String(g.movieGenreId) === genreId ||
          String(g.tvGenreId) === genreId ||
          g.name.toLowerCase() === genreId.toLowerCase(),
      ) || genres[0];

    if (!matchedGenre) {
      return { results: [], genreName: "Genre", totalPages: 1 };
    }

    const today = new Date().toISOString().split("T")[0];
    const isFiltered = Boolean(country && country !== "ALL");
    const isRatingSort = sortBy === "vote_average.desc";
    const isDateSort =
      sortBy === "primary_release_date.desc" || sortBy === "first_air_date.desc";

    const movieSort = isRatingSort
      ? "vote_average.desc"
      : isDateSort
        ? "primary_release_date.desc"
        : sortBy;
    const tvSort = isRatingSort
      ? "vote_average.desc"
      : isDateSort
        ? "first_air_date.desc"
        : sortBy;

    const movieParams: Record<string, string> = {
      page: String(page),
      sort_by: movieSort,
    };
    const tvParams: Record<string, string> = {
      page: String(page),
      sort_by: tvSort,
    };

    if (isRatingSort) {
      movieParams["vote_count.gte"] = "20";
      tvParams["vote_count.gte"] = "20";
    }
    if (isFiltered) {
      movieParams.with_origin_country = country;
      tvParams.with_origin_country = country;
    }

    const sortFn = isRatingSort
      ? (a: Movie, b: Movie) => {
          const diff = (b.vote_average || 0) - (a.vote_average || 0);
          if (diff !== 0) return diff;
          return (b.vote_count || 0) - (a.vote_count || 0);
        }
      : isDateSort
        ? (a: Movie, b: Movie) => {
            const dateA = mediaDate(a) || "";
            const dateB = mediaDate(b) || "";
            const diff = dateB.localeCompare(dateA);
            if (diff !== 0) return diff;
            return (b.popularity || 0) - (a.popularity || 0);
          }
        : null;

    if (category === "movie" || (matchedGenre.movieGenreId && !matchedGenre.tvGenreId)) {
      const res = await this.discoverMovies({
        ...movieParams,
        "primary_release_date.lte": today,
        with_genres: String(matchedGenre.movieGenreId),
      });
      const valid = (res.results || [])
        .map((m) => ({ ...m, media_type: "movie" as const }))
        .filter((m) => isItemReleased(m) && m.poster_path);
      if (sortFn) valid.sort(sortFn);
      return {
        results: valid.slice(0, 18),
        genreName: matchedGenre.name,
        totalPages: (res as any).total_pages || 1,
      };
    }

    if (category === "tv" || (matchedGenre.tvGenreId && !matchedGenre.movieGenreId)) {
      const res = await this.discoverTV({
        ...tvParams,
        "first_air_date.lte": today,
        with_genres: String(matchedGenre.tvGenreId),
      });
      const valid = (res.results || [])
        .map((m) => ({ ...m, media_type: "tv" as const }))
        .filter((m) => isItemReleased(m) && m.poster_path);
      if (sortFn) valid.sort(sortFn);
      return {
        results: valid.slice(0, 18),
        genreName: matchedGenre.name,
        totalPages: (res as any).total_pages || 1,
      };
    }

    // Both movie & tv
    const [mRes, tRes] = await Promise.all([
      this.discoverMovies({
        ...movieParams,
        "primary_release_date.lte": today,
        with_genres: String(matchedGenre.movieGenreId),
      }),
      this.discoverTV({
        ...tvParams,
        "first_air_date.lte": today,
        with_genres: String(matchedGenre.tvGenreId),
      }),
    ]);
    const mList = (mRes.results || [])
      .map((m) => ({ ...m, media_type: "movie" as const }))
      .filter((m) => isItemReleased(m) && m.poster_path);
    const tList = (tRes.results || [])
      .map((m) => ({ ...m, media_type: "tv" as const }))
      .filter((m) => isItemReleased(m) && m.poster_path);
    const interleaved: Movie[] = [];
    const maxLen = Math.max(mList.length, tList.length);
    for (let i = 0; i < maxLen; i++) {
      if (mList[i]) interleaved.push(mList[i]);
      if (tList[i]) interleaved.push(tList[i]);
    }
    if (sortFn) interleaved.sort(sortFn);
    return {
      results: interleaved.slice(0, 18),
      genreName: matchedGenre.name,
      totalPages: Math.max(
        (mRes as any).total_pages || 1,
        (tRes as any).total_pages || 1,
      ),
    };
  },

  async getNewReleasesExplorer(
    category: "all" | "movie" | "tv" = "all",
    country: string = "ALL",
    page: number = 1,
    year?: string,
    month?: string,
    pageSize?: number,
    sortBy: string = "primary_release_date.desc",
  ): Promise<{ results: Movie[]; totalPages: number }> {
    const isFiltered = Boolean(country && country !== "ALL");
    const today = new Date().toISOString().split("T")[0];
    const isRatingSort = sortBy === "vote_average.desc";

    const movieParams: Record<string, string> = {
      sort_by: isRatingSort ? "vote_average.desc" : "primary_release_date.desc",
    };
    const tvParams: Record<string, string> = {
      sort_by: isRatingSort ? "vote_average.desc" : "first_air_date.desc",
    };

    if (isRatingSort) {
      movieParams["vote_count.gte"] = "20";
      tvParams["vote_count.gte"] = "20";
    }

    if (isFiltered) {
      movieParams.with_origin_country = country;
      tvParams.with_origin_country = country;
    }

    let start = "";
    let end = "";
    let clampedEnd = today;

    if (year) {
      if (month && month !== "all") {
        const m = parseInt(month, 10);
        const y = parseInt(year, 10);
        const lastDay = new Date(y, m, 0).getDate();
        start = `${y}-${String(m).padStart(2, "0")}-01`;
        end = `${y}-${String(m).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
        if (start > today) {
          return { results: [], totalPages: 1 };
        }
        clampedEnd = end > today ? today : end;
        movieParams["primary_release_date.gte"] = start;
        movieParams["primary_release_date.lte"] = clampedEnd;
        tvParams["first_air_date.gte"] = start;
        tvParams["first_air_date.lte"] = clampedEnd;
      } else {
        start = `${year}-01-01`;
        end = `${year}-12-31`;
        if (start > today) {
          return { results: [], totalPages: 1 };
        }
        clampedEnd = end > today ? today : end;
        movieParams["primary_release_date.gte"] = start;
        movieParams["primary_release_date.lte"] = clampedEnd;
        tvParams["first_air_date.gte"] = start;
        tvParams["first_air_date.lte"] = clampedEnd;
      }
    } else {
      movieParams["primary_release_date.lte"] = today;
      tvParams["first_air_date.lte"] = today;
    }

    const isWithinRange = (item: Movie) => {
      if (!isItemReleased(item)) return false;
      const d = mediaDate(item);
      if (!d) return false;
      if (start && d < start) return false;
      if (clampedEnd && d > clampedEnd) return false;
      return true;
    };

    const sortByDateDesc = (a: Movie, b: Movie) => {
      const dateA = mediaDate(a) || "";
      const dateB = mediaDate(b) || "";
      const diff = dateB.localeCompare(dateA);
      if (diff !== 0) return diff;
      return (b.popularity || 0) - (a.popularity || 0);
    };

    const sortByRatingDesc = (a: Movie, b: Movie) => {
      const diff = (b.vote_average || 0) - (a.vote_average || 0);
      if (diff !== 0) return diff;
      return (b.vote_count || 0) - (a.vote_count || 0);
    };

    const sortFn = isRatingSort ? sortByRatingDesc : sortByDateDesc;

    const effPageSize = pageSize && pageSize > 0 ? pageSize : 20;
    const startIdx = (page - 1) * effPageSize;
    const endIdx = startIdx + effPageSize;
    const tmdbPageStart = Math.floor(startIdx / 20) + 1;
    const tmdbPageEnd = Math.floor((endIdx - 1) / 20) + 1;
    const tmdbPages: number[] = [];
    for (let p = tmdbPageStart; p <= tmdbPageEnd; p++) {
      tmdbPages.push(p);
    }

    if (category === "movie") {
      const responses = await Promise.all(
        tmdbPages.map((p) =>
          this.discoverMovies({ ...movieParams, page: String(p) }).catch(() => ({
            results: [] as Movie[],
            total_pages: 1,
          })),
        ),
      );
      const allResults = responses.flatMap((r) => r.results || []);
      const valid = allResults
        .map((m) => ({ ...m, media_type: "movie" as const }))
        .filter((m) => Boolean(m.poster_path) && isWithinRange(m));
      valid.sort(sortFn);

      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = valid.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = responses[0]?.total_pages || 1;
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));

      return {
        results: pageResults,
        totalPages,
      };
    } else if (category === "tv") {
      const responses = await Promise.all(
        tmdbPages.map((p) =>
          this.discoverTV({ ...tvParams, page: String(p) }).catch(() => ({
            results: [] as Movie[],
            total_pages: 1,
          })),
        ),
      );
      const allResults = responses.flatMap((r) => r.results || []);
      const valid = allResults
        .map((m) => ({ ...m, media_type: "tv" as const }))
        .filter((m) => Boolean(m.poster_path) && isWithinRange(m));
      valid.sort(sortFn);

      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = valid.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = responses[0]?.total_pages || 1;
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));

      return {
        results: pageResults,
        totalPages,
      };
    } else {
      const [mResponses, tResponses] = await Promise.all([
        Promise.all(
          tmdbPages.map((p) =>
            this.discoverMovies({ ...movieParams, page: String(p) }).catch(() => ({
              results: [] as Movie[],
              total_pages: 1,
            })),
          ),
        ),
        Promise.all(
          tmdbPages.map((p) =>
            this.discoverTV({ ...tvParams, page: String(p) }).catch(() => ({
              results: [] as Movie[],
              total_pages: 1,
            })),
          ),
        ),
      ]);
      const mList = mResponses
        .flatMap((r) => r.results || [])
        .map((m) => ({ ...m, media_type: "movie" as const }))
        .filter((m) => Boolean(m.poster_path) && isWithinRange(m));
      const tList = tResponses
        .flatMap((r) => r.results || [])
        .map((m) => ({ ...m, media_type: "tv" as const }))
        .filter((m) => Boolean(m.poster_path) && isWithinRange(m));
      const combined = [...mList, ...tList];
      combined.sort(sortFn);

      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = combined.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = Math.max(
        mResponses[0]?.total_pages || 1,
        tResponses[0]?.total_pages || 1,
      );
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));

      return {
        results: pageResults,
        totalPages,
      };
    }
  },

  async getGenreExplorer(
    genreId: string,
    category: "all" | "movie" | "tv" = "all",
    country: string = "ALL",
    page: number = 1,
    sortBy: string = "popularity.desc",
    pageSize?: number,
  ): Promise<{ results: Movie[]; totalPages: number }> {
    const effPageSize = pageSize && pageSize > 0 ? pageSize : 20;
    const startIdx = (page - 1) * effPageSize;
    const endIdx = startIdx + effPageSize;
    const tmdbPageStart = Math.floor(startIdx / 20) + 1;
    const tmdbPageEnd = Math.floor((endIdx - 1) / 20) + 1;
    const tmdbPages: number[] = [];
    for (let p = tmdbPageStart; p <= tmdbPageEnd; p++) {
      tmdbPages.push(p);
    }

    const responses = await Promise.all(
      tmdbPages.map((p) => this.getGenreTitles(genreId, category, country, p, sortBy)),
    );
    const allResults = responses.flatMap((r) => r.results || []);
    const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
    const pageResults = allResults.slice(offsetInBatch, offsetInBatch + effPageSize);
    const rawTotalPages = responses[0]?.totalPages || 1;
    const totalEstimated = rawTotalPages * 20;
    const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));

    return {
      results: pageResults,
      totalPages,
    };
  },

  async getUpcomingExplorer(
    category: "all" | "movie" | "tv" = "all",
    country: string = "ALL",
    page: number = 1,
    pageSize?: number,
  ): Promise<{ results: Movie[]; totalPages: number }> {
    const isFiltered = Boolean(country && country !== "ALL");
    const today = new Date().toISOString().split("T")[0];
    const effPageSize = pageSize && pageSize > 0 ? pageSize : 20;
    const startIdx = (page - 1) * effPageSize;
    const endIdx = startIdx + effPageSize;
    const tmdbPageStart = Math.floor(startIdx / 20) + 1;
    const tmdbPageEnd = Math.floor((endIdx - 1) / 20) + 1;
    const tmdbPages: number[] = [];
    for (let p = tmdbPageStart; p <= tmdbPageEnd; p++) {
      tmdbPages.push(p);
    }

    const baseParams: Record<string, string> = {
      sort_by: "popularity.desc",
    };
    if (isFiltered) {
      baseParams.with_origin_country = country;
    }

    if (category === "movie") {
      const responses = await Promise.all(
        tmdbPages.map((p) =>
          this.discoverMovies({
            ...baseParams,
            "primary_release_date.gte": today,
            page: String(p),
          }).catch(() => ({ results: [] as Movie[], total_pages: 1 })),
        ),
      );
      const allResults = responses.flatMap((r) => r.results || []);
      const valid = allResults
        .map((m) => ({ ...m, media_type: "movie" as const }))
        .filter((m) => Boolean(m.poster_path) && isItemUpcoming(m));
      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = valid.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = responses[0]?.total_pages || 1;
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));
      return {
        results: pageResults,
        totalPages,
      };
    } else if (category === "tv") {
      const responses = await Promise.all(
        tmdbPages.map((p) =>
          this.discoverTV({
            ...baseParams,
            "first_air_date.gte": today,
            page: String(p),
          }).catch(() => ({ results: [] as Movie[], total_pages: 1 })),
        ),
      );
      const allResults = responses.flatMap((r) => r.results || []);
      const valid = allResults
        .map((m) => ({ ...m, media_type: "tv" as const }))
        .filter((m) => Boolean(m.poster_path) && isItemUpcoming(m));
      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = valid.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = responses[0]?.total_pages || 1;
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));
      return {
        results: pageResults,
        totalPages,
      };
    } else {
      const [mResponses, tResponses] = await Promise.all([
        Promise.all(
          tmdbPages.map((p) =>
            this.discoverMovies({
              ...baseParams,
              "primary_release_date.gte": today,
              page: String(p),
            }).catch(() => ({ results: [] as Movie[], total_pages: 1 })),
          ),
        ),
        Promise.all(
          tmdbPages.map((p) =>
            this.discoverTV({
              ...baseParams,
              "first_air_date.gte": today,
              page: String(p),
            }).catch(() => ({ results: [] as Movie[], total_pages: 1 })),
          ),
        ),
      ]);
      const mList = mResponses
        .flatMap((r) => r.results || [])
        .map((m) => ({ ...m, media_type: "movie" as const }))
        .filter((m) => Boolean(m.poster_path) && isItemUpcoming(m));
      const tList = tResponses
        .flatMap((r) => r.results || [])
        .map((m) => ({ ...m, media_type: "tv" as const }))
        .filter((m) => Boolean(m.poster_path) && isItemUpcoming(m));
      const combined: Movie[] = [];
      const maxLen = Math.max(mList.length, tList.length);
      for (let i = 0; i < maxLen; i++) {
        if (mList[i]) combined.push(mList[i]);
        if (tList[i]) combined.push(tList[i]);
      }
      const offsetInBatch = Math.max(0, startIdx - (tmdbPageStart - 1) * 20);
      const pageResults = combined.slice(offsetInBatch, offsetInBatch + effPageSize);
      const rawTotalPages = Math.max(
        mResponses[0]?.total_pages || 1,
        tResponses[0]?.total_pages || 1,
      );
      const totalEstimated = rawTotalPages * 20;
      const totalPages = Math.min(500, Math.max(1, Math.ceil(totalEstimated / effPageSize)));
      return {
        results: pageResults,
        totalPages,
      };
    }
  },

  async getPersonExplorer(
    personId: number,
    category: "all" | "movie" | "tv" = "all",
    page: number = 1,
    pageSize: number = 20,
    sortBy: string = "primary_release_date.desc",
    year?: string,
  ): Promise<{ results: Movie[]; totalPages: number }> {
    try {
      const credits = await this.personCredits(personId);
      let isDirector = false;
      try {
        const details = await this.personDetails(personId);
        isDirector = details.known_for_department === "Directing";
      } catch {}

      const directed = (credits.crew || []).filter(
        (c) => c.job === "Director" || c.department === "Directing",
      );
      const keyCrew = (credits.crew || []).filter(
        (c) =>
          c.job === "Director" ||
          c.department === "Directing" ||
          c.department === "Writing" ||
          c.job === "Creator" ||
          c.job === "Producer",
      );

      const allItems: (Movie & { job?: string; department?: string; character?: string })[] =
        isDirector
          ? [...directed, ...(credits.cast || []), ...keyCrew]
          : [...(credits.cast || []), ...directed, ...keyCrew];

      // Deduplicate by item ID
      const seen = new Set<number>();
      const deduplicated: Movie[] = [];
      for (const item of allItems) {
        if (!item.id || !item.poster_path || seen.has(item.id)) continue;
        seen.add(item.id);
        const mType = item.media_type || (item.first_air_date ? "tv" : "movie");
        deduplicated.push({
          ...item,
          media_type: mType,
        });
      }

      // Filter by category ("all" | "movie" | "tv")
      let filtered = deduplicated;
      if (category !== "all") {
        filtered = filtered.filter((m) => (m.media_type || "movie") === category);
      }

      // Filter by year if specified
      if (year && year !== "all") {
        filtered = filtered.filter((m) => {
          const dateStr = m.release_date || m.first_air_date || "";
          return dateStr.startsWith(year);
        });
      }

      // Sort
      const isRatingSort = sortBy.includes("vote_average");
      if (isRatingSort) {
        filtered.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
      } else {
        // Date sort: new to old
        filtered.sort((a, b) => {
          const dateA = a.release_date || a.first_air_date || "";
          const dateB = b.release_date || b.first_air_date || "";
          return dateB.localeCompare(dateA);
        });
      }

      const totalItems = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
      const startIdx = (page - 1) * pageSize;
      const results = filtered.slice(startIdx, startIdx + pageSize);

      return {
        results,
        totalPages,
      };
    } catch (err) {
      console.error("Failed to fetch person explorer:", err);
      return { results: [], totalPages: 1 };
    }
  },

  async getFavoritePeopleTitles(
    personIds: number[],
    category: "all" | "movie" | "tv" = "all",
    limit: number = 24,
  ): Promise<Movie[]> {
    if (!personIds || personIds.length === 0) return [];
    try {
      const topIds = personIds.slice(0, 10);
      const creditResults = await Promise.allSettled(
        topIds.map((id) => this.personCredits(id)),
      );

      const allItems: (Movie & { job?: string; department?: string; character?: string })[] = [];
      for (const res of creditResults) {
        if (res.status === "fulfilled" && res.value) {
          const credits = res.value;
          if (credits.crew) {
            const keyCrew = credits.crew.filter(
              (c) =>
                c.job === "Director" ||
                c.department === "Directing" ||
                c.department === "Writing" ||
                c.job === "Creator" ||
                c.job === "Producer",
            );
            allItems.push(...keyCrew);
          }
          if (credits.cast) {
            allItems.push(...credits.cast);
          }
        }
      }

      const seen = new Set<number>();
      const deduplicated: Movie[] = [];
      for (const item of allItems) {
        if (!item.id || !item.poster_path || seen.has(item.id)) continue;
        seen.add(item.id);
        const mType = item.media_type || (item.first_air_date ? "tv" : "movie");
        if (category !== "all" && mType !== category) continue;
        deduplicated.push({
          ...item,
          media_type: mType,
        });
      }

      // Sort strictly new to old
      deduplicated.sort((a, b) => {
        const dateA = a.release_date || a.first_air_date || "";
        const dateB = b.release_date || b.first_air_date || "";
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.localeCompare(dateA);
      });

      return deduplicated.slice(0, limit);
    } catch (err) {
      console.error("Failed to get favorite people titles:", err);
      return [];
    }
  },

  async getFavoritePeopleExplorer(
    personIds: number[],
    category: "all" | "movie" | "tv" = "all",
    page: number = 1,
    pageSize: number = 20,
    sortBy: string = "primary_release_date.desc",
    year?: string,
  ): Promise<{ results: Movie[]; totalPages: number }> {
    if (!personIds || personIds.length === 0) {
      return { results: [], totalPages: 1 };
    }
    try {
      const topIds = personIds.slice(0, 15);
      const creditResults = await Promise.allSettled(
        topIds.map((id) => this.personCredits(id)),
      );

      const allItems: (Movie & { job?: string; department?: string; character?: string })[] = [];
      for (const res of creditResults) {
        if (res.status === "fulfilled" && res.value) {
          const credits = res.value;
          if (credits.crew) {
            const keyCrew = credits.crew.filter(
              (c) =>
                c.job === "Director" ||
                c.department === "Directing" ||
                c.department === "Writing" ||
                c.job === "Creator" ||
                c.job === "Producer",
            );
            allItems.push(...keyCrew);
          }
          if (credits.cast) {
            allItems.push(...credits.cast);
          }
        }
      }

      const seen = new Set<number>();
      const deduplicated: Movie[] = [];
      for (const item of allItems) {
        if (!item.id || !item.poster_path || seen.has(item.id)) continue;
        seen.add(item.id);
        const mType = item.media_type || (item.first_air_date ? "tv" : "movie");
        deduplicated.push({
          ...item,
          media_type: mType,
        });
      }

      // Filter by category ("all" | "movie" | "tv")
      let filtered = deduplicated;
      if (category !== "all") {
        filtered = filtered.filter((m) => (m.media_type || "movie") === category);
      }

      // Filter by year if specified
      if (year && year !== "all") {
        filtered = filtered.filter((m) => {
          const dateStr = m.release_date || m.first_air_date || "";
          return dateStr.startsWith(year);
        });
      }

      // Sort
      const isRatingSort = sortBy.includes("vote_average");
      if (isRatingSort) {
        filtered.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
      } else {
        filtered.sort((a, b) => {
          const dateA = a.release_date || a.first_air_date || "";
          const dateB = b.release_date || b.first_air_date || "";
          if (!dateA && !dateB) return 0;
          if (!dateA) return 1;
          if (!dateB) return -1;
          return dateB.localeCompare(dateA);
        });
      }

      const totalItems = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
      const startIdx = (page - 1) * pageSize;
      const results = filtered.slice(startIdx, startIdx + pageSize);

      return { results, totalPages };
    } catch (err) {
      console.error("Failed to fetch favorite people explorer:", err);
      return { results: [], totalPages: 1 };
    }
  },

  async getWatchlistExplorer(
    items: Movie[],
    category: "all" | "movie" | "tv" = "all",
    page: number = 1,
    pageSize: number = 20,
    sortBy: string = "primary_release_date.desc",
    year?: string,
  ): Promise<{ results: Movie[]; totalPages: number }> {
    if (!items || items.length === 0) {
      return { results: [], totalPages: 1 };
    }

    const seen = new Set<number>();
    const deduplicated: Movie[] = [];
    for (const item of items) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      const mType = item.media_type || (item.first_air_date ? "tv" : "movie");
      deduplicated.push({
        ...item,
        media_type: mType,
      });
    }

    // Filter by category ("all" | "movie" | "tv")
    let filtered = deduplicated;
    if (category !== "all") {
      filtered = filtered.filter((m) => (m.media_type || "movie") === category);
    }

    // Filter by year if specified
    if (year && year !== "all") {
      filtered = filtered.filter((m) => {
        const dateStr = m.release_date || m.first_air_date || "";
        return dateStr.startsWith(year);
      });
    }

    // Sort
    const isRatingSort = sortBy.includes("vote_average");
    if (isRatingSort) {
      filtered.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
    } else {
      filtered.sort((a, b) => {
        const dateA = a.release_date || a.first_air_date || "";
        const dateB = b.release_date || b.first_air_date || "";
        if (!dateA && !dateB) return 0;
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateB.localeCompare(dateA);
      });
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const startIdx = (page - 1) * pageSize;
    const paged = filtered.slice(startIdx, startIdx + pageSize);

    return { results: paged, totalPages };
  },

  async getExternalIds(
    type: "movie" | "tv",
    id: number,
  ): Promise<{ imdb_id?: string | null }> {
    return this.fetchJson<{ imdb_id?: string | null }>(`/${type}/${id}/external_ids`);
  },
};

export interface GenreSectionData {
  id: string;
  title: string;
  items: Movie[];
}

export interface CatalogData {
  heroMovie: Movie | null;
  trending: Movie[];
  newReleases?: Movie[];
  upcoming: Movie[];
  trendingTitle: string;
  newReleasesTitle?: string;
  upcomingTitle: string;
  genreSections?: GenreSectionData[];
}
