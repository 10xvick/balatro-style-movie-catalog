import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  beforeEach,
  afterEach,
} from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
} from "@testing-library/react";
import { App } from "../App";
import { HeroBanner } from "../components/HeroBanner";
import { PlayerView } from "../views/PlayerView";
import { tmdb } from "../api/tmdb";
import { backgroundExtractor } from "../services/backgroundExtractor";
import { preferencesService } from "../services/preferencesService";

const mockMovie = {
  id: 550,
  title: "Fight Club",
  overview: "An insomniac office worker...",
  vote_average: 8.4,
  poster_path: "/poster.jpg",
  backdrop_path: "/backdrop.jpg",
  genres: [{ id: 18, name: "Drama" }],
};

beforeAll(() => {
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.spyOn(tmdb, "movieDetails").mockResolvedValue(mockMovie as any);
  vi.spyOn(tmdb, "tvDetails").mockResolvedValue({
    id: 1399,
    name: "Game of Thrones",
    overview: "Winter is coming",
    vote_average: 8.5,
    poster_path: "/tv_poster.jpg",
    backdrop_path: "/tv_backdrop.jpg",
    genres: [],
  } as any);
  vi.spyOn(tmdb, "tvSeason").mockResolvedValue({ episodes: [] } as any);
  vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });
  vi.spyOn(tmdb, "trendingMovies").mockResolvedValue({
    results: [mockMovie] as any,
  });
  vi.spyOn(tmdb, "popularMovies").mockResolvedValue({ results: [] });
  vi.spyOn(tmdb, "topRatedMovies").mockResolvedValue({ results: [] });
  vi.spyOn(tmdb, "popularTV").mockResolvedValue({ results: [] });
  vi.spyOn(tmdb, "upcomingMovies").mockResolvedValue({ results: [] });
});

beforeEach(() => {
  preferencesService.setEnableManualServerSelection(true);
  backgroundExtractor.stop();
  window.location.hash = "#/";
});

afterEach(() => {
  backgroundExtractor.stop();
});

describe("Verification of Requirements", { timeout: 15000 }, () => {
  it("Requirement 1: 'Play' button exists on HeroBanner", () => {
    const onDetails = vi.fn();
    render(<HeroBanner movie={mockMovie as any} onDetails={onDetails} />);

    const playBtn = screen.getByRole("button", { name: /play/i });
    expect(playBtn).toBeDefined();

    fireEvent.click(playBtn);
    expect(onDetails).toHaveBeenCalledWith(mockMovie);
  });

  it("Requirement 5: No on-screen Back button in PlayerView", async () => {
    const { HashRouter } = await import("react-router-dom");
    const { container } = render(
      <HashRouter>
        <PlayerView id={550} type="movie" serverName="VidSrc.mov" />
      </HashRouter>,
    );

    // Assert no button with text/aria "Back" exists in PlayerView
    expect(screen.queryByRole("button", { name: /back/i })).toBeNull();
    // Verify iframe is mounted
    expect(container.querySelector("iframe")).not.toBeNull();
  });

  it("routes through movie details and server selection, then handles real Escape back events", async () => {
    window.location.hash = "#/home";
    const { unmount } = render(<App />);

    // Initially at Home
    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/home");
    });

    // 1. Navigate to Movie Details #/movie/550
    act(() => {
      window.location.hash = "#/movie/550";
    });

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/movie/550");
      expect(screen.getByText("Fight Club")).toBeDefined();
    });

    // Open the server picker and choose a source through the real UI.
    fireEvent.click(screen.getByRole("button", { name: "Servers" }));
    expect(
      await screen.findByRole("dialog", { name: "SERVERS" }),
    ).toBeDefined();
    fireEvent.click(await screen.findByText("VidSrc.mov"));

    await waitFor(() => {
      expect(window.location.hash).toBe("#/movie/550/player/VidSrc.mov");
      expect(document.querySelector("iframe")).not.toBeNull();
    });

    // Escape is handled by SpatialProvider/PlayerView, not by directly invoking the bridge.
    act(() => {
      fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    });

    // Should return to Details
    await waitFor(() => {
      expect(window.location.hash).toBe("#/movie/550");
      expect(screen.getByText("Fight Club")).toBeDefined();
    });

    act(() => {
      fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    });

    // Should return to Home
    await waitFor(() => {
      expect(window.location.hash).toBe("#/home");
    });

    unmount();
  });

  it("returns from a direct movie player link with Android Back", async () => {
    // Direct link to player
    window.location.hash = "#/movie/550/player/VidSrc.mov";
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/movie/550/player/VidSrc.mov");
    });

    // Back from player
    act(() => {
      fireEvent.keyDown(window, { keyCode: 4 });
    });

    // Should return to Details #/movie/550
    await waitFor(() => {
      expect(window.location.hash).toBe("#/movie/550");
    });

    // Back from details
    act(() => {
      fireEvent.keyDown(window, { keyCode: 4 });
    });

    // Should return to Home #/home
    await waitFor(() => {
      expect(window.location.hash).toBe("#/home");
    });

    unmount();
  });

  it("browser Back from Player returns to Details with a valid focus target", async () => {
    window.location.hash = "#/movie/550";
    const { unmount } = render(<App />);

    await screen.findByText("Fight Club");
    act(() => {
      window.location.hash = "#/movie/550/player/VidSrc.mov";
    });
    await waitFor(() =>
      expect(window.location.hash).toBe("#/movie/550/player/VidSrc.mov"),
    );

    act(() => {
      window.history.back();
    });

    await waitFor(() => {
      expect(window.location.hash).toBe("#/movie/550");
      expect(screen.getByText("Fight Club")).toBeDefined();
      expect([
        "DETAILS_PLAY_BTN",
        "DETAILS_SERVERS_BTN",
        "DETAILS_WATCHLIST_BTN",
      ]).toContain((window as any).getCurrentFocusKey());
    });

    unmount();
  });

  it("handles Android Back from a nested TV episode player", async () => {
    // Direct link to TV player
    window.location.hash = "#/tv/1399/s1/e2/player/VidSrc.mov";
    const { unmount } = render(<App />);

    await waitFor(() => {
      expect((window as any).currentRoute).toBe(
        "/tv/1399/s1/e2/player/VidSrc.mov",
      );
    });

    // Back from TV player
    act(() => {
      fireEvent.keyDown(window, { keyCode: 4 });
    });

    // Should return to TV Details #/tv/1399/s1/e2
    await waitFor(() => {
      expect(window.location.hash).toBe("#/tv/1399/s1/e2");
    });

    unmount();
  });
});
