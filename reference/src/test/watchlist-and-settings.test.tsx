import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { Navbar } from "../components/Navbar";
import { SettingsView } from "../views/SettingsView";
import { HomeView, catalogMemory } from "../views/HomeView";
import { DetailsView } from "../views/DetailsView";
import { ExploreView } from "../views/ExploreView";
import { watchlistService } from "../services/watchlistService";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { preferencesService } from "../services/preferencesService";
import { tmdb, type CatalogData, type MovieDetail } from "../api/tmdb";

describe("Watchlist and Settings Features", () => {
  beforeEach(() => {
    localStorage.clear();
    catalogMemory.clear();
    vi.restoreAllMocks();
    delete (window as any).__closeActiveModal;
    delete (window as any).navigateBack;
  });

  it("Navbar renders Profile tab next to Search and navigates on click", () => {
    let navigatedTo = "";
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar
          currentRoute="/"
          onNavigate={(to) => {
            navigatedTo = to;
          }}
        />
      </MemoryRouter>,
    );

    const searchBtn = screen.getByText("Search").closest("button");
    const profileBtn = screen.getByText("civet").closest("button");

    expect(searchBtn).toBeDefined();
    expect(profileBtn).toBeDefined();
    expect(profileBtn?.getAttribute("data-focus-key")).toBe("NAV_PROFILE");

    fireEvent.click(profileBtn!);
    expect(navigatedTo).toMatch(/#?\/settings$/);
  });

  it("SettingsView Content & Discovery category does not contain Watchlists section", () => {
    render(
      <MemoryRouter initialEntries={["/settings/content"]}>
        <SettingsView category="content" />
      </MemoryRouter>,
    );

    expect(screen.getByText("CONTENT & DISCOVERY")).toBeDefined();
    expect(screen.queryByText("WATCHLISTS")).toBeNull();
    expect(screen.queryByText("Create Watchlist")).toBeNull();
  });

  it("ExploreView renders watchlist section with items, filter selectors, and pagination", async () => {
    const defaultList = watchlistService.getWatchlists()[0];
    watchlistService.addItemToWatchlist(defaultList.id, {
      id: 550,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      poster_path: "/fight.jpg",
      backdrop_path: "/fight_bg.jpg",
      vote_average: 8.4,
      media_type: "movie",
      release_date: "1999-10-15",
    });
    watchlistService.addItemToWatchlist(defaultList.id, {
      id: 1399,
      title: "Game of Thrones",
      overview: "Nine noble families...",
      poster_path: "/got.jpg",
      backdrop_path: "/got_bg.jpg",
      vote_average: 8.5,
      media_type: "tv",
      first_air_date: "2011-04-17",
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/explore?section=watchlist"]}>
        <Routes>
          <Route path="/explore" element={<ExploreView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("WATCHLIST")).toBeDefined();
    expect(screen.getByText("Fight Club")).toBeDefined();
    expect(screen.getByText("Game of Thrones")).toBeDefined();

    // Verify filter dropdowns exist
    expect(screen.getByText("All Titles")).toBeDefined();
    expect(screen.getByText("All Years")).toBeDefined();
    expect(screen.getByText("New to Old")).toBeDefined();

    unmount();
  });

  it("HomeView watchlist rail includes explore button that navigates to /explore?section=watchlist", async () => {
    const mockCatalog: CatalogData = {
      heroMovie: null,
      trendingTitle: "Trending",
      trending: [],
      upcomingTitle: "Coming Soon",
      upcoming: [],
    };
    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);

    const defaultList = watchlistService.getWatchlists()[0];
    watchlistService.addItemToWatchlist(defaultList.id, {
      id: 999,
      title: "Watchlist Movie",
      overview: "Test",
      poster_path: "/test.jpg",
      backdrop_path: "/test_bg.jpg",
      vote_average: 8.0,
      release_date: "2024-01-01",
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route
            path="/"
            element={<HomeView category="all" />}
          />
          <Route
            path="/explore"
            element={<div data-testid="explore-page">Explore Target</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Watchlist Movie")).toBeDefined();
    });

    const watchlistRail = document.getElementById("row-watchlist");
    expect(watchlistRail).toBeDefined();

    // Find the Explore All button at the end of the watchlist rail
    const exploreBtn = watchlistRail?.querySelector(
      "[data-focus-key='CARD_WL_MORE']",
    );
    expect(exploreBtn).not.toBeNull();

    fireEvent.click(exploreBtn!);
    expect(await screen.findByTestId("explore-page")).toBeDefined();

    unmount();
  });

  it("SettingsView toggles autoplay without exposing server preferences", () => {
    render(
      <MemoryRouter initialEntries={["/settings/playback"]}>
        <SettingsView category="playback" />
      </MemoryRouter>,
    );

    // Autoplay toggle starts ON
    const autoplayBtn = document.querySelector('[data-focus-key="SETTING_AUTOPLAY_TOGGLE"]');
    expect(autoplayBtn).not.toBeNull();

    fireEvent.click(autoplayBtn!);
    expect(preferencesService.getPreferences().autoPlayNext).toBe(false);

    expect(screen.queryByText("Default Playback Server")).toBeNull();
  });

  it("SettingsView profile category does not render catalog genre sections", () => {
    render(
      <MemoryRouter initialEntries={["/settings/profile"]}>
        <SettingsView category="profile" />
      </MemoryRouter>,
    );

    expect(screen.queryByText("CATALOG GENRE SECTIONS")).toBeNull();
    const actionBtn = document.querySelector('[data-focus-key="SETTING_GENRE_ACTION"]');
    expect(actionBtn).toBeNull();
  });

  it("renders native range extraction controls in settings", () => {
    preferencesService.updatePreferences({
      maxConcurrentIframes: 10,
      extractionTimeoutSeconds: 300,
    });

    render(
      <MemoryRouter initialEntries={["/settings/extraction"]}>
        <SettingsView category="extraction" />
      </MemoryRouter>,
    );

    const concurrentRange = document.querySelector<HTMLInputElement>(
      "[data-focus-key='SETTING_CONCURRENT_RANGE'] input",
    );
    const timeoutRange = document.querySelector<HTMLInputElement>(
      "[data-focus-key='SETTING_TIMEOUT_RANGE'] input",
    );

    expect(concurrentRange).not.toBeNull();
    expect(timeoutRange).not.toBeNull();
    expect(concurrentRange?.value).toBe("10");
    expect(timeoutRange?.value).toBe("300");
  });

  it("SettingsView has overflow-y-auto scroll container and full-width focusable option rows", async () => {
    const { container, unmount } = render(
      <MemoryRouter initialEntries={["/settings/playback"]}>
        <SettingsView category="playback" />
      </MemoryRouter>,
    );

    // Verify scroll container class for SpatialProvider focusObserver integration
    const scrollContainer = container.querySelector(
      ".settings-page.overflow-y-auto",
    );
    expect(scrollContainer).toBeDefined();

    // Verify option rows are full-width buttons with proper focus keys
    const autoplayRow = container.querySelector(
      "[data-focus-key='SETTING_AUTOPLAY_TOGGLE']",
    );
    expect(autoplayRow?.classList.contains("btn")).toBe(true);
    expect(autoplayRow?.classList.contains("btn-option")).toBe(true);

    unmount();

    const { container: systemContainer } = render(
      <MemoryRouter initialEntries={["/settings/system"]}>
        <SettingsView category="system" />
      </MemoryRouter>,
    );

    const resetRow = systemContainer.querySelector(
      "[data-focus-key='SETTING_RESET_PREFS']",
    );
    expect(resetRow?.classList.contains("btn")).toBe(true);
    expect(resetRow?.classList.contains("btn-option")).toBe(true);
  });

  it("HomeView renders watchlist rail between Trending and Upcoming only when watchlist has items", async () => {
    const mockCatalog: CatalogData = {
      heroMovie: {
        id: 999,
        title: "Hero Film",
        overview: "Epic hero film",
        poster_path: "/hero.jpg",
        backdrop_path: "/hero_bg.jpg",
        vote_average: 8.5,
        release_date: "2024-01-01",
      },
      trendingTitle: "Trending",
      trending: [
        {
          id: 101,
          title: "Trending One",
          overview: "Desc",
          poster_path: "/trend1.jpg",
          backdrop_path: "/trend1_bg.jpg",
          vote_average: 7.5,
          release_date: "2024-02-01",
        },
      ],
      upcomingTitle: "Coming Soon",
      upcoming: [
        {
          id: 202,
          title: "Upcoming One",
          overview: "Desc",
          poster_path: "/up1.jpg",
          backdrop_path: "/up1_bg.jpg",
          vote_average: 0,
          release_date: "2028-01-01",
        },
      ],
    };

    vi.spyOn(tmdb, "getCatalog").mockResolvedValue(mockCatalog);

    // 1. Initial render with empty watchlist -> no watchlist rail
    const { unmount } = render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeView category="all" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Trending One")).toBeDefined();
      expect(screen.getByText("Upcoming One")).toBeDefined();
    });

    expect(screen.queryByTestId("row-watchlist")).toBeNull();
    unmount();

    // 2. Add item to watchlist
    const defaultList = watchlistService.getWatchlists()[0];
    watchlistService.addItemToWatchlist(
      defaultList.id,
      mockCatalog.trending[0],
    );

    render(
      <MemoryRouter initialEntries={["/"]}>
        <HomeView category="all" />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("My Watchlist")).toBeDefined();
    });

    const watchlistRail = document.getElementById("row-watchlist");
    const trendingRail = document.getElementById("row-trending");
    const upcomingRail = document.getElementById("row-upcoming");

    expect(watchlistRail).toBeDefined();
    expect(trendingRail).toBeDefined();
    expect(upcomingRail).toBeDefined();

    // Verify ordering: trendingRail precedes watchlistRail, which precedes upcomingRail
    expect(
      trendingRail!.compareDocumentPosition(watchlistRail!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      watchlistRail!.compareDocumentPosition(upcomingRail!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("DetailsView has a functional Watchlist button to add and remove items", async () => {
    const mockDetail: MovieDetail = {
      id: 550,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      poster_path: "/fight.jpg",
      backdrop_path: "/fight_bg.jpg",
      vote_average: 8.4,
      runtime: 139,
      genres: [{ id: 18, name: "Drama" }],
    };

    vi.spyOn(tmdb, "movieDetails").mockResolvedValue(mockDetail);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <DetailsView type="movie" id={550} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeDefined();
    });

    const wlBtn = screen.getByText("Add to Watchlist").closest("button");
    expect(wlBtn).toBeDefined();
    expect(wlBtn?.getAttribute("data-focus-key")).toBe("DETAILS_WATCHLIST_BTN");

    // Click to add
    fireEvent.click(wlBtn!);

    await waitFor(() => {
      expect(screen.getByText("In Watchlist")).toBeDefined();
    });
    expect(watchlistService.isItemInAnyWatchlist(550)).toBe(true);

    // Click to remove
    fireEvent.click(wlBtn!);

    await waitFor(() => {
      expect(screen.getByText("Add to Watchlist")).toBeDefined();
    });
    expect(watchlistService.isItemInAnyWatchlist(550)).toBe(false);
  });

  it("DetailsView with multiple watchlists opens modal and closes on cancel", async () => {
    // Setup two watchlists
    watchlistService.createWatchlist("Second Watchlist");

    const mockDetail: MovieDetail = {
      id: 777,
      title: "Inception",
      overview: "A thief who steals corporate secrets...",
      poster_path: "/inception.jpg",
      backdrop_path: "/inception_bg.jpg",
      vote_average: 8.8,
      runtime: 148,
      genres: [{ id: 878, name: "Science Fiction" }],
    };

    vi.spyOn(tmdb, "movieDetails").mockResolvedValue(mockDetail);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });

    render(
      <MemoryRouter initialEntries={["/movie/777"]}>
        <DetailsView type="movie" id={777} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Inception")).toBeDefined();
    });

    const wlBtn = screen.getByText("Add to Watchlist").closest("button");
    expect(wlBtn).toBeDefined();

    // Open multi-watchlist modal
    await act(async () => {
      fireEvent.click(wlBtn!);
    });

    const modal = document.querySelector(".modal-backdrop");
    expect(modal).not.toBeNull();
    expect(screen.getByText("SELECT WATCHLIST")).toBeDefined();

    // Close via Close button
    const closeBtn = document.querySelector<HTMLButtonElement>(
      "[data-focus-key='WL_MODAL_CLOSE']",
    );
    expect(closeBtn).toBeDefined();
    await act(async () => {
      fireEvent.click(closeBtn!);
    });

    await waitFor(() => {
      expect(document.querySelector(".modal-backdrop")).toBeNull();
    });
  });

  it("renders buttons and cards with tv-focus-target for red focus outline integration", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/settings/content"]}>
        <SettingsView category="content" />
      </MemoryRouter>,
    );

    const favRow = screen.getByText("Favourite Cast & Crew").closest("button");
    expect(favRow).toBeDefined();
    expect(favRow?.classList.contains("tv-focus-target")).toBe(true);
    expect(favRow?.classList.contains("btn-option")).toBe(true);

    unmount();

    const { container: playbackContainer } = render(
      <MemoryRouter initialEntries={["/settings/playback"]}>
        <SettingsView category="playback" />
      </MemoryRouter>,
    );

    const autoplayRow = playbackContainer.querySelector(
      "[data-focus-key='SETTING_AUTOPLAY_TOGGLE']",
    );
    expect(autoplayRow?.classList.contains("tv-focus-target")).toBe(true);
    expect(autoplayRow?.classList.contains("btn-option")).toBe(true);
  });

  it("SettingsView manages Favorite Cast & Directors under Content & Discovery", async () => {
    // Populate favorite people
    const defaultList = favoritePeopleService.getLists()[0];
    favoritePeopleService.addPersonToList(defaultList.id, {
      id: 525,
      name: "Christopher Nolan",
      isDirector: true,
      profile_path: "/nolan.jpg",
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/settings/content"]}>
        <SettingsView category="content" />
      </MemoryRouter>,
    );

    expect(screen.getByText("Favourite Cast & Crew")).toBeDefined();
    expect(screen.getByText("1 Person")).toBeDefined();

    unmount();

    const { unmount: unmountFav } = render(
      <MemoryRouter initialEntries={["/settings/content/favorites"]}>
        <SettingsView category="content" subpage="favorites" />
      </MemoryRouter>,
    );

    expect(screen.getByText("FAVOURITE CAST & CREW")).toBeDefined();
    expect(screen.getByText("Christopher Nolan")).toBeDefined();
    expect(screen.getByText("DIRECTOR")).toBeDefined();
    // User navigates to person page to manage favorites; no dedicated inline remove button
    expect(screen.queryByText("Remove")).toBeNull();

    unmountFav();

    // Verify empty state when no people saved
    favoritePeopleService.removePersonFromList(defaultList.id, 525);

    render(
      <MemoryRouter initialEntries={["/settings/content/favorites"]}>
        <SettingsView category="content" subpage="favorites" />
      </MemoryRouter>,
    );

    expect(screen.getByText("No favorite cast or directors in this list yet.")).toBeDefined();
  });

  it("DetailsView displays ★ DIRECTOR and ★ FAVORITE badges for favorited people in Cast & Crew rail", async () => {
    const defaultList = favoritePeopleService.getLists()[0];
    favoritePeopleService.addPersonToList(defaultList.id, {
      id: 525,
      name: "Christopher Nolan",
      isDirector: true,
      profile_path: "/nolan.jpg",
    });
    favoritePeopleService.addPersonToList(defaultList.id, {
      id: 3895,
      name: "Christian Bale",
      role: "Bruce Wayne",
      profile_path: "/bale.jpg",
    });

    const mockDetail: MovieDetail = {
      id: 155,
      title: "The Dark Knight",
      overview: "Batman raises the stakes...",
      poster_path: "/darkknight.jpg",
      backdrop_path: "/darkknight_bg.jpg",
      vote_average: 9.0,
      runtime: 152,
      genres: [{ id: 28, name: "Action" }],
      credits: {
        cast: [
          {
            id: 3895,
            name: "Christian Bale",
            character: "Bruce Wayne",
            profile_path: "/bale.jpg",
          },
        ],
        crew: [
          {
            id: 525,
            name: "Christopher Nolan",
            job: "Director",
            department: "Directing",
            profile_path: "/nolan.jpg",
          },
        ],
      },
    };

    vi.spyOn(tmdb, "movieDetails").mockResolvedValue(mockDetail);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });

    render(
      <MemoryRouter initialEntries={["/movie/155"]}>
        <DetailsView type="movie" id={155} />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("The Dark Knight")).toBeDefined();
    });

    expect(screen.getByText("★ DIRECTOR")).toBeDefined();
    expect(screen.getByText("★ FAVORITE")).toBeDefined();
  });
});
