import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { preferencesService } from "../services/preferencesService";
import { tmdb } from "../api/tmdb";
import { SettingsView } from "../views/SettingsView";

describe("Adult Content in Search - Settings & TMDB API", () => {
  beforeEach(() => {
    localStorage.clear();
    preferencesService.resetPreferences();
    vi.restoreAllMocks();
  });

  it("defaults includeAdultSearch to false (safe search enabled by default)", () => {
    expect(preferencesService.getIncludeAdultSearch()).toBe(false);
    expect(preferencesService.getPreferences().includeAdultSearch).toBe(false);
    expect(preferencesService.getAdultFilterEnabled()).toBe(true);
  });

  it("updates and persists includeAdultSearch setting", () => {
    const updated = preferencesService.setIncludeAdultSearch(true);
    expect(updated.includeAdultSearch).toBe(true);
    expect(preferencesService.getIncludeAdultSearch()).toBe(true);
    expect(preferencesService.getAdultFilterEnabled()).toBe(false);

    // Toggling back to false
    preferencesService.setIncludeAdultSearch(false);
    expect(preferencesService.getIncludeAdultSearch()).toBe(false);
    expect(preferencesService.getAdultFilterEnabled()).toBe(true);
  });

  it("resetPreferences restores includeAdultSearch to false", () => {
    preferencesService.setIncludeAdultSearch(true);
    expect(preferencesService.getIncludeAdultSearch()).toBe(true);

    const reset = preferencesService.resetPreferences();
    expect(reset.includeAdultSearch).toBe(false);
    expect(preferencesService.getIncludeAdultSearch()).toBe(false);
    expect(preferencesService.getAdultFilterEnabled()).toBe(true);
  });

  it("tmdb.searchMulti passes include_adult='true' when enabled, and 'false' when disabled", async () => {
    const fetchJsonSpy = vi.spyOn(tmdb, "fetchJson").mockResolvedValue({ results: [] });

    // Case 1: Disabled by default -> include_adult="false"
    preferencesService.setIncludeAdultSearch(false);
    await tmdb.searchMulti("matrix");
    expect(fetchJsonSpy).toHaveBeenCalledWith("/search/multi", {
      query: "matrix",
      page: "1",
      include_adult: "false",
    });

    fetchJsonSpy.mockClear();

    // Case 2: Enabled -> include_adult="true"
    preferencesService.setIncludeAdultSearch(true);
    await tmdb.searchMulti("matrix");
    expect(fetchJsonSpy).toHaveBeenCalledWith("/search/multi", {
      query: "matrix",
      page: "1",
      include_adult: "true",
    });
  });

  it("tmdb.searchPerson passes include_adult='true' when enabled, and 'false' when disabled", async () => {
    const fetchJsonSpy = vi.spyOn(tmdb, "fetchJson").mockResolvedValue({ results: [] });

    // Disabled -> include_adult="false"
    preferencesService.setIncludeAdultSearch(false);
    await tmdb.searchPerson("keanu");
    expect(fetchJsonSpy).toHaveBeenCalledWith("/search/person", {
      query: "keanu",
      include_adult: "false",
    });

    fetchJsonSpy.mockClear();

    // Enabled -> include_adult="true"
    preferencesService.setIncludeAdultSearch(true);
    await tmdb.searchPerson("keanu");
    expect(fetchJsonSpy).toHaveBeenCalledWith("/search/person", {
      query: "keanu",
      include_adult: "true",
    });
  });

  it("tmdb.searchUnified excludes adult=true items when disabled and includes them when enabled", async () => {
    const mixedResults = {
      results: [
        {
          id: 1,
          title: "Safe Movie",
          media_type: "movie",
          poster_path: "/safe.jpg",
          adult: false,
          vote_count: 500,
        },
        {
          id: 2,
          title: "Adult Movie",
          media_type: "movie",
          poster_path: "/adult.jpg",
          adult: true,
          vote_count: 300,
        },
      ],
    };

    vi.spyOn(tmdb, "fetchJson").mockResolvedValue(mixedResults);

    // Case 1: Disabled -> exclude adult
    preferencesService.setIncludeAdultSearch(false);
    const safeList = await tmdb.searchUnified("test");
    expect(safeList.some((m) => m.id === 2)).toBe(false);
    expect(safeList.some((m) => m.id === 1)).toBe(true);

    // Case 2: Enabled -> allow adult
    preferencesService.setIncludeAdultSearch(true);
    const fullList = await tmdb.searchUnified("test");
    expect(fullList.some((m) => m.id === 2)).toBe(true);
    expect(fullList.some((m) => m.id === 1)).toBe(true);
  });

  it("SettingsView renders Adult Content in Search toggle under Content settings with OFF badge by default and toggles ON/OFF", async () => {
    render(
      <MemoryRouter initialEntries={["/settings/content"]}>
        <SettingsView category="content" />
      </MemoryRouter>,
    );

    // Label and description exist
    expect(screen.getByText("Adult Content in Search")).toBeInTheDocument();
    expect(
      screen.getByText("Include 18+ adult titles in search results."),
    ).toBeInTheDocument();

    const toggleBtn = document.querySelector(
      '[data-focus-key="SETTING_ADULT_FILTER_TOGGLE"]',
    );
    expect(toggleBtn).not.toBeNull();

    // Starts OFF (safe search by default)
    const badge = toggleBtn?.querySelector(".settings-toggle-badge");
    expect(badge).toHaveTextContent("OFF");
    expect(badge?.classList.contains("active")).toBe(false);

    // Click to toggle ON
    fireEvent.click(toggleBtn!);

    await waitFor(() => {
      expect(preferencesService.getIncludeAdultSearch()).toBe(true);
      expect(toggleBtn?.querySelector(".settings-toggle-badge")).toHaveTextContent("ON");
      expect(
        toggleBtn?.querySelector(".settings-toggle-badge")?.classList.contains("active"),
      ).toBe(true);
    });

    // Click again to toggle OFF
    fireEvent.click(toggleBtn!);

    await waitFor(() => {
      expect(preferencesService.getIncludeAdultSearch()).toBe(false);
      expect(toggleBtn?.querySelector(".settings-toggle-badge")).toHaveTextContent("OFF");
      expect(
        toggleBtn?.querySelector(".settings-toggle-badge")?.classList.contains("active"),
      ).toBe(false);
    });
  });
});
