import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { tmdb, type PersonDetail, type PersonCredits } from "../api/tmdb";
import { PersonView } from "../views/PersonView";
import { ExploreView } from "../views/ExploreView";
import { HomeView } from "../views/HomeView";
import { favoritePeopleService } from "../services/favoritePeopleService";

describe("PersonView and ExploreView Person Section", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const mockPerson: PersonDetail = {
    id: 525,
    name: "Christopher Nolan",
    biography: "Christopher Nolan is a British and American filmmaker known for complex storytelling...",
    birthday: "1970-07-30",
    deathday: null,
    place_of_birth: "London, England, UK",
    profile_path: "/nolan.jpg",
    known_for_department: "Directing",
  };

  const mockCredits: PersonCredits = {
    cast: [
      {
        id: 29751,
        title: "Batman Unmasked",
        vote_count: 50,
        vote_average: 7.2,
        poster_path: "/batman_unmasked.jpg",
        backdrop_path: null,
        overview: "Doc about Batman",
      },
    ],
    crew: [
      {
        id: 157336,
        title: "Interstellar",
        job: "Director",
        department: "Directing",
        vote_count: 32000,
        vote_average: 8.4,
        poster_path: "/interstellar.jpg",
        backdrop_path: "/interstellar_bg.jpg",
        overview: "A team of explorers...",
        release_date: "2014-11-05",
      },
      {
        id: 27205,
        title: "Inception",
        job: "Director",
        department: "Directing",
        vote_count: 35000,
        vote_average: 8.4,
        poster_path: "/inception.jpg",
        backdrop_path: "/inception_bg.jpg",
        overview: "Dream thief...",
        release_date: "2010-07-15",
      },
    ],
  };

  it("PersonView renders poster, bio for plot, and Add to Favorites button without Play or Watchlist buttons", async () => {
    vi.spyOn(tmdb, "personDetails").mockResolvedValueOnce(mockPerson);
    vi.spyOn(tmdb, "personCredits").mockResolvedValueOnce(mockCredits);

    render(
      <MemoryRouter initialEntries={["/person/525"]}>
        <Routes>
          <Route path="/person/:id" element={<PersonView />} />
        </Routes>
      </MemoryRouter>,
    );

    // Verify name
    expect(await screen.findByText("Christopher Nolan")).toBeDefined();

    // Verify bio in place of plot
    expect(
      screen.getByText(
        "Christopher Nolan is a British and American filmmaker known for complex storytelling...",
      ),
    ).toBeDefined();

    // Verify metadata
    expect(screen.getByText("Directing")).toBeDefined();
    expect(screen.getByText("1970-07-30")).toBeDefined();
    expect(screen.getByText("London, England, UK")).toBeDefined();

    // Verify Add to Favorites button exists
    const favBtn = screen.getByText("Add to Favorites").closest("button");
    expect(favBtn).toBeDefined();

    // Verify Play, Add to Watchlist, Servers buttons DO NOT exist
    expect(screen.queryByText("Play")).toBeNull();
    expect(screen.queryByText("Add to Watchlist")).toBeNull();
    expect(screen.queryByText("Servers")).toBeNull();

    // Toggle favorite button to add
    await act(async () => {
      fireEvent.click(favBtn!);
    });

    expect(screen.getByText("Remove from Favorites")).toBeDefined();
    expect(favoritePeopleService.isPersonInAnyList(525)).toBe(true);

    // Toggle favorite button again to remove
    await act(async () => {
      fireEvent.click(screen.getByText("Remove from Favorites"));
    });

    expect(screen.getByText("Add to Favorites")).toBeDefined();
    expect(favoritePeopleService.isPersonInAnyList(525)).toBe(false);
  });

  it("PersonView renders Known For rail with titles and + Explore All button", async () => {
    vi.spyOn(tmdb, "personDetails").mockResolvedValueOnce(mockPerson);
    vi.spyOn(tmdb, "personCredits").mockResolvedValueOnce(mockCredits);

    render(
      <MemoryRouter initialEntries={["/person/525"]}>
        <Routes>
          <Route path="/person/:id" element={<PersonView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Known For")).toBeDefined();
    expect(screen.getByText("Inception")).toBeDefined();
    expect(screen.getByText("Interstellar")).toBeDefined();

    // Verify card subtitles render both role name and release date
    expect(screen.getByText("Director • Jul 15, 2010")).toBeDefined();
    expect(screen.getByText("Director • Nov 5, 2014")).toBeDefined();

    // Explore All + button is rendered at the end of the rail
    expect(screen.getByText("Explore All")).toBeDefined();
    expect(screen.getByText("More Known For")).toBeDefined();
  });

  it("ExploreView with section=person renders Person Filmography filters and paginated results with role and release date", async () => {
    vi.spyOn(tmdb, "getPersonExplorer").mockResolvedValueOnce({
      results: [
        {
          id: 157336,
          title: "Interstellar",
          overview: "",
          vote_average: 8.4,
          poster_path: "/interstellar.jpg",
          backdrop_path: null,
          media_type: "movie",
          release_date: "2014-11-05",
          job: "Director",
        },
        {
          id: 27205,
          title: "Inception",
          overview: "",
          vote_average: 8.4,
          poster_path: "/inception.jpg",
          backdrop_path: null,
          media_type: "movie",
          release_date: "2010-07-15",
          job: "Director",
        },
      ],
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=person&personId=525&personName=Christopher%20Nolan"]}>
        <Routes>
          <Route path="/explore" element={<ExploreView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("CHRISTOPHER NOLAN'S COMPLETE FILMOGRAPHY")).toBeDefined();
    expect(screen.getByText("Interstellar")).toBeDefined();
    expect(screen.getByText("Inception")).toBeDefined();

    // Verify cards display both role name and release date
    expect(screen.getByText("Director • Nov 5, 2014")).toBeDefined();
    expect(screen.getByText("Director • Jul 15, 2010")).toBeDefined();

    // Verify native select filter labels
    expect(screen.getByText("Type")).toBeDefined();
    expect(screen.getByText("Year")).toBeDefined();
    expect(screen.getByText("Sort")).toBeDefined();
    expect(screen.getByText("Page")).toBeDefined();
  });

  it("tmdb.getFavoritePeopleTitles aggregates credits, deduplicates, filters, and sorts new to old", async () => {
    vi.spyOn(tmdb, "personCredits").mockImplementation(async (id: number) => {
      if (id === 1) {
        return {
          cast: [
            { id: 101, title: "Older Title", release_date: "2020-01-01", poster_path: "/older.jpg", media_type: "movie", overview: "", vote_average: 7.0, backdrop_path: null },
            { id: 102, title: "Newer Title", release_date: "2024-05-10", poster_path: "/newer.jpg", media_type: "movie", overview: "", vote_average: 7.5, backdrop_path: null },
          ],
          crew: [],
        };
      }
      return {
        cast: [
          { id: 102, title: "Newer Title Duplicate", release_date: "2024-05-10", poster_path: "/newer.jpg", media_type: "movie", overview: "", vote_average: 7.5, backdrop_path: null },
          { id: 103, title: "Brand New Title", release_date: "2026-02-15", poster_path: "/brand_new.jpg", media_type: "movie", overview: "", vote_average: 8.0, backdrop_path: null },
        ],
        crew: [],
      };
    });

    const results = await tmdb.getFavoritePeopleTitles([1, 2], "movie");
    expect(results.length).toBe(3);
    // Verified new to old: 2026 -> 2024 -> 2020
    expect(results[0].title).toBe("Brand New Title");
    expect(results[1].title).toBe("Newer Title");
    expect(results[2].title).toBe("Older Title");
  });

  it("HomeView renders 'From Favorite Cast & Directors' titles rail when favorite people exist", async () => {
    favoritePeopleService.addPersonToList("default", {
      id: 525,
      name: "Christopher Nolan",
    });

    vi.spyOn(tmdb, "getCatalog").mockResolvedValue({
      heroMovie: null,
      trending: [],
      upcoming: [],
      trendingTitle: "Trending",
      upcomingTitle: "Upcoming",
    });

    vi.spyOn(tmdb, "getFavoritePeopleTitles").mockResolvedValue([
      {
        id: 157336,
        title: "Interstellar",
        release_date: "2014-11-05",
        poster_path: "/interstellar.jpg",
        media_type: "movie",
        vote_average: 8.4,
        overview: "",
        backdrop_path: null,
      },
      {
        id: 27205,
        title: "Inception",
        release_date: "2010-07-15",
        poster_path: "/inception.jpg",
        media_type: "movie",
        vote_average: 8.4,
        overview: "",
        backdrop_path: null,
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<HomeView category="all" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("From Favorite Cast & Directors")).toBeDefined();
    expect(screen.getByText("Interstellar")).toBeDefined();
    expect(screen.getByText("Inception")).toBeDefined();
  });

  it("ExploreView with section=favorites renders Favorite Cast & Directors catalog and filters", async () => {
    favoritePeopleService.addPersonToList("default", {
      id: 525,
      name: "Christopher Nolan",
    });

    vi.spyOn(tmdb, "getFavoritePeopleExplorer").mockResolvedValueOnce({
      results: [
        {
          id: 157336,
          title: "Interstellar",
          overview: "",
          vote_average: 8.4,
          poster_path: "/interstellar.jpg",
          backdrop_path: null,
          media_type: "movie",
          release_date: "2014-11-05",
        },
        {
          id: 27205,
          title: "Inception",
          overview: "",
          vote_average: 8.4,
          poster_path: "/inception.jpg",
          backdrop_path: null,
          media_type: "movie",
          release_date: "2010-07-15",
        },
      ],
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=favorites&category=all"]}>
        <Routes>
          <Route path="/explore" element={<ExploreView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("FROM FAVORITE CAST & DIRECTORS")).toBeDefined();
    expect(screen.getByText("Interstellar")).toBeDefined();
    expect(screen.getByText("Inception")).toBeDefined();
    expect(screen.getByText("Type")).toBeDefined();
    expect(screen.getByText("Year")).toBeDefined();
    expect(screen.getByText("Sort")).toBeDefined();
    expect(screen.getByText("Page")).toBeDefined();
  });

  it("tmdb.getPersonExplorer excludes non-authorial crew and includes cast and authorial roles", async () => {
    vi.spyOn(tmdb, "personDetails").mockResolvedValueOnce({
      id: 19292,
      name: "Adam Sandler",
      profile_path: "/sandler.jpg",
      known_for_department: "Acting",
    });

    vi.spyOn(tmdb, "personCredits").mockResolvedValueOnce({
      cast: [
        {
          id: 473033,
          title: "Uncut Gems",
          character: "Howard Ratner",
          poster_path: "/uncutgems.jpg",
          media_type: "movie",
          release_date: "2019-12-25",
          vote_average: 7.4,
          overview: "",
          backdrop_path: null,
        },
        {
          id: 9614,
          title: "Happy Gilmore",
          character: "Happy Gilmore",
          poster_path: "/happygilmore.jpg",
          media_type: "movie",
          release_date: "1996-02-16",
          vote_average: 6.9,
          overview: "",
          backdrop_path: null,
        },
      ],
      crew: [
        {
          id: 11000,
          title: "Billy Madison",
          job: "Screenplay",
          department: "Writing",
          poster_path: "/billymadison.jpg",
          media_type: "movie",
          release_date: "1995-02-10",
          vote_average: 6.8,
          overview: "",
          backdrop_path: null,
        },
        {
          id: 1317070,
          title: "Marty Supreme",
          job: "Special Thanks",
          department: "Crew",
          poster_path: "/martysupreme.jpg",
          media_type: "movie",
          release_date: "2025-12-25",
          vote_average: 0,
          overview: "",
          backdrop_path: null,
        },
        {
          id: 99999,
          title: "Unrelated Indie",
          job: "Extreme Gratitude",
          department: "Crew",
          poster_path: "/indie.jpg",
          media_type: "movie",
          release_date: "2024-01-01",
          vote_average: 0,
          overview: "",
          backdrop_path: null,
        },
      ],
    });

    const explorer = await tmdb.getPersonExplorer(19292, "all", 1, 20);
    const titles = explorer.results.map((r) => r.title);

    // Cast and authorial writing roles are included
    expect(titles).toContain("Uncut Gems");
    expect(titles).toContain("Happy Gilmore");
    expect(titles).toContain("Billy Madison");

    // Non-authorial crew roles (Special Thanks / Extreme Gratitude) are strictly excluded
    expect(titles).not.toContain("Marty Supreme");
    expect(titles).not.toContain("Unrelated Indie");
  });

  it("ExploreView preserves page from URL searchParams without resetting to page 1 on mount", async () => {
    const explorerSpy = vi.spyOn(tmdb, "getPersonExplorer").mockResolvedValue({
      results: [
        {
          id: 888,
          title: "Page 10 Title",
          overview: "",
          vote_average: 7.5,
          poster_path: "/p10.jpg",
          backdrop_path: null,
          media_type: "movie",
          release_date: "2020-01-01",
        },
      ],
      totalPages: 15,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=person&personId=19292&personName=Adam%20Sandler&page=10"]}>
        <Routes>
          <Route path="/explore" element={<ExploreView />} />
        </Routes>
      </MemoryRouter>,
    );

    // Verify explorer request requested page 10 and not page 1
    await waitFor(() => {
      expect(explorerSpy).toHaveBeenCalledWith(
        19292,
        "all",
        10,
        expect.any(Number),
        expect.any(String),
        "all",
      );
    });

    expect(await screen.findByText("Page 10 Title")).toBeDefined();
    expect(screen.getByText("10 of 15")).toBeDefined();
  });

  it("displays both role name and release date on actor title cards in PersonView and ExploreView", async () => {
    vi.spyOn(tmdb, "personDetails").mockResolvedValueOnce({
      id: 19292,
      name: "Adam Sandler",
      profile_path: "/sandler.jpg",
      known_for_department: "Acting",
    });

    vi.spyOn(tmdb, "personCredits").mockResolvedValueOnce({
      cast: [
        {
          id: 473033,
          title: "Uncut Gems",
          character: "Howard Ratner",
          poster_path: "/uncutgems.jpg",
          media_type: "movie",
          release_date: "2019-12-25",
          vote_average: 7.4,
          overview: "",
          backdrop_path: null,
          vote_count: 5000,
        },
      ],
      crew: [],
    });

    // 1. Verify in PersonView Known For rail
    const { unmount } = render(
      <MemoryRouter initialEntries={["/person/19292"]}>
        <Routes>
          <Route path="/person/:id" element={<PersonView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Uncut Gems")).toBeDefined();
    expect(screen.getByText("Howard Ratner • Dec 25, 2019")).toBeDefined();
    unmount();

    // 2. Verify in ExploreView complete filmography
    vi.spyOn(tmdb, "getPersonExplorer").mockResolvedValueOnce({
      results: [
        {
          id: 473033,
          title: "Uncut Gems",
          character: "Howard Ratner",
          poster_path: "/uncutgems.jpg",
          media_type: "movie",
          release_date: "2019-12-25",
          vote_average: 7.4,
          overview: "",
          backdrop_path: null,
        },
      ],
      totalPages: 1,
    });

    render(
      <MemoryRouter initialEntries={["/explore?section=person&personId=19292&personName=Adam%20Sandler"]}>
        <Routes>
          <Route path="/explore" element={<ExploreView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Uncut Gems")).toBeDefined();
    expect(screen.getByText("Howard Ratner • Dec 25, 2019")).toBeDefined();
  });
});
