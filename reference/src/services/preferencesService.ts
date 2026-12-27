import { storageService } from "./storage";
import { allServerConfigs } from "../api/servers";
import { profileService } from "./profileService";

export interface SubtitleLanguageOption {
  code: string;
  label: string;
}

export interface CountryOption {
  code: string;
  label: string;
}

export const AVAILABLE_COUNTRIES: CountryOption[] = [
  { code: "ALL", label: "International" },
  { code: "KR", label: "South Korea" },
  { code: "IN", label: "India" },
  { code: "US", label: "United States" },
  { code: "JP", label: "Japan" },
  { code: "GB", label: "United Kingdom" },
  { code: "FR", label: "France" },
  { code: "ES", label: "Spain" },
  { code: "DE", label: "Germany" },
  { code: "CN", label: "China" },
];

export const AVAILABLE_SUBTITLE_LANGUAGES: SubtitleLanguageOption[] = [
  { code: "en", label: "English" },
  { code: "hi", label: "Hindi" },
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "ar", label: "Arabic" },
  { code: "pt", label: "Portuguese" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese" },
  { code: "it", label: "Italian" },
  { code: "ru", label: "Russian" },
];

export interface GenreSectionOption {
  id: string;
  label: string;
  movieGenreIds: number[];
  tvGenreIds: number[];
}

export const AVAILABLE_GENRE_SECTIONS: GenreSectionOption[] = [
  { id: "action", label: "Action & Adventure", movieGenreIds: [28, 12], tvGenreIds: [10759] },
  { id: "comedy", label: "Comedy", movieGenreIds: [35], tvGenreIds: [35] },
  { id: "animation", label: "Animation", movieGenreIds: [16], tvGenreIds: [16] },
  { id: "scifi", label: "Sci-Fi & Fantasy", movieGenreIds: [878, 14], tvGenreIds: [10765] },
  { id: "drama", label: "Drama", movieGenreIds: [18], tvGenreIds: [18] },
  { id: "horror", label: "Horror & Thriller", movieGenreIds: [27, 53], tvGenreIds: [9648] },
  { id: "family", label: "Family & Kids", movieGenreIds: [10751], tvGenreIds: [10751, 10762] },
  { id: "mystery", label: "Mystery & Crime", movieGenreIds: [9648, 80], tvGenreIds: [9648, 80] },
  { id: "romance", label: "Romance", movieGenreIds: [10749], tvGenreIds: [10766] },
  { id: "documentary", label: "Documentary", movieGenreIds: [99], tvGenreIds: [99] },
];

export const DEFAULT_SELECTED_GENRES: string[] = [
  "action",
  "comedy",
  "scifi",
  "animation",
];

export const TOTAL_AVAILABLE_SERVERS = Math.max(
  1,
  allServerConfigs?.length || 58,
);

export interface SitePreferences {
  autoPlayNext: boolean;
  maxConcurrentIframes: number;
  extractionTimeoutSeconds: number;
  subtitleLanguages: string[];
  selectedCountry: string;
  selectedGenres: string[];
  genreSortOrder: "new_to_old" | "top_to_low";
  deadServerFailureThreshold: number;
  deadServerMinTimeoutSeconds: number;
  enableManualServerSelection: boolean;
  maxHistoryItems: number;
  includeAdultSearch: boolean;
  enableAdultFilter?: boolean;
}

const STORAGE_KEY = "civettv_preferences";
const SELECTED_GENRE_STORAGE_KEY = "civettv_selected_genre";
const SELECTED_GENRE_BY_CAT_KEY = "civettv_selected_genre_by_cat";

function getScopedKey(baseKey: string): string {
  const profileId = profileService.getActiveProfileId();
  return profileId === "default" ? baseKey : `${baseKey}_${profileId}`;
}

const DEFAULT_PREFERENCES: SitePreferences = {
  autoPlayNext: true,
  maxConcurrentIframes: 2,
  extractionTimeoutSeconds: 60,
  subtitleLanguages: ["en", "hi"],
  selectedCountry: "ALL",
  selectedGenres: DEFAULT_SELECTED_GENRES,
  genreSortOrder: "new_to_old",
  deadServerFailureThreshold: 5,
  deadServerMinTimeoutSeconds: 30,
  enableManualServerSelection: false,
  maxHistoryItems: 50,
  includeAdultSearch: false,
};

function clamp(
  value: number,
  min: number,
  max: number,
  defaultVal: number,
): number {
  if (typeof value !== "number" || isNaN(value)) return defaultVal;
  return Math.max(min, Math.min(max, value));
}

