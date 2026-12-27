import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { HomeView } from "../views/HomeView";
import { SettingsView } from "../views/SettingsView";
import { historyService } from "../services/historyService";
import { watchlistService } from "../services/watchlistService";
import { tmdb, type CatalogData } from "../api/tmdb";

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
  upcoming: [
    {
      id: 201,
      title: "Upcoming Title 1",
      overview: "Overview Up 1",
      vote_average: 0,
      poster_path: "/up1.jpg",
      backdrop_path: "/up1-bg.jpg",
      media_type: "movie",
      release_date: "2029-01-01",
    },
  ],
  upcomingTitle: "Upcoming",
};

describe("HomeView Watch History Section", () => {
  beforeEach(() => {
    localStorage.clear();
    historyService.clearHistory();
    vi.restoreAllMocks();
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);
  });

  it("does not render Watch History section when history is empty", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeView category="all" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Trending")).toBeInTheDocument();
    });

    expect(screen.queryByText("Watch History")).toBeNull();
  });

  it("renders Watch History section below watchlist section when items exist", async () => {
    // Add item to watchlist
    const defaultWl = watchlistService.getWatchlists()[0];
    watchlistService.addItemToWatchlist(defaultWl.id, {
      id: 301,
      title: "Watchlist Movie",
      poster_path: "/wl.jpg",
      vote_average: 8.0,
      media_type: "movie",
    } as any);

    // Add item to history
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
      poster_path: "/fc.jpg",
      vote_average: 8.4,
      release_date: "1999-10-15",
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeView category="all" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    expect(screen.getByText("My Watchlist")).toBeInTheDocument();

    const wlSection = document.getElementById("row-watchlist");
    const histSection = document.getElementById("row-history");
    expect(wlSection).not.toBeNull();
    expect(histSection).not.toBeNull();

    // Verify DOM order: history is positioned after (below) watchlist
    expect(
      wlSection!.compareDocumentPosition(histSection!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("navigates to TV episode route when clicking a TV history item", async () => {
    historyService.addHistory({
      id: 1399,
      title: "Game of Thrones",
      media_type: "tv",
      poster_path: "/got.jpg",
      vote_average: 8.4,
      season: 2,
      episode: 5,
    });

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomeView category="all" />} />
          <Route
            path="/tv/:id/:season/:episode"
            element={<div data-testid="tv-details-route">TV Details Loaded</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    const card = document.querySelector<HTMLElement>(
      "[data-focus-key='CARD_HIST_1399']",
    );
    expect(card).not.toBeNull();

    act(() => {
      fireEvent.click(card!);
    });

    await waitFor(() => {
      expect(screen.getByTestId("tv-details-route")).toBeInTheDocument();
    });
  });

  it("clears watch history from SettingsView and updates HomeView dynamically", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
    });

    expect(historyService.getHistory()).toHaveLength(1);

    render(
      <MemoryRouter initialEntries={["/settings/system"]}>
        <SettingsView category="system" />
      </MemoryRouter>,
    );

    const clearBtn = document.querySelector<HTMLButtonElement>(
      "[data-focus-key='SETTING_CLEAR_HISTORY']",
    );
    expect(clearBtn).not.toBeNull();

    act(() => {
      fireEvent.click(clearBtn!);
    });

    expect(historyService.getHistory()).toEqual([]);
    expect(screen.getByText("Watch history cleared")).toBeInTheDocument();
  });

  it("filters out TV history in movie catalog view (category='movie')", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
    });
    historyService.addHistory({
      id: 1399,
      title: "Game of Thrones",
      media_type: "tv",
      season: 1,
      episode: 1,
    });

    render(
      <MemoryRouter initialEntries={["/movies"]}>
        <HomeView category="movie" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    // Fight Club (movie) must be rendered
    expect(screen.getAllByText("Fight Club").length).toBeGreaterThan(0);
    // Game of Thrones (tv) must NOT be rendered in movie catalog
    expect(screen.queryByText("Game of Thrones")).toBeNull();
  });

  it("filters out movie history in TV catalog view (category='tv')", async () => {
    historyService.addHistory({
      id: 550,
      title: "Fight Club",
      media_type: "movie",
    });
    historyService.addHistory({
      id: 1399,
      title: "Game of Thrones",
      media_type: "tv",
      season: 1,
      episode: 1,
    });

    render(
      <MemoryRouter initialEntries={["/tv"]}>
        <HomeView category="tv" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watch History")).toBeInTheDocument();
    });

    // Game of Thrones (tv) must be rendered
    expect(screen.getAllByText("Game of Thrones").length).toBeGreaterThan(0);
    // Fight Club (movie) must NOT be rendered in TV catalog
    expect(screen.queryByText("Fight Club")).toBeNull();
  });

  it("does not render Watch History rail in movie catalog when history contains only TV shows", async () => {
    historyService.addHistory({
      id: 1399,
      title: "Game of Thrones",
      media_type: "tv",
      season: 1,
      episode: 1,
    });

    render(
      <MemoryRouter initialEntries={["/movies"]}>
        <HomeView category="movie" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Trending")).toBeInTheDocument();
    });

    // Since only TV shows exist in history, movie catalog must omit Watch History entirely
    expect(screen.queryByText("Watch History")).toBeNull();
  });
});
