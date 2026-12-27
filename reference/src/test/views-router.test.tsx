import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { init } from "@noriginmedia/norigin-spatial-navigation";
import { tmdb } from "../api/tmdb";
import { preferencesService } from "../services/preferencesService";
import { PlayerView } from "../views/PlayerView";
import { SearchView } from "../views/SearchView";
import { Navbar } from "../components/Navbar";
import { backgroundExtractor } from "../services/backgroundExtractor";

beforeAll(() => {
  init({ debug: false });
  vi.spyOn(tmdb, "movieDetails").mockResolvedValue({
    id: 550,
    title: "Fight Club",
    overview: "An insomniac office worker...",
    vote_average: 8.4,
    poster_path: null,
    backdrop_path: null,
    genres: [],
  });
  vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({
    results: [],
  });
});

function LocationDisplay() {
  const location = useLocation();
  return (
    <div data-testid="location-display">
      {location.pathname}
      {location.search}
    </div>
  );
}

describe("Views & Navbar React Router Hooks Integration", () => {
  it("PlayerView reads route params from useParams and pops history on Back", async () => {
    render(
      <MemoryRouter initialEntries={["/home", "/player/movie/999/VidFast"]}>
        <LocationDisplay />
        <Routes>
          <Route path="/home" element={<div>Home Screen</div>} />
          <Route
            path="/player/:mediaType/:id/:serverName"
            element={<PlayerView />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("location-display").textContent).toBe(
      "/player/movie/999/VidFast",
    );
    expect(screen.getByText("VidFast")).toBeDefined();

    // Trigger TV back / Escape key
    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });

    await waitFor(() => {
      expect(screen.getByTestId("location-display").textContent).toBe("/home");
      expect(screen.getByText("Home Screen")).toBeDefined();
    });
  });

  it("PlayerView handles TV show route params with season and episode", async () => {
    render(
      <MemoryRouter initialEntries={["/player/tv/101/s2/e5/VidFast"]}>
        <Routes>
          <Route
            path="/player/tv/:id/:season/:episode/:serverName"
            element={<PlayerView />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByText("VidFast")).toBeDefined();
    expect(screen.getByText("(S2 E5)")).toBeDefined();
  });

  it("SearchView initializes query from useSearchParams", async () => {
    render(
      <MemoryRouter initialEntries={["/search?q=Inception"]}>
        <Routes>
          <Route path="/search" element={<SearchView />} />
        </Routes>
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText(
      "Search movies, TV shows, actors...",
    ) as HTMLInputElement;
    expect(input.value).toBe("Inception");
  });

  it("Navbar navigates cleanly using useNavigate hook", async () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <LocationDisplay />
        <Navbar />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("location-display").textContent).toBe("/");

    // Click Search tab in Navbar
    const searchBtn = screen.getByText("Search");
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(screen.getByTestId("location-display").textContent).toBe(
        "/search",
      );
    });

    // Click Home tab in Navbar
    const homeBtn = screen.getByText("Home");
    fireEvent.click(homeBtn);

    await waitFor(() => {
      expect(screen.getByTestId("location-display").textContent).toBe("/home");
    });
  });

  it("DetailsView routes to the selected server from its Servers dialog", async () => {
    preferencesService.setEnableManualServerSelection(true);
    const { DetailsView } = await import("../views/DetailsView");

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <LocationDisplay />
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
          <Route
            path="/movie/:id/player/:serverName"
            element={<div>Player View</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Fight Club");
    fireEvent.click(screen.getByText("Servers"));

    const serverBtn = await screen.findByText("VidSrc.mov");
    expect(serverBtn).toBeDefined();

    fireEvent.click(serverBtn);

    await waitFor(() => {
      expect(screen.getByTestId("location-display").textContent).toContain(
        "/movie/550/player/VidSrc.mov",
      );
      expect(screen.getByText("Player View")).toBeDefined();
    });
  });

  it("DetailsView pops route stack on Back button press", async () => {
    const { DetailsView } = await import("../views/DetailsView");

    render(
      <MemoryRouter initialEntries={["/prev", "/details/movie/550"]}>
        <LocationDisplay />
        <Routes>
          <Route path="/prev" element={<div>Previous Page</div>} />
          <Route path="/details/:mediaType/:id" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    const backBtn = await screen.findByRole("button", { name: /back/i });
    fireEvent.click(backBtn);

    await waitFor(() => {
      expect(screen.getByTestId("location-display").textContent).toBe("/prev");
      expect(screen.getByText("Previous Page")).toBeDefined();
    });
  });

  it("PlayerView calls backgroundExtractor.stop() on mount", async () => {
    const stopSpy = vi.spyOn(backgroundExtractor, "stop");
    render(
      <MemoryRouter initialEntries={["/player/movie/999/VidFast"]}>
        <Routes>
          <Route
            path="/player/:mediaType/:id/:serverName"
            element={<PlayerView />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(stopSpy).toHaveBeenCalled();
  });
});