let cachedPreferences: SitePreferences | null = null;

const pendingDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();
const pendingDebounceCallbacks = new Map<string, () => void>();

export function debounceSettingCommit(
  key: string,
  commitFn: () => void,
  delayMs = 2000,
): void {
  const existingTimer = pendingDebounceTimers.get(key);
  if (existingTimer !== undefined) {
    clearTimeout(existingTimer);
  }
  pendingDebounceCallbacks.set(key, commitFn);
  const timer = setTimeout(() => {
    pendingDebounceTimers.delete(key);
    pendingDebounceCallbacks.delete(key);
    commitFn();
  }, delayMs);
  pendingDebounceTimers.set(key, timer);
}

export function flushPendingDebounces(): void {
  for (const [key, timer] of pendingDebounceTimers.entries()) {
    clearTimeout(timer);
    const cb = pendingDebounceCallbacks.get(key);
    if (cb) cb();
  }
  pendingDebounceTimers.clear();
  pendingDebounceCallbacks.clear();
}

export function cancelPendingDebounces(): void {
  for (const timer of pendingDebounceTimers.values()) {
    clearTimeout(timer);
  }
  pendingDebounceTimers.clear();
  pendingDebounceCallbacks.clear();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => {
    flushPendingDebounces();
  });
  window.addEventListener("civettv:beforeProfileChanged", () => {
    flushPendingDebounces();
  });
  window.addEventListener("civettv:profileChanged", () => {
    cancelPendingDebounces();
    cachedPreferences = null;
    if (typeof window.dispatchEvent === "function") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", {
          detail: preferencesService.getPreferences(),
        }),
      );
    }
  });
}

