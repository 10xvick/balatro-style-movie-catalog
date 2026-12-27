import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";
import { render, screen, act, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { init } from "@noriginmedia/norigin-spatial-navigation";
import { tmdb } from "../api/tmdb";
import { backgroundExtractor, type ExtractedStream } from "../services/backgroundExtractor";
import { historyService } from "../services/historyService";
import { DetailsView } from "../views/DetailsView";
import { PlayerView } from "../views/PlayerView";

beforeAll(() => {
  init({ debug: false });
});

describe("AutoNext Episode & Route Synchronization", () => {
  let capturedOnStreamReady: ((stream: ExtractedStream) => void) | null = null;
  let capturedOnExhausted: (() => void) | null = null;
  let startSpy: any;

  beforeEach(() => {
    capturedOnStreamReady = null;
    capturedOnExhausted = null;

    vi.spyOn(tmdb, "tvDetails").mockResolvedValue({
      id: 1399,
      name: "Game of Thrones",
      overview: "Seven noble families fight for control of the mythical land of Westeros.",
      vote_average: 8.4,
      poster_path: "/got.jpg",
      backdrop_path: "/got_backdrop.jpg",
      number_of_seasons: 2,
      number_of_episodes: 20,
      seasons: [
        {
          id: 101,
          name: "Season 1",
          season_number: 1,
          episode_count: 2,
          poster_path: null,
          overview: "",
          air_date: "2011-04-17",
        },
        {
          id: 102,
          name: "Season 2",
          season_number: 2,
          episode_count: 2,
          poster_path: null,
          overview: "",
          air_date: "2012-04-01",
        },
      ],
    } as any);

    vi.spyOn(tmdb, "tvSeason").mockImplementation(async (_id: number, s: number) => {
      return {
        episodes: [
          {
            id: s * 10 + 1,
            name: `S${s}E1`,
            overview: "",
            episode_number: 1,
            season_number: s,
            still_path: null,
            runtime: 60,
            air_date: null,
          },
          {
            id: s * 10 + 2,
            name: `S${s}E2`,
            overview: "",
            episode_number: 2,
            season_number: s,
            still_path: null,
            runtime: 60,
            air_date: null,
          },
        ],
      };
    });

    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({
      results: [],
    });

    startSpy = vi
      .spyOn(backgroundExtractor, "start")
      .mockImplementation(
        (
          _id: number,
          _type: "movie" | "tv",
          _season?: number,
          _episode?: number,
          onStreamReady?: (stream: ExtractedStream) => void,
          onExhausted?: () => void,
          _options?: any,
        ) => {
          capturedOnStreamReady = onStreamReady || null;
          capturedOnExhausted = onExhausted || null;
        }
      );

    vi.spyOn(backgroundExtractor, "stop").mockImplementation(() => {});
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([]);
    vi.spyOn(backgroundExtractor, "getSubtitles").mockReturnValue([]);

    localStorage.clear();
  });

  afterEach(() => {
    delete (window as any).CivetBridge;
    vi.restoreAllMocks();
  });

  function RouteObserver({ onChange }: { onChange: (path: string) => void }) {
    const loc = useLocation();
    onChange(loc.pathname);
    return null;
  }

  it("advances from S1E1 to S1E2 on playbackEnded and automatically plays next episode", async () => {
    let currentPath = "";
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Currently extracting S1E1
    await waitFor(() => {
      expect(startSpy).toHaveBeenCalledWith(
        1399,
        "tv",
        1,
        1,
        expect.any(Function),
        expect.any(Function)
      );
    });

    // Provide stream for S1E1
    act(() => {
      capturedOnStreamReady?.({
        url: "https://stream.server.org/s1e1.m3u8",
        serverName: "ServerAlpha",
        headers: {},
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Play")).toBeInTheDocument();
    });

    // User clicks Play for S1E1
    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]'
    );
    expect(playBtn).not.toBeNull();
    act(() => {
      fireEvent.click(playBtn!);
    });

    expect(bridgePlayStream).toHaveBeenCalledTimes(1);
    expect(bridgePlayStream).toHaveBeenCalledWith(
      "https://stream.server.org/s1e1.m3u8",
      "Game of Thrones - S1E1",
      expect.any(String),
      expect.any(String),
      "ServerAlpha",
      expect.any(String),
    );

    // Simulate ExoPlayer playback ending naturally (STATE_ENDED)
    act(() => {
      window.dispatchEvent(new CustomEvent("civettv:playbackEnded"));
    });

    // Route should advance to S1E2
    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2");
    });

    // Background extraction should start for S1E2 with retained server
    expect(startSpy).toHaveBeenLastCalledWith(
      1399,
      "tv",
      1,
      2,
      expect.any(Function),
      expect.any(Function),
      expect.objectContaining({ preferredServer: "ServerAlpha" })
    );

    // As soon as the retained stream for S1E2 is ready, it should automatically play without pressing Play!
    act(() => {
      capturedOnStreamReady?.({
        url: "https://stream.server.org/s1e2.m3u8",
        serverName: "ServerAlpha",
        headers: {},
      });
    });

    await waitFor(() => {
      expect(bridgePlayStream).toHaveBeenCalledTimes(2);
      expect(bridgePlayStream).toHaveBeenLastCalledWith(
        "https://stream.server.org/s1e2.m3u8",
        "Game of Thrones - S1E2",
        expect.any(String),
        expect.any(String),
        "ServerAlpha",
        expect.any(String),
      );
    });
  });

  it("advances from last episode of Season 1 (S1E2) to Season 2 Episode 1 (S2E1)", async () => {
    let currentPath = "";
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e2"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Simulate S1E2 playback ended
    act(() => {
      window.dispatchEvent(new CustomEvent("civettv:playbackEnded"));
    });

    // Advances over season boundary to S2E1
    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s2/e1");
    });

    expect(startSpy).toHaveBeenLastCalledWith(
      1399,
      "tv",
      2,
      1,
      expect.any(Function),
      expect.any(Function)
    );
  });

  it("does not advance beyond series finale (S2E2)", async () => {
    let currentPath = "";
    (window as any).CivetBridge = {
      playStreamWithTracks: vi.fn(),
      setPlaybackStartPosition: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399/s2/e2"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Simulate series finale ending
    act(() => {
      window.dispatchEvent(new CustomEvent("civettv:playbackEnded"));
    });

    // Should stay on S2E2
    expect(currentPath).toBe("/tv/1399/s2/e2");
  });

  it("PlayerView advances route on playbackEnded", async () => {
    let currentPath = "";
    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1/player/VidSrc"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id/:season/:episode/player/:serverName" element={<PlayerView type="tv" />} />
          <Route path="/tv/:id/:season/:episode/player" element={<PlayerView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    // Simulate playback ended
    await act(async () => {
      window.dispatchEvent(new CustomEvent("civettv:playbackEnded"));
    });

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2/player/VidSrc");
    });
  });

  it("synchronizes route URL when selecting season and episode cards on rails", async () => {
    let currentPath = "";
    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Click Season 2 card
    const season2Card = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="SEASON_CARD_102"]'
    );
    expect(season2Card).not.toBeNull();
    act(() => {
      fireEvent.click(season2Card!);
    });

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s2/e1");
    });

    // Wait for Season 2 episodes to render and click Episode 2
    await waitFor(() => {
      expect(screen.getByText("Season 2 Episodes")).toBeInTheDocument();
    });
    const ep2Card = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="EPISODE_CARD_22"]'
    );
    expect(ep2Card).not.toBeNull();
    act(() => {
      fireEvent.click(ep2Card!);
    });

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s2/e2");
    });
  });

  it("automatically populates route URL with /s1/e1 when opening a TV show without route parameters", async () => {
    let currentPath = "";

    render(
      <MemoryRouter initialEntries={["/tv/1399"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e1");
    });
  });

  it("automatically restores history season and episode in route URL when opening previously watched show", async () => {
    let currentPath = "";

    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      poster_path: "/got.jpg",
      vote_average: 8.4,
      season: 2,
      episode: 2,
    });

    render(
      <MemoryRouter initialEntries={["/tv/1399"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s2/e2");
    });
  });

  it("does not leak selected episode from one TV show to another when selecting a new title", async () => {
    let currentPath = "";

    // Show B details
    vi.spyOn(tmdb, "tvDetails").mockImplementation(async (id: number) => {
      if (id === 87083) {
        return {
          id: 87083,
          name: "Raising Dion",
          overview: "A widowed mom sets out to solve the mystery surrounding her son's superpowers.",
          vote_average: 7.6,
          poster_path: "/dion.jpg",
          backdrop_path: "/dion_backdrop.jpg",
          number_of_seasons: 1,
          number_of_episodes: 9,
          genres: [],
          seasons: [
            {
              id: 201,
              name: "Season 1",
              season_number: 1,
              episode_count: 9,
              poster_path: null,
              overview: "",
              air_date: "2019-10-04",
            },
          ],
        } as any;
      }
      return {
        id: 1399,
        name: "Game of Thrones",
        overview: "Seven noble families fight for control of the mythical land of Westeros.",
        vote_average: 8.4,
        poster_path: "/got.jpg",
        backdrop_path: "/got_backdrop.jpg",
        number_of_seasons: 2,
        number_of_episodes: 20,
        genres: [],
        seasons: [
          {
            id: 101,
            name: "Season 1",
            season_number: 1,
            episode_count: 2,
            poster_path: null,
            overview: "",
            air_date: "2011-04-17",
          },
        ],
      } as any;
    });

    vi.spyOn(tmdb, "getSimilarMovies").mockImplementation(async (id: number) => {
      if (id === 1399) {
        return {
          page: 1,
          total_pages: 1,
          total_results: 1,
          results: [
            {
              id: 87083,
              media_type: "tv" as const,
              title: "Raising Dion",
              name: "Raising Dion",
              poster_path: "/dion.jpg",
              backdrop_path: "/dion_backdrop.jpg",
              vote_average: 7.6,
              overview: "",
            },
          ],
        } as any;
      }
      return { page: 1, total_pages: 1, total_results: 0, results: [] } as any;
    });

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e2"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
      const banner = document.querySelector('[data-testid="selected-episode-banner"]');
      expect(banner?.textContent).toContain("Season 1, Episode 2");
    });

    // Find Raising Dion in similar row and click it
    await waitFor(() => {
      const dionCard = document.querySelector<HTMLButtonElement>(
        '[data-focus-key="SIMILAR_CARD_87083"]'
      );
      expect(dionCard).not.toBeNull();
    });

    const dionCard = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="SIMILAR_CARD_87083"]'
    )!;

    act(() => {
      fireEvent.click(dionCard);
    });

    // Raising Dion must be opened at Season 1, Episode 1 — NOT Episode 2!
    await waitFor(() => {
      expect(currentPath).toBe("/tv/87083/s1/e1");
      expect(screen.getByText("Raising Dion")).toBeInTheDocument();
      const banner = document.querySelector('[data-testid="selected-episode-banner"]');
      expect(banner?.textContent).toContain("Season 1, Episode 1");
    });
  });

  it("autoplays next episode prioritizing the exact server the previous episode ended with", async () => {
    let currentPath = "";
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Simulate S1E1 ending with detail indicating it was playing on MegaCloud
    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:playbackEnded", {
          detail: { serverName: "MegaCloud" },
        })
      );
    });

    // Route advances to S1E2
    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2");
    });

    // Extraction for S1E2 should specify preferredServer: "MegaCloud"
    expect(startSpy).toHaveBeenLastCalledWith(
      1399,
      "tv",
      1,
      2,
      expect.any(Function),
      expect.any(Function),
      { preferredServer: "MegaCloud" }
    );

    // When MegaCloud stream arrives, it immediately triggers playback with MegaCloud
    act(() => {
      capturedOnStreamReady!({
        url: "https://stream.megacloud.example/s1e2.m3u8",
        serverName: "MegaCloud",
        trackType: "video",
      });
    });

    expect(bridgePlayStream).toHaveBeenCalledWith(
      "https://stream.megacloud.example/s1e2.m3u8",
      "Game of Thrones - S1E2",
      expect.any(String),
      expect.any(String),
      "MegaCloud",
      expect.any(String)
    );
  });

  it("waits for preferred server when a different server extracts earlier, and plays preferred server once available", async () => {
    let currentPath = "";
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: vi.fn(),
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Episode 1 ends on ServerBeta
    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:playbackEnded", {
          detail: { serverName: "ServerBeta" },
        })
      );
    });

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2");
    });

    // An alternative server (ServerAlpha) finishes extracting first
    act(() => {
      capturedOnStreamReady!({
        url: "https://alpha.example/video.m3u8",
        serverName: "ServerAlpha",
        trackType: "video",
      });
    });

    // Auto-next should NOT immediately play ServerAlpha because ServerBeta is preferred!
    expect(bridgePlayStream).not.toHaveBeenCalled();

    // Now ServerBeta finishes extracting
    act(() => {
      capturedOnStreamReady!({
        url: "https://beta.example/video.m3u8",
        serverName: "ServerBeta",
        trackType: "video",
      });
    });

    // Now it plays ServerBeta!
    expect(bridgePlayStream).toHaveBeenCalledTimes(1);
    expect(bridgePlayStream).toHaveBeenCalledWith(
      "https://beta.example/video.m3u8",
      "Game of Thrones - S1E2",
      expect.any(String),
      expect.any(String),
      "ServerBeta",
      expect.any(String)
    );
  });

  it("falls back to alternative extracted server if preferred server extraction exhausts", async () => {
    let currentPath = "";
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: vi.fn(),
    };

    const sources = [
      {
        url: "https://alpha.example/fallback.m3u8",
        serverName: "ServerAlpha",
        trackType: "video" as const,
      },
    ];
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue(sources as any);

    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id" element={<DetailsView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Ended on ServerUnavailable
    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:playbackEnded", {
          detail: { serverName: "ServerUnavailable" },
        })
      );
    });

    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2");
    });

    // ServerAlpha arrives first
    act(() => {
      capturedOnStreamReady!(sources[0]);
    });

    // Hasn't played yet because ServerUnavailable was preferred
    expect(bridgePlayStream).not.toHaveBeenCalled();

    // Now extraction exhausts without finding ServerUnavailable
    act(() => {
      capturedOnExhausted!();
    });

    // Falls back and plays ServerAlpha
    expect(bridgePlayStream).toHaveBeenCalledTimes(1);
    expect(bridgePlayStream).toHaveBeenCalledWith(
      "https://alpha.example/fallback.m3u8",
      "Game of Thrones - S1E2",
      expect.any(String),
      expect.any(String),
      "ServerAlpha",
      expect.any(String)
    );
  });

  it("navigates to DetailsView and does not auto-play when next episode is unreleased", async () => {
    vi.spyOn(tmdb, "tvSeason").mockImplementation(async (_id: number, s: number) => {
      return {
        episodes: [
          {
            id: s * 10 + 1,
            name: `S${s}E1`,
            overview: "",
            episode_number: 1,
            season_number: s,
            still_path: null,
            runtime: 60,
            air_date: "2011-04-17",
          },
          {
            id: s * 10 + 2,
            name: `S${s}E2`,
            overview: "",
            episode_number: 2,
            season_number: s,
            still_path: null,
            runtime: 60,
            air_date: "2035-01-01", // Future / unreleased episode
          },
        ],
      };
    });

    let currentPath = "";
    render(
      <MemoryRouter initialEntries={["/tv/1399/s1/e1/player/ServerAlpha"]}>
        <RouteObserver onChange={(p) => (currentPath = p)} />
        <Routes>
          <Route path="/tv/:id/:season/:episode/player/:serverName" element={<PlayerView type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>
    );

    // Simulate playback ended
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent("civettv:playbackEnded", {
          detail: { serverName: "ServerAlpha" },
        })
      );
    });

    // Should navigate to DetailsView for the unreleased episode, NOT PlayerView
    await waitFor(() => {
      expect(currentPath).toBe("/tv/1399/s1/e2");
    });

    // In DetailsView, verify only Watchlist button is shown, NO Play button
    await waitFor(() => {
      expect(document.querySelector('[data-focus-key="DETAILS_WATCHLIST_BTN"]')).toBeInTheDocument();
      expect(document.querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')).toBeNull();
      expect(document.querySelector('[data-focus-key="DETAILS_SERVERS_BTN"]')).toBeNull();
    });
  });
});
