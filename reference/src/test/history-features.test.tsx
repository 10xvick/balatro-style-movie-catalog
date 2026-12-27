import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { preferencesService } from "../services/preferencesService";
import { historyService } from "../services/historyService";
import { DetailsView } from "../views/DetailsView";
import { HomeView } from "../views/HomeView";
import { ExploreView } from "../views/ExploreView";
import { SettingsView } from "../views/SettingsView";
import { tmdb, type CatalogData } from "../api/tmdb";
import { doesFocusableExist } from "@noriginmedia/norigin-spatial-navigation";

const mockCatalog: CatalogData = {
  heroMovie: {
    id: 999,
    title: "Hero Movie",
    overview: "Hero Overview",
    vote_average: 8.5,
    backdrop_path: "/hero.jpg",
    poster_path: "/hero-p.jpg",
    media_type: "movie",
    release_date: "2024-01-01",
  },
  trending: [
    {
      id: 101,
      title: "Trending Title 1",
      overview: "Overview 1",
      vote_average: 7.8,
      poster_path: "/t1.jpg",
      backdrop_path: "/t1-bg.jpg",
      media_type: "movie",
      release_date: "2023-01-01",
    },
  ],
  trendingTitle: "Trending",
  upcoming: [],
  upcomingTitle: "Upcoming",
};

describe("Watch History Limit & Preferences", () => {
  beforeEach(() => {
    localStorage.clear();
    historyService.clearHistory();
    preferencesService.resetPreferences();
    vi.restoreAllMocks();
  });

  it("returns default max history limit of 50 and clamps custom values between 10 and 200", () => {
    expect(preferencesService.getMaxHistoryItems()).toBe(50);

    preferencesService.setMaxHistoryItems(20);
    expect(preferencesService.getMaxHistoryItems()).toBe(20);

    // Below min (10)
    preferencesService.setMaxHistoryItems(5);
    expect(preferencesService.getMaxHistoryItems()).toBe(10);

    // Above max (200)
    preferencesService.setMaxHistoryItems(350);
    expect(preferencesService.getMaxHistoryItems()).toBe(200);
  });

  it("trims existing history when limit is lowered", () => {
    // Populate 15 items
    for (let i = 1; i <= 15; i++) {
      historyService.addHistory({
        id: i,
        title: `Movie ${i}`,
        media_type: "movie",
      });
    }
    expect(historyService.getHistory().length).toBe(15);

    // Lower limit to 10
    preferencesService.setMaxHistoryItems(10);
    // historyService listens to civettv:preferencesUpdated and auto-trims
    expect(historyService.getHistory().length).toBe(10);
    expect(historyService.getHistory()[0].id).toBe(15);
  });

  it("SettingsView renders Watch History Limit slider and updates preference", async () => {
    render(
      <MemoryRouter initialEntries={["/settings/system"]}>
        <SettingsView category="system" />
      </MemoryRouter>,
    );

    const rangeSlider = document.querySelector<HTMLElement>(
      "[data-focus-key='SETTING_HISTORY_LIMIT_RANGE']",
    );
    expect(rangeSlider).not.toBeNull();
    expect(rangeSlider?.textContent).toContain("50 Titles (Default)");

    const rangeInput = rangeSlider?.querySelector("input");
    expect(rangeInput).not.toBeNull();

    act(() => {
      fireEvent.change(rangeInput!, { target: { value: 60 } });
    });

    await waitFor(() => {
      expect(preferencesService.getMaxHistoryItems()).toBe(60);
      expect(rangeSlider?.textContent).toContain("60 Titles");
    });
  });
});

describe("DetailsView Remove from History Button & Spatial Navigation", () => {
  beforeEach(() => {
    localStorage.clear();
    historyService.clearHistory();
    vi.restoreAllMocks();
    vi.spyOn(tmdb, "movieDetails").mockResolvedValue({
      id: 550,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      vote_average: 8.4,
      media_type: "movie",
      release_date: "1999-10-15",
      genres: [{ id: 18, name: "Drama" }],
    } as any);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });
  });

  it("does not render Remove from History button when item is not in history", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <DetailsView id={550} type="movie" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
    });

    const removeBtn = document.querySelector<HTMLElement>(
      "[data-focus-key='DETAILS_REMOVE_HISTORY_BTN']",
    );
    expect(removeBtn).toBeNull();
  });

  it("renders Remove from History button when item exists in history and safely transfers focus on removal", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
      poster_path: "/poster.jpg",
      vote_average: 8.4,
    });

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <DetailsView id={550} type="movie" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
    });

    const watchlistBtn = document.querySelector<HTMLElement>(
      "[data-focus-key='DETAILS_WATCHLIST_BTN']",
    );
    expect(watchlistBtn).not.toBeNull();

    const removeBtn = document.querySelector<HTMLElement>(
      "[data-focus-key='DETAILS_REMOVE_HISTORY_BTN']",
    );
    expect(removeBtn).not.toBeNull();
    expect(removeBtn?.textContent).toContain("Remove from History");

    // Click remove button
    act(() => {
      fireEvent.click(removeBtn!);
    });

    // History item must be removed from historyService
    expect(historyService.getHistoryItem(550, "movie")).toBeUndefined();

    // Verify feedback message appears
    await waitFor(() => {
      expect(screen.getByText("Removed from watch history")).toBeInTheDocument();
    });

    // The Remove from History button should unmount
    expect(
      document.querySelector("[data-focus-key='DETAILS_REMOVE_HISTORY_BTN']"),
    ).toBeNull();

    // Watchlist button must still exist and be valid in spatial navigation
    expect(doesFocusableExist("DETAILS_WATCHLIST_BTN")).toBe(true);
  });
});

describe("HomeView and ExploreView History Integration", () => {
  beforeEach(() => {
    localStorage.clear();
    historyService.clearHistory();
    vi.restoreAllMocks();
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);
  });

  it("HomeView renders '+' Explore button on Watch History rail and navigates to /explore?section=history", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
      poster_path: "/fc.jpg",
      vote_average: 8.4,
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomeView category="all" />} />
          <Route
            path="/explore"
            element={<div data-testid="explore-history-page">Explore History</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    // Verify the "+" Explore card exists on history rail
    const moreCard = document.querySelector<HTMLElement>(
      "[data-focus-key='CARD_HIST_MORE']",
    );
    expect(moreCard).not.toBeNull();

    act(() => {
      fireEvent.click(moreCard!);
    });

    await waitFor(() => {
      expect(screen.getByTestId("explore-history-page")).toBeInTheDocument();
    });
  });

  it("ExploreView section=history renders 'WATCH HISTORY' and calls tmdb.getWatchlistExplorer", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
      poster_path: "/fc.jpg",
      vote_average: 8.4,
      release_date: "1999-10-15",
    });

    const getWatchlistExplorerSpy = vi
      .spyOn(tmdb, "getWatchlistExplorer")
      .mockResolvedValue({
        results: [
          {
            id: 550,
            title: "Fight Club",
            media_type: "movie",
            poster_path: "/fc.jpg",
            vote_average: 8.4,
            release_date: "1999-10-15",
          } as any,
        ],
        totalPages: 1,
      });

    render(
      <MemoryRouter initialEntries={["/explore?section=history&category=all"]}>
        <ExploreView />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("WATCH HISTORY")).toBeInTheDocument();
    });

    expect(getWatchlistExplorerSpy).toHaveBeenCalled();
    const calledItems = getWatchlistExplorerSpy.mock.calls[0][0];
    expect(calledItems.some((m) => m.id === 550)).toBe(true);

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
    });
  });
});