export const preferencesService = {
  debounceSettingCommit,
  flushPendingDebounces,
  cancelPendingDebounces,

  getPreferences(): SitePreferences {
    const key = getScopedKey(STORAGE_KEY);
    let stored = storageService.get<Partial<SitePreferences> | null>(
      key,
      null,
    );
    // Legacy migration check for default profile
    if (!stored && key === STORAGE_KEY) {
      stored = storageService.get<Partial<SitePreferences> | null>(
        "civettv_site_preferences",
        null,
      );
    }

    if (!stored && pendingDebounceTimers.size === 0) {
      cachedPreferences = { ...DEFAULT_PREFERENCES };
      return { ...DEFAULT_PREFERENCES };
    }

    if (cachedPreferences && pendingDebounceTimers.size > 0) {
      return { ...cachedPreferences };
    }

    if (!stored) {
      cachedPreferences = { ...DEFAULT_PREFERENCES };
      return { ...DEFAULT_PREFERENCES };
    }

    const rawLangs = Array.isArray(stored.subtitleLanguages)
      ? stored.subtitleLanguages
          .filter((code) => typeof code === "string" && code.trim().length > 0)
          .map((code) => code.trim().toLowerCase())
      : DEFAULT_PREFERENCES.subtitleLanguages;

    const subtitleLanguages =
      rawLangs.length > 0
        ? Array.from(new Set(rawLangs))
        : [...DEFAULT_PREFERENCES.subtitleLanguages];

    const rawGenres = Array.isArray(stored.selectedGenres)
      ? stored.selectedGenres.filter((id) =>
          AVAILABLE_GENRE_SECTIONS.some((s) => s.id === id),
        )
      : DEFAULT_PREFERENCES.selectedGenres;

    const parsed: SitePreferences = {
      autoPlayNext:
        typeof stored.autoPlayNext === "boolean"
          ? stored.autoPlayNext
          : DEFAULT_PREFERENCES.autoPlayNext,
      maxConcurrentIframes: clamp(
        stored.maxConcurrentIframes ?? DEFAULT_PREFERENCES.maxConcurrentIframes,
        1,
        TOTAL_AVAILABLE_SERVERS,
        2,
      ),
      extractionTimeoutSeconds: clamp(
        stored.extractionTimeoutSeconds ??
          DEFAULT_PREFERENCES.extractionTimeoutSeconds,
        6,
        300,
        DEFAULT_PREFERENCES.extractionTimeoutSeconds,
      ),
      subtitleLanguages,
      selectedCountry:
        typeof stored.selectedCountry === "string" &&
        AVAILABLE_COUNTRIES.some((c) => c.code === stored.selectedCountry)
          ? stored.selectedCountry
          : DEFAULT_PREFERENCES.selectedCountry,
      selectedGenres: rawGenres,
      genreSortOrder:
        stored.genreSortOrder === "top_to_low"
          ? "top_to_low"
          : DEFAULT_PREFERENCES.genreSortOrder,
      deadServerFailureThreshold: clamp(
        stored.deadServerFailureThreshold ??
          DEFAULT_PREFERENCES.deadServerFailureThreshold,
        1,
        50,
        5,
      ),
      deadServerMinTimeoutSeconds: clamp(
        stored.deadServerMinTimeoutSeconds ??
          DEFAULT_PREFERENCES.deadServerMinTimeoutSeconds,
        5,
        120,
        30,
      ),
      enableManualServerSelection:
        stored.enableManualServerSelection ??
        DEFAULT_PREFERENCES.enableManualServerSelection,
      maxHistoryItems: clamp(
        stored.maxHistoryItems ?? DEFAULT_PREFERENCES.maxHistoryItems,
        10,
        200,
        50,
      ),
      includeAdultSearch:
        typeof stored.includeAdultSearch === "boolean"
          ? stored.includeAdultSearch
          : (typeof stored.enableAdultFilter === "boolean"
              ? !stored.enableAdultFilter
              : DEFAULT_PREFERENCES.includeAdultSearch),
      enableAdultFilter:
        typeof stored.enableAdultFilter === "boolean"
          ? stored.enableAdultFilter
          : (typeof stored.includeAdultSearch === "boolean"
              ? !stored.includeAdultSearch
              : true),
    };

    cachedPreferences = parsed;
    return { ...parsed };
  },

  getSelectedGenres(): string[] {
    return this.getPreferences().selectedGenres;
  },

  getLastSelectedGenre(category?: string): string | null {
    if (category) {
      const byCatKey = getScopedKey(SELECTED_GENRE_BY_CAT_KEY);
      let byCat = storageService.get<Record<string, string> | null>(
        byCatKey,
        null,
      );
      if (!byCat && byCatKey === SELECTED_GENRE_BY_CAT_KEY) {
        byCat = storageService.get<Record<string, string> | null>(
          "civettv_selected_genre_by_category",
          null,
        );
      }
      if (
        byCat &&
        typeof byCat[category] === "string" &&
        byCat[category].length > 0
      ) {
        return byCat[category];
      }
    }

    const globalKey = getScopedKey(SELECTED_GENRE_STORAGE_KEY);
    let globalLast = storageService.get<string | null>(
      globalKey,
      null,
    );
    if (!globalLast && globalKey === SELECTED_GENRE_STORAGE_KEY) {
      globalLast = storageService.get<string | null>(
        "civettv_last_selected_genre",
        null,
      );
    }

    return typeof globalLast === "string" && globalLast.length > 0
      ? globalLast
      : null;
  },

  setLastSelectedGenre(genreId: string, category?: string): void {
    if (!genreId || typeof genreId !== "string") return;
    storageService.set(getScopedKey(SELECTED_GENRE_STORAGE_KEY), genreId);
    if (category) {
      const byCatKey = getScopedKey(SELECTED_GENRE_BY_CAT_KEY);
      const byCat =
        storageService.get<Record<string, string>>(
          byCatKey,
          {},
        ) || {};
      byCat[category] = genreId;
      storageService.set(byCatKey, byCat);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:selectedGenreChanged", {
          detail: { genreId, category },
        }),
      );
    }
  },

  setSelectedGenres(genres: string[]): SitePreferences {
    const valid = genres.filter((g) =>
      AVAILABLE_GENRE_SECTIONS.some((s) => s.id === g),
    );
    return this.updatePreferences({ selectedGenres: valid });
  },

  toggleGenre(genreId: string): SitePreferences {
    const current = this.getSelectedGenres();
    const next = current.includes(genreId)
      ? current.filter((id) => id !== genreId)
      : [...current, genreId];
    return this.setSelectedGenres(next);
  },

  isGenreEnabled(genreId: string): boolean {
    return this.getSelectedGenres().includes(genreId);
  },

  getSelectedCountry(): string {
    return this.getPreferences().selectedCountry;
  },

  setSelectedCountry(country: string): SitePreferences {
    const valid = AVAILABLE_COUNTRIES.some((c) => c.code === country)
      ? country
      : "ALL";
    return this.updatePreferences({ selectedCountry: valid });
  },

  updatePreferences(patch: Partial<SitePreferences>): SitePreferences {
    const current = this.getPreferences();
    const updated: SitePreferences = {
      ...current,
      ...patch,
    };
    if (patch.maxConcurrentIframes !== undefined) {
      updated.maxConcurrentIframes = clamp(
        patch.maxConcurrentIframes,
        1,
        TOTAL_AVAILABLE_SERVERS,
        2,
      );
    }
    if (patch.extractionTimeoutSeconds !== undefined) {
      updated.extractionTimeoutSeconds = clamp(
        patch.extractionTimeoutSeconds,
        6,
        300,
        DEFAULT_PREFERENCES.extractionTimeoutSeconds,
      );
    }
    if (patch.subtitleLanguages !== undefined) {
      const sanitized = Array.isArray(patch.subtitleLanguages)
        ? Array.from(
            new Set(
              patch.subtitleLanguages
                .filter(
                  (code) => typeof code === "string" && code.trim().length > 0,
                )
                .map((code) => code.trim().toLowerCase()),
            ),
          )
        : [...DEFAULT_PREFERENCES.subtitleLanguages];
      updated.subtitleLanguages =
        sanitized.length > 0
          ? sanitized
          : [...DEFAULT_PREFERENCES.subtitleLanguages];
    }
    if (patch.genreSortOrder !== undefined) {
      updated.genreSortOrder =
        patch.genreSortOrder === "top_to_low" ? "top_to_low" : "new_to_old";
    }
    if (patch.deadServerFailureThreshold !== undefined) {
      updated.deadServerFailureThreshold = clamp(
        patch.deadServerFailureThreshold,
        1,
        50,
        5,
      );
    }
    if (patch.deadServerMinTimeoutSeconds !== undefined) {
      updated.deadServerMinTimeoutSeconds = clamp(
        patch.deadServerMinTimeoutSeconds,
        5,
        120,
        30,
      );
    }
    if (patch.enableManualServerSelection !== undefined) {
      updated.enableManualServerSelection = Boolean(
        patch.enableManualServerSelection,
      );
    }
    if (patch.includeAdultSearch !== undefined) {
      updated.includeAdultSearch = Boolean(patch.includeAdultSearch);
      updated.enableAdultFilter = !updated.includeAdultSearch;
    }
    if (patch.enableAdultFilter !== undefined) {
      updated.enableAdultFilter = Boolean(patch.enableAdultFilter);
      updated.includeAdultSearch = !updated.enableAdultFilter;
    }

    cachedPreferences = updated;
    storageService.set(getScopedKey(STORAGE_KEY), updated);

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
      if (patch.selectedCountry !== undefined && patch.selectedCountry !== current.selectedCountry) {
        window.dispatchEvent(
          new CustomEvent("civettv:countryChanged", { detail: { country: updated.selectedCountry } }),
        );
      }
      if (patch.selectedGenres !== undefined) {
        window.dispatchEvent(
          new CustomEvent("civettv:genresChanged", { detail: { genres: updated.selectedGenres } }),
        );
      }
      if (patch.genreSortOrder !== undefined && patch.genreSortOrder !== current.genreSortOrder) {
        window.dispatchEvent(
          new CustomEvent("civettv:genreSortOrderChanged", { detail: { genreSortOrder: updated.genreSortOrder } }),
        );
      }
      if (patch.enableAdultFilter !== undefined && patch.enableAdultFilter !== current.enableAdultFilter) {
        window.dispatchEvent(
          new CustomEvent("civettv:adultFilterChanged", { detail: { enableAdultFilter: updated.enableAdultFilter } }),
        );
      }
    }
    return { ...updated };
  },

  setParallelExtractors(count: number): SitePreferences {
    const current = this.getPreferences();
    const clamped = clamp(count, 1, TOTAL_AVAILABLE_SERVERS, 2);
    const updated: SitePreferences = { ...current, maxConcurrentIframes: clamped };
    cachedPreferences = updated;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
    }

    const targetKey = getScopedKey(STORAGE_KEY);
    debounceSettingCommit("maxConcurrentIframes", () => {
      storageService.set(targetKey, updated);
    }, 2000);

    return { ...updated };
  },

  setExtractionTimeoutSeconds(seconds: number): SitePreferences {
    const current = this.getPreferences();
    const clamped = clamp(
      seconds,
      6,
      300,
      DEFAULT_PREFERENCES.extractionTimeoutSeconds,
    );
    const updated: SitePreferences = { ...current, extractionTimeoutSeconds: clamped };
    cachedPreferences = updated;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
    }

    const targetKey = getScopedKey(STORAGE_KEY);
    debounceSettingCommit("extractionTimeoutSeconds", () => {
      storageService.set(targetKey, updated);
    }, 2000);

    return { ...updated };
  },

  setExtractionTimeout(seconds: number): SitePreferences {
    return this.setExtractionTimeoutSeconds(seconds);
  },

  setDeadServerFailureThreshold(threshold: number): SitePreferences {
    const current = this.getPreferences();
    const clamped = clamp(threshold, 1, 50, 5);
    const updated: SitePreferences = { ...current, deadServerFailureThreshold: clamped };
    cachedPreferences = updated;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
    }

    const targetKey = getScopedKey(STORAGE_KEY);
    debounceSettingCommit("deadServerFailureThreshold", () => {
      storageService.set(targetKey, updated);
    }, 2000);

    return { ...updated };
  },

  setDeadServerMinTimeoutSeconds(seconds: number): SitePreferences {
    const current = this.getPreferences();
    const clamped = clamp(seconds, 5, 120, 30);
    const updated: SitePreferences = { ...current, deadServerMinTimeoutSeconds: clamped };
    cachedPreferences = updated;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
    }

    const targetKey = getScopedKey(STORAGE_KEY);
    debounceSettingCommit("deadServerMinTimeoutSeconds", () => {
      storageService.set(targetKey, updated);
    }, 2000);

    return { ...updated };
  },

  getGenreSortOrder(): "new_to_old" | "top_to_low" {
    return this.getPreferences().genreSortOrder;
  },

  setGenreSortOrder(order: "new_to_old" | "top_to_low"): SitePreferences {
    return this.updatePreferences({ genreSortOrder: order });
  },

  getEnableManualServerSelection(): boolean {
    return this.getPreferences().enableManualServerSelection ?? false;
  },

  setEnableManualServerSelection(enabled: boolean): SitePreferences {
    return this.updatePreferences({
      enableManualServerSelection: Boolean(enabled),
    });
  },

  getMaxHistoryItems(): number {
    return this.getPreferences().maxHistoryItems ?? 50;
  },

  setMaxHistoryItems(limit: number): SitePreferences {
    const current = this.getPreferences();
    const clamped = clamp(limit, 10, 200, 50);
    const updated: SitePreferences = { ...current, maxHistoryItems: clamped };
    cachedPreferences = updated;

    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", { detail: updated }),
      );
    }

    const targetKey = getScopedKey(STORAGE_KEY);
    debounceSettingCommit("maxHistoryItems", () => {
      storageService.set(targetKey, updated);
    }, 2000);

    return { ...updated };
  },

  getIncludeAdultSearch(): boolean {
    return this.getPreferences().includeAdultSearch ?? false;
  },

  setIncludeAdultSearch(enabled: boolean): SitePreferences {
    return this.updatePreferences({
      includeAdultSearch: Boolean(enabled),
      enableAdultFilter: !enabled,
    });
  },

  getAdultFilterEnabled(): boolean {
    return !this.getIncludeAdultSearch();
  },

  setAdultFilterEnabled(enabled: boolean): SitePreferences {
    return this.setIncludeAdultSearch(!enabled);
  },

  getEnableAdultFilter(): boolean {
    return this.getAdultFilterEnabled();
  },

  setEnableAdultFilter(enabled: boolean): SitePreferences {
    return this.setAdultFilterEnabled(enabled);
  },

  resetPreferences(): SitePreferences {
    cancelPendingDebounces();
    cachedPreferences = null;
    const scopedKey = getScopedKey(STORAGE_KEY);
    storageService.remove(scopedKey);
    storageService.remove(getScopedKey(SELECTED_GENRE_STORAGE_KEY));
    storageService.remove(getScopedKey(SELECTED_GENRE_BY_CAT_KEY));
    if (scopedKey === STORAGE_KEY) {
      storageService.remove("civettv_site_preferences");
      storageService.remove("civettv_last_selected_genre");
      storageService.remove("civettv_selected_genre_by_category");
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("civettv:preferencesUpdated", {
          detail: DEFAULT_PREFERENCES,
        }),
      );
      window.dispatchEvent(
        new CustomEvent("civettv:countryChanged", {
          detail: { country: DEFAULT_PREFERENCES.selectedCountry },
        }),
      );
      window.dispatchEvent(
        new CustomEvent("civettv:genresChanged", {
          detail: { genres: DEFAULT_PREFERENCES.selectedGenres },
        }),
      );
    }
    return { ...DEFAULT_PREFERENCES };
  },
};
