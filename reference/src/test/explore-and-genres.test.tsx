import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter } from "react-router-dom";
import { SpatialProvider } from "../navigation/SpatialProvider";
import { tmdb } from "../api/tmdb";
import { preferencesService } from "../services/preferencesService";
import { HomeView } from "../views/HomeView";
import { ExploreView } from "../views/ExploreView";

const mockCatalog = {
  heroMovie: {
    id: 1,
    title: "Hero Movie",
    overview: "Hero Overview",
    vote_average: 8.5,
    poster_path: "/hero.jpg",
    backdrop_path: "/hero-bg.jpg",
    media_type: "movie",
    release_date: "2024-01-01",
  },
  trending: [
    {
      id: 101,
      title: "New Release 1",
      vote_average: 8.0,
      poster_path: "/nr1.jpg",
      media_type: "movie",
      release_date: "2024-02-01",
    },
    {
      id: 102,
      title: "New Release 2",
      vote_average: 7.9,
      poster_path: "/nr2.jpg",
      media_type: "movie",
      release_date: "2024-02-02",
    },
  ],
  newReleases: [
    {
      id: 101,
      title: "New Release 1",
      vote_average: 8.0,
      poster_path: "/nr1.jpg",
      media_type: "movie",
      release_date: "2024-02-01",
    },
    {
      id: 102,
      title: "New Release 2",
      vote_average: 7.9,
      poster_path: "/nr2.jpg",
      media_type: "movie",
      release_date: "2024-02-02",
    },
  ],
  newReleasesTitle: "New Releases",
  trendingTitle: "New Releases",
  upcoming: [
    {
      id: 201,
      title: "Upcoming Title 1",
      vote_average: 0,
      poster_path: "/up1.jpg",
      media_type: "movie",
      release_date: "2029-01-01",
    },
  ],
  upcomingTitle: "Upcoming Releases",
  genreSections: [
    {
      id: "action",
      title: "Action & Adventure",
      items: [
        {
          id: 301,
          title: "Action Movie 1",
          vote_average: 7.5,
          poster_path: "/act1.jpg",
          media_type: "movie",
          release_date: "2023-05-01",
        },
      ],
    },
    {
      id: "comedy",
      title: "Comedy",
      items: [
        {
          id: 401,
          title: "Comedy Movie 1",
          vote_average: 7.2,
          poster_path: "/com1.jpg",
          media_type: "movie",
          release_date: "2023-06-01",
        },
      ],
    },
  ],
};

