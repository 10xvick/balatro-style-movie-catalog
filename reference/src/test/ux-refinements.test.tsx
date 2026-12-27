import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { mediaExactDate, isItemReleased, isItemUpcoming, tmdb } from "../api/tmdb";
import { Navbar } from "../components/Navbar";
import { DetailsView } from "../views/DetailsView";
import { SearchView } from "../views/SearchView";

describe("UX Refinements & Bug Fixes", () => {
  it("mediaExactDate formats YYYY-MM-DD into readable date", () => {
    expect(mediaExactDate({ id: 1, release_date: "1999-10-15", overview: "", vote_average: 8.5, poster_path: null, backdrop_path: null })).toBe("Oct 15, 1999");
    expect(mediaExactDate({ id: 2, first_air_date: "2011-04-17", overview: "", vote_average: 9.0, poster_path: null, backdrop_path: null })).toBe("Apr 17, 2011");
  });

  it("isItemReleased correctly validates past or today releases vs future", () => {
    const pastItem = { id: 1, release_date: "2020-01-01", overview: "", vote_average: 7, poster_path: null, backdrop_path: null };
    const futureItem = { id: 2, release_date: "2099-12-31", overview: "", vote_average: 0, poster_path: null, backdrop_path: null };

    expect(isItemReleased(pastItem)).toBe(true);
    expect(isItemUpcoming(pastItem)).toBe(false);

    expect(isItemReleased(futureItem)).toBe(false);
    expect(isItemUpcoming(futureItem)).toBe(true);
  });

  it("Navbar renders Back button as a uniform tab button on non-catalog routes", () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Navbar currentRoute="/movie/550" />
      </MemoryRouter>
    );

    const backBtn = screen.getByText("Back").closest("button");
    expect(backBtn).toBeDefined();
    // Verify it shares the universal button class
    expect(backBtn?.className).toContain("btn");
    expect(backBtn?.className).toContain("btn-tab");
    // Verify brand title "CIVET" is hidden
    expect(screen.queryByText("CIVET")).toBeNull();
  });

  it("Navbar renders CIVET brand logo and tabs on catalog routes", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar currentRoute="/" />
      </MemoryRouter>
    );

    expect(screen.getByText("CIVET")).toBeDefined();
    expect(screen.getByText("Home")).toBeDefined();
    expect(screen.getByText("Movies")).toBeDefined();
    expect(screen.getByText("TV Shows")).toBeDefined();
    expect(screen.getByText("Search")).toBeDefined();
  });

  it("DetailsView displays exact date, director chip, and cast rail", async () => {
    vi.spyOn(tmdb, "movieDetails").mockResolvedValueOnce({
      id: 550,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      release_date: "1999-10-15",
      vote_average: 8.4,
      genres: [{ id: 18, name: "Drama" }],
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      credits: {
        cast: [
          { id: 819, name: "Edward Norton", character: "The Narrator", profile_path: "/edward.jpg" },
          { id: 287, name: "Brad Pitt", character: "Tyler Durden", profile_path: "/brad.jpg" },
        ],
        crew: [
          { id: 7467, name: "David Fincher", job: "Director", department: "Directing", profile_path: "/fincher.jpg" },
        ],
      },
    });

    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValueOnce({ results: [] });

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id" element={<DetailsView type="movie" />} />
        </Routes>
      </MemoryRouter>
    );

    // Exact release date
    expect(await screen.findByText("Oct 15, 1999")).toBeDefined();

    // Director in metadata and Cast & Crew rail
    const fincherElements = await screen.findAllByText("David Fincher");
    expect(fincherElements.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Directed by:")).toBeDefined();

    // Cast rail
    expect(await screen.findByText("Cast & Crew")).toBeDefined();
    expect(await screen.findByText("Edward Norton")).toBeDefined();
    expect(await screen.findByText("Brad Pitt")).toBeDefined();
  });

  it("SearchView executes search with big debounce (600ms) to prevent excessive requests", async () => {
    const searchSpy = vi.spyOn(tmdb, "searchMulti").mockResolvedValue({
      results: [
        { id: 99, title: "Debounced Result", overview: "", vote_average: 8, poster_path: "/res.jpg", backdrop_path: null },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/search"]}>
        <SearchView />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Search movies, TV shows, actors/i);
    fireEvent.change(input, { target: { value: "Nolan" } });

    // Immediately after typing, should NOT have called searchMulti yet
    expect(searchSpy).not.toHaveBeenCalled();

    // After debounce interval (600ms), searchMulti is executed
    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith("Nolan");
      expect(screen.getByText("Debounced Result")).toBeDefined();
    }, { timeout: 3000 });
  });

  it("SearchView renders a TV-accessible Clear button (SEARCH_CLEAR) to reset query", async () => {
    vi.spyOn(tmdb, "searchMulti").mockResolvedValue({
      results: [
        { id: 101, title: "Test Title", overview: "", vote_average: 8, poster_path: "/test.jpg", backdrop_path: null },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/search"]}>
        <SearchView />
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/Search movies, TV shows, actors/i) as HTMLInputElement;
    expect(screen.queryByRole("button", { name: "" })?.getAttribute("data-focus-key")).not.toBe("SEARCH_CLEAR");

    // Type query
    fireEvent.change(input, { target: { value: "Batman" } });

    // Focusable clear button must appear with key SEARCH_CLEAR
    const clearBtn = document.querySelector('[data-focus-key="SEARCH_CLEAR"]') as HTMLButtonElement;
    expect(clearBtn).toBeDefined();

    // Click clear button
    fireEvent.click(clearBtn);

    // Input must be cleared
    expect(input.value).toBe("");
  });

  it("Navbar allows clicking Movies and TV tabs without getting stuck", () => {
    const onNavigateSpy = vi.fn();
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar currentRoute="/" onNavigate={onNavigateSpy} />
      </MemoryRouter>
    );

    const moviesBtn = screen.getByText("Movies").closest("button")!;
    const tvBtn = screen.getByText("TV Shows").closest("button")!;
    const homeBtn = screen.getByText("Home").closest("button")!;

    fireEvent.click(moviesBtn);
    expect(onNavigateSpy).toHaveBeenCalledWith("#/movies");

    fireEvent.click(tvBtn);
    expect(onNavigateSpy).toHaveBeenCalledWith("#/tv");

    fireEvent.click(homeBtn);
    expect(onNavigateSpy).toHaveBeenCalledWith("#/home");
  });
});
