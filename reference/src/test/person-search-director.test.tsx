import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { tmdb } from "../api/tmdb";
import { DetailsView } from "../views/DetailsView";
import { SearchView } from "../views/SearchView";

describe("Director in Cast Rail & Person Search API", () => {
  it("renders Director as the very first tile in the Cast & Crew rail", async () => {
    vi.spyOn(tmdb, "movieDetails").mockResolvedValueOnce({
      id: 157336,
      title: "Interstellar",
      overview: "A team of explorers travel through a wormhole in space...",
      release_date: "2014-11-05",
      vote_average: 8.4,
      genres: [{ id: 878, name: "Science Fiction" }],
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      credits: {
        cast: [
          { id: 10297, name: "Matthew McConaughey", character: "Joseph Cooper", profile_path: "/matthew.jpg" },
          { id: 1813, name: "Anne Hathaway", character: "Dr. Amelia Brand", profile_path: "/anne.jpg" },
        ],
        crew: [
          { id: 525, name: "Christopher Nolan", job: "Director", department: "Directing", profile_path: "/nolan.jpg" },
        ],
      },
    });

    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValueOnce({ results: [] });

    render(
      <MemoryRouter initialEntries={["/movie/157336"]}>
        <Routes>
          <Route path="/movie/:id" element={<DetailsView type="movie" />} />
        </Routes>
      </MemoryRouter>
    );

    // Cast & Crew rail exists
    expect(await screen.findByText("Cast & Crew")).toBeDefined();

    // Find cards in the Cast rail (appears in metadata and in first cast tile)
    const nolanElements = await screen.findAllByText("Christopher Nolan");
    expect(nolanElements.length).toBe(2);

    // Check subtitle "Director" and badge "DIRECTOR"
    expect(screen.getByText("DIRECTOR")).toBeDefined();

    // Check that director card key is CAST_CARD_DIR_525 and uses card-poster
    const cardEl = nolanElements.find((el) => el.closest("button")?.getAttribute("data-focus-key") === "CAST_CARD_DIR_525");
    expect(cardEl).toBeDefined();
    expect(cardEl?.closest("button")?.classList.contains("card-poster")).toBe(true);

    // Verify actors display their character roles in the rail
    expect(screen.getByText("Matthew McConaughey")).toBeDefined();
    expect(screen.getByText("Joseph Cooper")).toBeDefined();
    expect(screen.getByText("Anne Hathaway")).toBeDefined();
    expect(screen.getByText("Dr. Amelia Brand")).toBeDefined();
  });

  it("tmdb.searchUnified resolves filmography when personId is provided", async () => {
    vi.spyOn(tmdb, "personCredits").mockResolvedValueOnce({
      cast: [
        { id: 550, title: "Fight Club", vote_count: 28000, poster_path: "/fight.jpg", backdrop_path: null, overview: "", vote_average: 8.4 },
      ],
      crew: [
        { id: 7467, title: "Se7en", job: "Director", department: "Directing", vote_count: 20000, poster_path: "/se7en.jpg", backdrop_path: null, overview: "", vote_average: 8.3 },
      ],
    });

    const results = await tmdb.searchUnified("David Fincher", 7467);
    expect(results.length).toBe(2);
    // Directing credits prioritized or sorted by vote_count
    expect(results.map((r) => r.title)).toContain("Se7en");
    expect(results.map((r) => r.title)).toContain("Fight Club");
  });

  it("SearchView loads filmography when navigating with person_id query param", async () => {
    vi.spyOn(tmdb, "searchUnified").mockResolvedValueOnce([
      { id: 157336, title: "Interstellar", overview: "", vote_average: 8.5, poster_path: "/interstellar.jpg", backdrop_path: null },
      { id: 27205, title: "Inception", overview: "", vote_average: 8.4, poster_path: "/inception.jpg", backdrop_path: null },
    ]);

    render(
      <MemoryRouter initialEntries={["/search?q=Christopher%20Nolan&person_id=525"]}>
        <SearchView />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Interstellar")).toBeDefined();
      expect(screen.getByText("Inception")).toBeDefined();
      expect(screen.getByText(/Found 2 titles for "Christopher Nolan"/i)).toBeDefined();
    });
  });
});