describe("Explore View and Genre Sections Feature", () => {
  beforeEach(() => {
    localStorage.clear();
    preferencesService.resetPreferences();
    vi.restoreAllMocks();
  });

  it("HomeView renders New Releases rail, Upcoming rail, and Dynamic Genre rails with Explore + button cards", async () => {
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog as any);
    vi.spyOn(tmdb, "getDynamicGenres").mockResolvedValue([
      { id: "28", name: "Action" },
      { id: "35", name: "Comedy" },
    ]);
    vi.spyOn(tmdb, "getGenreTitles").mockResolvedValue({
      results: [
        {
          id: 301,
          title: "Action Movie 1",
          vote_average: 7.5,
          poster_path: "/act1.jpg",
          media_type: "movie",
          release_date: "2023-05-01",
        },
      ],
      total_pages: 10,
      page: 1,
      total_results: 100,
    } as any);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <SpatialProvider>
          <HomeView category="all" />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("New Releases")).toBeDefined();
    });

    // Check New Releases items
    expect(screen.getByText("New Release 1")).toBeDefined();
    expect(screen.getByText("New Release 2")).toBeDefined();

    // Check Explore + button on New Releases rail
    const newReleasesMoreCard = document.querySelector('[data-focus-key="CARD_TREND_MORE"]');
    expect(newReleasesMoreCard).not.toBeNull();
    expect(newReleasesMoreCard?.textContent).toContain("Explore All");
    expect(newReleasesMoreCard?.querySelector(".card-more-icon-badge")).not.toBeNull();

    // Check Upcoming rail and its explore button
    expect(screen.getByText("Upcoming Releases")).toBeDefined();
    const upcomingMoreCard = document.querySelector('[data-focus-key="CARD_UP_MORE"]');
    expect(upcomingMoreCard).not.toBeNull();

    // Check Dynamic Genre selector rail & Active Genre Titles rail
    await waitFor(() => {
      expect(screen.getByText("Browse by Genre")).toBeDefined();
      expect(screen.getAllByText("Action").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("Comedy")).toBeDefined();
    });

    // Check Active Genre Titles rail
    await waitFor(() => {
      expect(screen.getByText("Action Movie 1")).toBeDefined();
    });
    const actionMoreCard = document.querySelector('[data-focus-key="CARD_ACTIVE_GENRE_MORE"]');
    expect(actionMoreCard).not.toBeNull();
  });

  it("ExploreView for section=new renders Year and Month native select controls and calls getNewReleasesExplorer", async () => {
    const explorerSpy = vi.spyOn(tmdb, "getNewReleasesExplorer").mockResolvedValue({
      results: [
        {
          id: 501,
          title: "Explorer Movie 2026",
          vote_average: 8.2,
          poster_path: "/ex2026.jpg",
          media_type: "movie",
          release_date: "2026-10-15",
          overview: "Test Overview",
        },
      ] as any,
      totalPages: 5,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=new&category=movie&year=2026&month=10"]}>
        <SpatialProvider>
          <ExploreView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(explorerSpy).toHaveBeenCalledWith("movie", "ALL", 1, "2026", "10", expect.any(Number), "primary_release_date.desc");
      expect(screen.getByText("Explorer Movie 2026")).toBeDefined();
    });

    // Verify "NEW RELEASES" header text is removed
    expect(screen.queryByText("NEW RELEASES")).toBeNull();

    // Check native select year and month controls
    expect(screen.getByText("Year")).toBeDefined();
    const yearContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_YEAR"]');
    expect(yearContainer).not.toBeNull();
    const yearSelect = yearContainer?.querySelector("select");
    expect(yearSelect).not.toBeNull();
    // Verify Year range from current (2026) down to oldest TMDB record (1874)
    expect(yearSelect?.options[0].value).toBe("2026");
    expect(yearSelect?.options[yearSelect.options.length - 1].value).toBe("1874");

    expect(screen.getByText("Month")).toBeDefined();
    const monthContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_MONTH"]');
    expect(monthContainer).not.toBeNull();
    const monthSelect = monthContainer?.querySelector("select");
    expect(monthSelect).not.toBeNull();
    expect(monthSelect?.value).toBe("10");

    // Check Sort select exists between Month and Page
    expect(screen.getByText("Sort")).toBeDefined();
    const sortContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_SORT"]');
    expect(sortContainer).not.toBeNull();
    const sortSelect = sortContainer?.querySelector("select");
    expect(sortSelect).not.toBeNull();
    expect(sortSelect?.value).toBe("primary_release_date.desc");

    // Changing month via native select triggers exploration
    fireEvent.change(monthSelect!, { target: { value: "9" } });

    await waitFor(() => {
      expect(explorerSpy).toHaveBeenCalledWith("movie", "ALL", 1, "2026", "9", expect.any(Number), "primary_release_date.desc");
    });

    // Changing sort via native select triggers exploration with new sort
    fireEvent.change(sortSelect!, { target: { value: "vote_average.desc" } });

    await waitFor(() => {
      expect(explorerSpy).toHaveBeenCalledWith("movie", "ALL", 1, "2026", "9", expect.any(Number), "vote_average.desc");
    });

    // Check page button exists next to month
    expect(screen.getByText("Page")).toBeDefined();
    const pageContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_PAGE"]');
    expect(pageContainer).not.toBeNull();
    const pageSelect = pageContainer?.querySelector("select");
    expect(pageSelect).not.toBeNull();
    expect(pageSelect?.value).toBe("1");
  });

  it("ExploreView for section=genre renders Genre and Sort native selects and calls getGenreExplorer", async () => {
    const genreExplorerSpy = vi.spyOn(tmdb, "getGenreExplorer").mockResolvedValue({
      results: [
        {
          id: 601,
          title: "Action Blast",
          vote_average: 7.7,
          poster_path: "/blast.jpg",
          media_type: "movie",
          release_date: "2025-05-10",
          overview: "Blast Overview",
        },
      ] as any,
      totalPages: 3,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=genre&genreId=action&category=all"]}>
        <SpatialProvider>
          <ExploreView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(genreExplorerSpy).toHaveBeenCalledWith("action", "all", "ALL", 1, "primary_release_date.desc", expect.any(Number));
      expect(screen.getByText("Action Blast")).toBeDefined();
    });

    // Switch to Animation genre via native select
    const genreContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_GENRE"]');
    expect(genreContainer).not.toBeNull();
    const genreSelect = genreContainer?.querySelector("select");
    expect(genreSelect).not.toBeNull();
    fireEvent.change(genreSelect!, { target: { value: "animation" } });

    await waitFor(() => {
      expect(genreExplorerSpy).toHaveBeenCalledWith("animation", "all", "ALL", 1, "primary_release_date.desc", expect.any(Number));
    });
  });

  it("HomeView renders Upcoming section at the very bottom below genre rails", async () => {
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog as any);
    vi.spyOn(tmdb, "getDynamicGenres").mockResolvedValue([
      { id: "28", name: "Action" },
      { id: "35", name: "Comedy" },
    ]);
    vi.spyOn(tmdb, "getGenreTitles").mockResolvedValue({
      results: [
        {
          id: 301,
          title: "Action Movie 1",
          vote_average: 7.5,
          poster_path: "/act1.jpg",
          media_type: "movie",
          release_date: "2023-05-01",
        },
      ],
      total_pages: 10,
      page: 1,
      total_results: 100,
    } as any);

    const { container } = render(
      <MemoryRouter initialEntries={["/"]}>
        <SpatialProvider>
          <HomeView category="all" />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("New Releases")).toBeDefined();
    });

    await waitFor(() => {
      expect(screen.getByText("Browse by Genre")).toBeDefined();
    });

    // Verify ordering of sections in DOM
    const sections = Array.from(container.querySelectorAll(".virtual-row"));
    const sectionIds = sections.map((s) => s.id);
    const genreSelectorIdx = sectionIds.indexOf("row-genres-selector");
    const activeGenreTitlesIdx = sectionIds.indexOf("row-active-genre-titles");
    const upcomingIdx = sectionIds.indexOf("row-upcoming");

    expect(genreSelectorIdx).toBeGreaterThanOrEqual(0);
    expect(activeGenreTitlesIdx).toBeGreaterThanOrEqual(0);
    expect(upcomingIdx).toBeGreaterThanOrEqual(0);
    // Upcoming must be at the very bottom, after genre selector and active genre titles
    expect(upcomingIdx).toBeGreaterThan(genreSelectorIdx);
    expect(upcomingIdx).toBeGreaterThan(activeGenreTitlesIdx);
  });

  it("getNewReleasesExplorer strictly sorts titles from newest to oldest within selected date range", async () => {
    vi.spyOn(tmdb, "discoverMovies").mockResolvedValue({
      results: [
        {
          id: 1,
          title: "Early Sep Movie",
          release_date: "2026-09-03",
          poster_path: "/p1.jpg",
          vote_average: 7.0,
        },
        {
          id: 2,
          title: "Late Sep Movie",
          release_date: "2026-09-28",
          poster_path: "/p2.jpg",
          vote_average: 8.0,
        },
        {
          id: 3,
          title: "Mid Sep Movie",
          release_date: "2026-09-15",
          poster_path: "/p3.jpg",
          vote_average: 7.5,
        },
        {
          id: 4,
          title: "August Movie Leaking In",
          release_date: "2026-08-30",
          poster_path: "/p4.jpg",
          vote_average: 6.0,
        },
      ] as any,
    });

    const res = await tmdb.getNewReleasesExplorer("movie", "ALL", 1, "2026", "9");
    // Should filter out the August movie because user asked for 2026 September
    expect(res.results.find((m) => m.id === 4)).toBeUndefined();
    // Must be sorted newest to oldest
    expect(res.results.map((m) => m.title)).toEqual([
      "Late Sep Movie",
      "Mid Sep Movie",
      "Early Sep Movie",
    ]);
  });

  it("ExploreView supports page pagination via page button next to month and bottom next page button", async () => {
    const explorerSpy = vi.spyOn(tmdb, "getNewReleasesExplorer").mockImplementation(
      async (_cat, _country, page) => {
        if (page === 1) {
          return {
            results: [
              {
                id: 101,
                title: "Movie Page 1 - A",
                release_date: "2025-12-25",
                poster_path: "/p1a.jpg",
                vote_average: 7.0,
              },
              {
                id: 102,
                title: "Movie Page 1 - B",
                release_date: "2025-12-20",
                poster_path: "/p1b.jpg",
                vote_average: 7.2,
              },
            ] as any,
            totalPages: 3,
          };
        }
        return {
          results: [
            {
              id: 103,
              title: "Movie Page 2 - A",
              release_date: "2025-11-15",
              poster_path: "/p2a.jpg",
              vote_average: 8.0,
            },
            {
              id: 104,
              title: "Movie Page 2 - B",
              release_date: "2025-11-10",
              poster_path: "/p2b.jpg",
              vote_average: 6.9,
            },
          ] as any,
          totalPages: 3,
        };
      },
    );

    render(
      <MemoryRouter initialEntries={["/explore?section=new&category=movie&year=2025&month=all"]}>
        <SpatialProvider>
          <ExploreView />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Movie Page 1 - A")).toBeDefined();
      expect(screen.getByText("Movie Page 1 - B")).toBeDefined();
    });

    // Check page select button next to month
    const pageContainer = document.querySelector('[data-focus-key="EXPLORE_SELECT_PAGE"]');
    expect(pageContainer).not.toBeNull();
    const pageSelect = pageContainer?.querySelector("select");
    expect(pageSelect).not.toBeNull();
    expect(pageSelect?.value).toBe("1");

    // Change page to 2 via page select
    fireEvent.change(pageSelect!, { target: { value: "2" } });

    await waitFor(() => {
      expect(explorerSpy).toHaveBeenCalledWith("movie", "ALL", 2, "2025", "all", expect.any(Number), "primary_release_date.desc");
      // Page 2 items are rendered
      expect(screen.getByText("Movie Page 2 - A")).toBeDefined();
      expect(screen.getByText("Movie Page 2 - B")).toBeDefined();
      // Discrete pagination replaces page 1 (no virtual scroll appending)
      expect(screen.queryByText("Movie Page 1 - A")).toBeNull();
    });

    // Check bottom component with next/prev controls has been completely removed
    const nextBtn = document.querySelector('[data-focus-key="EXPLORE_BTN_NEXT"]');
    expect(nextBtn).toBeNull();

    // Verify dynamic capacity computation fits exact rows and columns without scrolling
    const { computeExploreGridCapacity } = await import("../views/ExploreView");
    const tvCap = computeExploreGridCapacity(1824, 930);
    expect(tvCap.pageSize).toBe(30);
    expect(tvCap.cols).toBe(10);
    expect(tvCap.rows).toBe(3);

    const mobileCap = computeExploreGridCapacity(354, 450);
    expect(mobileCap.cols).toBe(3);
    expect(mobileCap.rows).toBe(2);
    expect(mobileCap.pageSize).toBe(6);
  });

  it("HomeView persists selected genre and restores it on mount", async () => {
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog as any);
    vi.spyOn(tmdb, "getDynamicGenres").mockResolvedValue([
      { id: "28", name: "Action" },
      { id: "35", name: "Comedy" },
      { id: "27", name: "Horror" },
    ]);
    const titlesSpy = vi.spyOn(tmdb, "getGenreTitles").mockResolvedValue({
      results: [
        {
          id: 501,
          title: "Comedy Hit 1",
          vote_average: 8.0,
          poster_path: "/com_hit.jpg",
          media_type: "movie",
          release_date: "2024-03-01",
        },
      ],
      totalPages: 1,
    } as any);

    // Persist comedy as selected genre prior to mount
    preferencesService.setLastSelectedGenre("35", "all");

    render(
      <MemoryRouter initialEntries={["/"]}>
        <SpatialProvider>
          <HomeView category="all" />
        </SpatialProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      // Expect genre titles to be requested for persisted genre 35 (Comedy)
      expect(titlesSpy).toHaveBeenCalledWith("35", "all", "ALL", 1, "primary_release_date.desc");
      // Active genre rail title is Comedy
      expect(screen.getByText("Comedy Hit 1")).toBeDefined();
    });

    // Select Horror (27)
    const horrorCard = document.querySelector('[data-focus-key="CARD_GENRE_27"]');
    expect(horrorCard).not.toBeNull();
    fireEvent.click(horrorCard!);

    // Verify it is saved to preferencesService
    expect(preferencesService.getLastSelectedGenre("all")).toBe("27");
  });
});
