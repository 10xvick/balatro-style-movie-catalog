import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { SpatialNavigation, doesFocusableExist } from "@noriginmedia/norigin-spatial-navigation";
import { Navbar } from "../components/Navbar";
import { HomeView } from "../views/HomeView";
import { tmdb, type CatalogData } from "../api/tmdb";

const mockCatalog: CatalogData = {
  heroMovie: {
    id: 101,
    title: "Movie Title",
    overview: "Movie Overview",
    vote_average: 8.5,
    backdrop_path: "/hero.jpg",
    poster_path: "/hero-p.jpg",
    media_type: "movie",
    release_date: "2024-01-01",
  },
  trending: [
    {
      id: 201,
      title: "Trending 1",
      overview: "Overview 1",
      vote_average: 7.8,
      poster_path: "/t1.jpg",
      backdrop_path: "/t1-bg.jpg",
      media_type: "movie",
      release_date: "2023-01-01",
    },
  ],
  trendingTitle: "Trending Movies",
  upcoming: [],
  upcomingTitle: "Upcoming",
};

describe("Catalog Route Spatial Navigation Lifecycle", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);
  });

  it("registers distinct spatial navigation tree when navigating to /movies without orphaned nodes", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <div>
          <Navbar />
          <Routes>
            <Route path="/" element={<HomeView key="all" category="all" />} />
            <Route path="/movies" element={<HomeView key="movie" category="movie" />} />
            <Route path="/tv" element={<HomeView key="tv" category="tv" />} />
          </Routes>
        </div>
      </MemoryRouter>,
    );

    // Initial load on "/" (Home)
    await waitFor(() => {
      expect(doesFocusableExist("HOME_VIEW_ALL")).toBe(true);
      expect(doesFocusableExist("HERO_DETAILS")).toBe(true);
    });

    // On Home, HERO_DETAILS must be descendant of HOME_VIEW_ALL
    expect(SpatialNavigation.isDescendantOf("HERO_DETAILS", "HOME_VIEW_ALL")).toBe(true);
    const homeContainerNode = (SpatialNavigation as any).focusableComponents["HOME_VIEW_ALL"]?.node;
    expect(homeContainerNode).not.toBeNull();

    // Navigate to Movies tab
    const moviesTab = screen.getByRole("button", { name: /^movies$/i });
    act(() => {
      fireEvent.click(moviesTab);
    });

    // Wait for route transition to /movies
    await waitFor(() => {
      expect(doesFocusableExist("HOME_VIEW_MOVIE")).toBe(true);
      expect(doesFocusableExist("HERO_DETAILS")).toBe(true);
      // HOME_VIEW_ALL should be cleaned up upon unmount
      expect(doesFocusableExist("HOME_VIEW_ALL")).toBe(false);
    });

    // On /movies, HERO_DETAILS must be descendant of HOME_VIEW_MOVIE and rooted in SN:ROOT
    expect(SpatialNavigation.isDescendantOf("HERO_DETAILS", "HOME_VIEW_MOVIE")).toBe(true);
    expect(SpatialNavigation.isDescendantOf("HERO_DETAILS", "SN:ROOT")).toBe(true);

    const movieContainerNode = (SpatialNavigation as any).focusableComponents["HOME_VIEW_MOVIE"]?.node;
    expect(movieContainerNode).not.toBeNull();

    unmount();
  });

  it("registers distinct spatial navigation tree when navigating to /tv without orphaned nodes", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <div>
          <Navbar />
          <Routes>
            <Route path="/" element={<HomeView key="all" category="all" />} />
            <Route path="/movies" element={<HomeView key="movie" category="movie" />} />
            <Route path="/tv" element={<HomeView key="tv" category="tv" />} />
          </Routes>
        </div>
      </MemoryRouter>,
    );

    // Navigate to TV tab
    const tvTab = screen.getByRole("button", { name: /tv shows/i });
    act(() => {
      fireEvent.click(tvTab);
    });

    // Wait for route transition to /tv
    await waitFor(() => {
      expect(doesFocusableExist("HOME_VIEW_TV")).toBe(true);
      expect(doesFocusableExist("HERO_DETAILS")).toBe(true);
      expect(doesFocusableExist("HOME_VIEW_ALL")).toBe(false);
    });

    // On /tv, HERO_DETAILS must be descendant of HOME_VIEW_TV and rooted in SN:ROOT
    expect(SpatialNavigation.isDescendantOf("HERO_DETAILS", "HOME_VIEW_TV")).toBe(true);
    expect(SpatialNavigation.isDescendantOf("HERO_DETAILS", "SN:ROOT")).toBe(true);

    const tvContainerNode = (SpatialNavigation as any).focusableComponents["HOME_VIEW_TV"]?.node;
    expect(tvContainerNode).not.toBeNull();

    unmount();
  });
});

