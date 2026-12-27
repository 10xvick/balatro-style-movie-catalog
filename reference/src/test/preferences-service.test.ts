import { describe, it, expect, beforeEach } from "vitest";
import { preferencesService } from "../services/preferencesService";

describe("preferencesService", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns default preferences initially", () => {
    const prefs = preferencesService.getPreferences();
    expect(prefs.autoPlayNext).toBe(true);
    expect(prefs.maxConcurrentIframes).toBe(2);
    expect(prefs.extractionTimeoutSeconds).toBe(60);
    expect(prefs.subtitleLanguages).toEqual(["en", "hi"]);
    expect(prefs.selectedCountry).toBe("ALL");
  });

  it("updates and persists preferences", () => {
    preferencesService.updatePreferences({
      autoPlayNext: false,
      maxConcurrentIframes: 4,
      subtitleLanguages: ["en", "hi", "es"],
      selectedCountry: "KR",
    });
    const updated = preferencesService.getPreferences();
    expect(updated.autoPlayNext).toBe(false);
    expect(updated.maxConcurrentIframes).toBe(4);
    expect(updated.subtitleLanguages).toEqual(["en", "hi", "es"]);
    expect(updated.selectedCountry).toBe("KR");
  });

  it("supports getSelectedCountry and setSelectedCountry with validation", () => {
    expect(preferencesService.getSelectedCountry()).toBe("ALL");
    preferencesService.setSelectedCountry("IN");
    expect(preferencesService.getSelectedCountry()).toBe("IN");

    // Invalid country code falls back to ALL
    preferencesService.setSelectedCountry("INVALID_XYZ");
    expect(preferencesService.getSelectedCountry()).toBe("ALL");
  });

  it("clamps extractionTimeoutSeconds between 6 and 300", () => {
    preferencesService.updatePreferences({ extractionTimeoutSeconds: 500 });
    expect(preferencesService.getPreferences().extractionTimeoutSeconds).toBe(300);

    preferencesService.updatePreferences({ extractionTimeoutSeconds: 1 });
    expect(preferencesService.getPreferences().extractionTimeoutSeconds).toBe(6);

    preferencesService.updatePreferences({ extractionTimeoutSeconds: 45 });
    expect(preferencesService.getPreferences().extractionTimeoutSeconds).toBe(45);
  });

  it("supports getSelectedGenres, toggleGenre, and setSelectedGenres", () => {
    const defaultGenres = preferencesService.getSelectedGenres();
    expect(defaultGenres).toContain("action");
    expect(defaultGenres).toContain("comedy");

    // Toggle off action
    preferencesService.toggleGenre("action");
    expect(preferencesService.getSelectedGenres()).not.toContain("action");
    expect(preferencesService.isGenreEnabled("action")).toBe(false);

    // Toggle on drama
    preferencesService.toggleGenre("drama");
    expect(preferencesService.getSelectedGenres()).toContain("drama");
    expect(preferencesService.isGenreEnabled("drama")).toBe(true);

    // Set custom list with validation filtering out invalid ids
    preferencesService.setSelectedGenres(["horror", "mystery", "invalid_genre_123"]);
    expect(preferencesService.getSelectedGenres()).toEqual(["horror", "mystery"]);
  });

  it("persists and retrieves last selected genre globally and per category", () => {
    expect(preferencesService.getLastSelectedGenre()).toBeNull();
    expect(preferencesService.getLastSelectedGenre("movie")).toBeNull();

    // Set globally
    preferencesService.setLastSelectedGenre("animation");
    expect(preferencesService.getLastSelectedGenre()).toBe("animation");
    expect(preferencesService.getLastSelectedGenre("all")).toBe("animation");

    // Set category specific
    preferencesService.setLastSelectedGenre("horror", "movie");
    preferencesService.setLastSelectedGenre("comedy", "tv");

    expect(preferencesService.getLastSelectedGenre("movie")).toBe("horror");
    expect(preferencesService.getLastSelectedGenre("tv")).toBe("comedy");
    // Fallback to global for unmatched category
    expect(preferencesService.getLastSelectedGenre("other")).toBe("comedy");
  });

  it("resets preferences to default", () => {
    preferencesService.updatePreferences({
      autoPlayNext: false,
      subtitleLanguages: ["fr"],
    });
    preferencesService.resetPreferences();
    const prefs = preferencesService.getPreferences();
    expect(prefs.autoPlayNext).toBe(true);
    expect(prefs.subtitleLanguages).toEqual(["en", "hi"]);
    expect(prefs.deadServerFailureThreshold).toBe(5);
    expect(prefs.deadServerMinTimeoutSeconds).toBe(30);
  });

  it("clamps deadServerFailureThreshold and deadServerMinTimeoutSeconds", () => {
    preferencesService.updatePreferences({
      deadServerFailureThreshold: 100,
      deadServerMinTimeoutSeconds: 500,
    });
    expect(preferencesService.getPreferences().deadServerFailureThreshold).toBe(50);
    expect(preferencesService.getPreferences().deadServerMinTimeoutSeconds).toBe(120);

    preferencesService.updatePreferences({
      deadServerFailureThreshold: 0,
      deadServerMinTimeoutSeconds: 1,
    });
    expect(preferencesService.getPreferences().deadServerFailureThreshold).toBe(1);
    expect(preferencesService.getPreferences().deadServerMinTimeoutSeconds).toBe(5);
  });
});
