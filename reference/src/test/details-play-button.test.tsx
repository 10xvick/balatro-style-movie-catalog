import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll,
} from "vitest";
import {
  render,
  screen,
  act,
  fireEvent,
  waitFor,
} from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { init, setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { tmdb } from "../api/tmdb";
import { preferencesService } from "../services/preferencesService";
import {
  backgroundExtractor,
  type ExtractedStream,
} from "../services/backgroundExtractor";
import { historyService } from "../services/historyService";
import { DetailsView } from "../views/DetailsView";

beforeAll(() => {
  init({ debug: false });
});

describe("DetailsView Play Button & Background Extraction", () => {
  let startSpy: any;
  let stopSpy: any;
  let capturedOnStreamReady: ((stream: ExtractedStream) => void) | null = null;
  let capturedOnExhausted: (() => void) | null = null;

  beforeEach(() => {
    capturedOnStreamReady = null;
    capturedOnExhausted = null;

    vi.spyOn(tmdb, "movieDetails").mockResolvedValue({
      id: 550,
      title: "Fight Club",
      overview: "An insomniac office worker...",
      vote_average: 8.4,
      poster_path: null,
      backdrop_path: null,
      genres: [{ id: 18, name: "Drama" }],
      runtime: 139,
      release_date: "1999-10-15",
    });

    vi.spyOn(tmdb, "tvDetails").mockResolvedValue({
      id: 1399,
      name: "Game of Thrones",
      overview: "Seven noble families fight for control...",
      vote_average: 8.4,
      poster_path: null,
      backdrop_path: null,
      genres: [{ id: 18, name: "Drama" }],
      number_of_seasons: 8,
      first_air_date: "2011-04-17",
      seasons: [
        {
          id: 1,
          season_number: 1,
          name: "Season 1",
          episode_count: 10,
          overview: "",
          poster_path: null,
          air_date: "2011-04-17",
        },
      ],
    });

    vi.spyOn(tmdb, "tvSeason").mockResolvedValue({
      episodes: [
        {
          id: 101,
          name: "Winter Is Coming",
          episode_number: 1,
          air_date: "2011-04-17",
          still_path: null,
          overview: "",
          season_number: 1,
          runtime: 60,
        },
      ],
    } as any);

    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({
      results: [],
    });

    startSpy = vi
      .spyOn(backgroundExtractor, "start")
      .mockImplementation(
        (_id, _type, _season, _episode, onStreamReady, onExhausted) => {
          capturedOnStreamReady = onStreamReady;
          capturedOnExhausted = onExhausted || null;
        },
      );

    stopSpy = vi
      .spyOn(backgroundExtractor, "stop")
      .mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete (window as any).CivetBridge;
  });

  it("mounts DetailsView and starts background extraction in Loading state", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    // Before release data is fetched, extraction must NOT have started
    expect(startSpy).not.toHaveBeenCalled();

    // Wait for title details to load and verify release
    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    // Verify backgroundExtractor.start is called once release data is fetched and identified as released
    expect(startSpy).toHaveBeenCalledWith(
      550,
      "movie",
      1,
      1,
      expect.any(Function),
      expect.any(Function),
    );

    // Check Play button exists
    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).toBeInTheDocument();
    expect(playBtn?.textContent).toContain("Loading");
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" ||
        (playBtn as HTMLButtonElement).disabled,
    ).toBe(true);

    // Contains spinner icon
    expect(playBtn?.querySelector(".loading-spinner")).toBeInTheDocument();
  });

  it("transitions to Play state when stream is ready and acquires focus", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn?.textContent).toContain("Loading");

    // Simulate stream ready callback from backgroundExtractor
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/hls/master.m3u8",
        serverName: "EmbedBandit",
        title: "Fight Club",
      });
    });

    // Button should now say Play, be enabled, have primary variant
    expect(playBtn?.textContent).toContain("Play");
    expect(playBtn).not.toBeDisabled();
    expect(playBtn?.classList.contains("btn-primary")).toBe(true);
    expect(playBtn?.querySelector("svg.fill-current")).toBeInTheDocument();

    // Verify focus acquired on DETAILS_PLAY_BTN
    await waitFor(() => {
      expect(playBtn?.classList.contains("focused")).toBe(true);
    });
  });

  it("does not steal focus from another control when more streams arrive", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("Fight Club")).toBeInTheDocument(),
    );
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/first.m3u8",
        serverName: "EmbedBandit",
      });
    });
    await waitFor(() =>
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true),
    );

    await act(async () => {
      await setFocus("DETAILS_WATCHLIST_BTN");
    });
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/second.m3u8",
        serverName: "CineSrc",
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 80));
    expect(
      document
        .querySelector('[data-focus-key="DETAILS_WATCHLIST_BTN"]')
        ?.classList.contains("focused"),
    ).toBe(true);
    expect(
      document
        .querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')
        ?.classList.contains("focused"),
    ).toBe(false);
  });

  it("rejects subtitle tracks and never activates Play button on subtitle URLs", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" ||
        (playBtn as HTMLButtonElement).disabled,
    ).toBe(true);

    // Emitting a .vtt subtitle stream MUST NOT activate Play button
    act(() => {
      capturedOnStreamReady?.({
        url: "https://img.animecurx.tech/tvshows/a501a4fe639f7568dc15/subtitles_english/00000.vtt",
        serverName: "VidRift",
        trackType: "subtitle",
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" ||
        (playBtn as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(playBtn?.textContent).toContain("Loading");

    // Even if trackType was omitted or set to video, isSubtitleUrl must reject it
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/subs/english.srt",
        serverName: "VidRift",
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" ||
        (playBtn as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(playBtn?.textContent).toContain("Loading");
  });

  it("keeps focus on user-selected control when initial stream becomes ready", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true),
    );

    // User navigates away to DETAILS_WATCHLIST_BTN BEFORE stream finishes extracting
    act(() => {
      setFocus("DETAILS_WATCHLIST_BTN");
    });
    await waitFor(() => {
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_WATCHLIST_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true);
    });

    // Background extraction completes and first stream becomes ready
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/stream.m3u8",
        serverName: "EmbedBandit",
      });
    });

    await new Promise((resolve) => setTimeout(resolve, 80));

    // Focus must NOT be stolen back to DETAILS_PLAY_BTN
    expect(
      document
        .querySelector('[data-focus-key="DETAILS_WATCHLIST_BTN"]')
        ?.classList.contains("focused"),
    ).toBe(true);
    expect(
      document
        .querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')
        ?.classList.contains("focused"),
    ).toBe(false);
  });

  it("transitions to No Stream state when all servers exhaust", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn?.textContent).toContain("Loading");

    // Simulate all servers exhausted
    act(() => {
      capturedOnExhausted?.();
    });

    expect(playBtn?.textContent).toContain("No Stream");
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" ||
        (playBtn as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("calls CivetBridge.playStream when play button clicked with bridge available", async () => {
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
    };

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    // Signal stream ready
    act(() => {
      capturedOnStreamReady?.({
        url: "https://stream.server.org/live.m3u8",
        serverName: "EmbedBandit",
        headers: { Referer: "https://embedbandit.com" },
      });
    });

    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).not.toBeNull();

    const stopSpy = vi.spyOn(backgroundExtractor, "stop");

    act(() => {
      fireEvent.click(playBtn!);
    });

    expect(bridgePlayStream).toHaveBeenCalledWith(
      "https://stream.server.org/live.m3u8",
      "Fight Club",
      JSON.stringify({ Referer: "https://embedbandit.com" }),
      JSON.stringify([]),
      "EmbedBandit",
      JSON.stringify([]),
    );
    expect(stopSpy).not.toHaveBeenCalled();
  });

  it("passes only unique fallback video servers in fallbackList to CivetBridge, excluding duplicate variants and subtitles", async () => {
    const bridgePlayStream = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
    };

    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([
      {
        serverName: "VidFast",
        url: "https://vidfast.com/master.m3u8",
        trackType: "video",
      },
      {
        serverName: "ServerAlpha",
        url: "https://alpha.com/video.m3u8",
        trackType: "video",
      },
      {
        serverName: "ServerBeta",
        url: "https://beta.com/video.m3u8",
        trackType: "video",
      },
    ]);

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    act(() => {
      capturedOnStreamReady?.({
        url: "https://vidfast.com/master.m3u8",
        serverName: "VidFast",
        trackType: "video",
      });
    });

    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).not.toBeNull();

    act(() => {
      fireEvent.click(playBtn!);
    });

    expect(bridgePlayStream).toHaveBeenCalledTimes(1);
    const args = bridgePlayStream.mock.calls[0];
    expect(args[0]).toBe("https://vidfast.com/master.m3u8");
    expect(args[4]).toBe("VidFast");

    const fallbackList = JSON.parse(args[3]);
    expect(fallbackList).toHaveLength(2);
    expect(fallbackList.map((f: any) => f.serverName)).toEqual([
      "ServerAlpha",
      "ServerBeta",
    ]);
  });

  it("falls back to handlePlayServer / onPlayServer when CivetBridge is absent", async () => {
    const onPlayServer = vi.fn();

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route
            path="/movie/:id"
            element={<DetailsView onPlayServer={onPlayServer} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    act(() => {
      capturedOnStreamReady?.({
        url: "https://stream.server.org/video.mp4",
        serverName: "CineSrc",
      });
    });

    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).not.toBeNull();

    act(() => {
      fireEvent.click(playBtn!);
    });

    expect(onPlayServer).toHaveBeenCalledWith("CineSrc", 1, 1);
    expect(stopSpy).toHaveBeenCalled();
  });

  it("stops background extraction on unmount", async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    unmount();
    expect(stopSpy).toHaveBeenCalled();
  });

  it("opens and closes the Servers dialog without losing focus restoration", async () => {
    preferencesService.setEnableManualServerSelection(true);
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    // Make stream ready so play button is focused
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/stream.m3u8",
        serverName: "EmbedBandit",
      });
    });

    await waitFor(() => {
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true);
    });

    // Focus DETAILS_SERVERS_BTN to test dialog open/close focus restoration
    act(() => {
      setFocus("DETAILS_SERVERS_BTN");
    });

    await waitFor(() => {
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_SERVERS_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true);
    });

    act(() => {
      fireEvent.click(
        document.querySelector('[data-focus-key="DETAILS_SERVERS_BTN"]')!,
      );
    });
    expect(
      await screen.findByRole("dialog", { name: "SERVERS" }),
    ).toBeInTheDocument();
    expect(
      document.querySelector('[data-focus-key="SERVER_DIALOG_DIRECT_0"]'),
    ).toBeInTheDocument();

    act(() => {
      fireEvent.click(
        document.querySelector('[data-focus-key="SERVER_DIALOG_CLOSE"]')!,
      );
    });
    await waitFor(() =>
      expect(
        document
          .querySelector('[data-focus-key="DETAILS_SERVERS_BTN"]')
          ?.classList.contains("focused"),
      ).toBe(true),
    );
  });

  it("updates selected episode banner when selecting an episode card without immediately navigating", async () => {
    vi.spyOn(tmdb, "tvSeason").mockResolvedValue({
      episodes: [
        {
          id: 101,
          name: "Winter Is Coming",
          episode_number: 1,
          air_date: "2011-04-17",
          still_path: null,
          overview: "",
          season_number: 1,
          runtime: 60,
        },
        {
          id: 102,
          name: "The Kingsroad",
          episode_number: 2,
          air_date: "2011-04-24",
          still_path: null,
          overview: "",
          season_number: 1,
          runtime: 60,
        },
      ],
    } as any);

    render(
      <MemoryRouter initialEntries={["/tv/1399"]}>
        <Routes>
          <Route path="/tv/:id" element={<DetailsView />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Check that selected episode banner is rendered for TV show
    await waitFor(() => {
      const banner = document.querySelector(
        '[data-testid="selected-episode-banner"]',
      );
      expect(banner).not.toBeNull();
      expect(banner?.textContent).toContain("Season 1, Episode 1");
    });

    // Find Episode 2 card button and click it
    await waitFor(() => {
      const ep2Card = document.querySelector(
        '[data-focus-key="EPISODE_CARD_102"]',
      );
      expect(ep2Card).not.toBeNull();
    });

    const ep2Card = document.querySelector(
      '[data-focus-key="EPISODE_CARD_102"]',
    )!;
    act(() => {
      fireEvent.click(ep2Card);
    });

    // Banner should update to Season 1, Episode 2
    await waitFor(() => {
      const banner = document.querySelector(
        '[data-testid="selected-episode-banner"]',
      );
      expect(banner?.textContent).toContain("Season 1, Episode 2");
      expect(banner?.textContent).toContain("The Kingsroad");
    });

    // backgroundExtractor.start should have been called for episode 2
    expect(startSpy).toHaveBeenCalledWith(
      1399,
      "tv",
      1,
      2,
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("renders seasons as title tiles (cards) using MediaRow primitive with safe gutter", async () => {
    vi.spyOn(tmdb, "tvDetails").mockResolvedValue({
      id: 1399,
      name: "Game of Thrones",
      overview: "Seven noble families fight for control...",
      vote_average: 8.4,
      poster_path: "/got.jpg",
      backdrop_path: null,
      genres: [{ id: 18, name: "Drama" }],
      number_of_seasons: 2,
      first_air_date: "2011-04-17",
      seasons: [
        {
          id: 1,
          season_number: 1,
          name: "Season 1",
          episode_count: 10,
          overview: "",
          poster_path: "/s1.jpg",
          air_date: "2011-04-17",
        },
        {
          id: 2,
          season_number: 2,
          name: "Season 2",
          episode_count: 10,
          overview: "",
          poster_path: "/s2.jpg",
          air_date: "2012-04-01",
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/tv/1399"]}>
        <Routes>
          <Route path="/tv/:id" element={<DetailsView />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    // Verify season cards are present as poster cards
    await waitFor(() => {
      const s1Card = document.querySelector('[data-focus-key="SEASON_CARD_1"]');
      const s2Card = document.querySelector('[data-focus-key="SEASON_CARD_2"]');
      expect(s1Card).not.toBeNull();
      expect(s2Card).not.toBeNull();
      expect(s1Card?.classList.contains("card-poster")).toBe(true);
      expect(s1Card?.textContent).toContain("Season 1");
      expect(s1Card?.textContent).toContain("10 Episodes");
      // Season 1 is active by default
      expect(s1Card?.textContent).toContain("ACTIVE");
    });

    // Verify row primitive safe gutter is present (row-safe-gutter)
    const seasonsRail = document.querySelector("#rail-seasons");
    expect(seasonsRail?.classList.contains("row-safe-gutter")).toBe(true);

    // Verify episode cards are also rendered as poster cards matching title row
    const ep1Card = document.querySelector('[data-focus-key="EPISODE_CARD_101"]');
    expect(ep1Card).not.toBeNull();
    expect(ep1Card?.classList.contains("card-poster")).toBe(true);

    // Verify rails container is NOT wrapped in safe-zone
    const railsContainer = document.querySelector(".details-rails-container");
    expect(railsContainer?.parentElement?.classList.contains("safe-zone")).toBe(
      false,
    );

    // Click Season 2 card
    const s2Card = document.querySelector('[data-focus-key="SEASON_CARD_2"]')!;
    act(() => {
      fireEvent.click(s2Card);
    });

    // Season 2 should now have ACTIVE badge
    await waitFor(() => {
      expect(s2Card.textContent).toContain("ACTIVE");
    });
  });

  it("displays stream count badge next to play button reflecting available streams as they are extracted", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("Fight Club")).toBeInTheDocument(),
    );

    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).toBeInTheDocument();
    // Before stream ready: badge is absent
    expect(playBtn?.querySelector(".btn-badge")).toBeNull();

    // Mock backgroundExtractor.getVideoSources
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([
      { serverName: "EmbedBandit", url: "https://example.com/stream1.m3u8" } as any,
    ]);

    // First stream extracted
    act(() => {
      capturedOnStreamReady?.({
        url: "https://example.com/stream1.m3u8",
        serverName: "EmbedBandit",
        title: "Fight Club",
      });
    });

    // Badge should show 1
    await waitFor(() => {
      expect(playBtn?.querySelector(".btn-badge")?.textContent).toBe("1");
    });

    // Second stream extracted
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([
      { serverName: "EmbedBandit", url: "https://example.com/stream1.m3u8" } as any,
      { serverName: "Videasy.xyz", url: "https://example.com/stream2.m3u8" } as any,
    ]);

    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:streamReady", {
          detail: {
            url: "https://example.com/stream2.m3u8",
            serverName: "Videasy.xyz",
          },
        }),
      );
    });

    // Badge updates to 2
    await waitFor(() => {
      expect(playBtn?.querySelector(".btn-badge")?.textContent).toBe("2");
    });
  });

  it("restores last watched TV episode from history and passes resume time 2 minutes early to bridge", async () => {
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 2,
      episode: 3,
      playbackPosition: 900, // 15 mins
    });

    const bridgePlayStream = vi.fn();
    const bridgeSetStart = vi.fn();
    (window as any).CivetBridge = {
      playStreamWithTracks: bridgePlayStream,
      setPlaybackStartPosition: bridgeSetStart,
    };

    render(
      <MemoryRouter initialEntries={["/tv/1399"]}>
        <Routes>
          <Route path="/tv/:id" element={<DetailsView />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Game of Thrones")).toBeInTheDocument();
    });

    // Signal stream ready
    act(() => {
      capturedOnStreamReady?.({
        url: "https://stream.server.org/live.m3u8",
        serverName: "EmbedBandit",
        headers: {},
      });
    });

    let playBtn: HTMLButtonElement | null = null;
    await waitFor(() => {
      playBtn = document.querySelector<HTMLButtonElement>(
        '[data-focus-key="DETAILS_PLAY_BTN"]',
      );
      expect(playBtn).not.toBeNull();
      expect(playBtn?.disabled).toBe(false);
    });

    act(() => {
      fireEvent.click(playBtn!);
    });

    await waitFor(() => {
      // 900 - 3s buffer = 897 seconds
      expect(bridgeSetStart).toHaveBeenCalledWith(897);
      expect(bridgePlayStream).toHaveBeenCalledWith(
        "https://stream.server.org/live.m3u8",
        "Game of Thrones - S2E3",
        JSON.stringify({}),
        JSON.stringify([]),
        "EmbedBandit",
        JSON.stringify([]),
        897,
      );
    }, { timeout: 4000 });
  });

  it("switches label to Play and enables button whenever videoStreamsCount is truthy", async () => {
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([
      { url: "https://example.com/stream.m3u8", serverName: "Server1" },
    ]);

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).not.toBeNull();

    // Since videoStreamsCount > 0, button must be enabled and say "Play"
    expect(playBtn).not.toBeDisabled();
    expect(playBtn?.textContent).toContain("Play");
  });

  it("switches label to No Stream and disables button when videoStreamsCount is 0 and extraction exhausted", async () => {
    vi.spyOn(backgroundExtractor, "getVideoSources").mockReturnValue([]);

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
      expect(startSpy).toHaveBeenCalled();
    });

    // Simulate extraction exhaustion with 0 streams
    act(() => {
      capturedOnExhausted?.();
    });

    const playBtn = document.querySelector<HTMLButtonElement>(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).not.toBeNull();
    expect(
      playBtn?.getAttribute("aria-disabled") === "true" || playBtn?.disabled,
    ).toBe(true);
    expect(playBtn?.textContent).toContain("No Stream");
  });

  it("renders ONLY Add to Watchlist button for unreleased movies (no Play or Servers buttons) and halts extraction", async () => {
    // Mock an upcoming/unreleased movie (release date in future)
    vi.spyOn(tmdb, "movieDetails").mockResolvedValue({
      id: 99999,
      title: "Avatar 5",
      overview: "Future sci-fi sequel.",
      poster_path: "/avatar5.jpg",
      backdrop_path: "/avatar5_back.jpg",
      release_date: "2031-12-19",
      vote_average: 0,
      runtime: 180,
      genres: [{ id: 878, name: "Science Fiction" }],
    } as any);

    render(
      <MemoryRouter initialEntries={["/movie/99999"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    // Wait for title details to load
    await waitFor(() => {
      expect(screen.getByText("Avatar 5")).toBeInTheDocument();
    });

    // Verify Add to Watchlist button exists
    const watchlistBtn = document.querySelector(
      '[data-focus-key="DETAILS_WATCHLIST_BTN"]',
    );
    expect(watchlistBtn).toBeInTheDocument();
    expect(watchlistBtn?.textContent).toContain("Add to Watchlist");

    // Strictly assert NO Play button exists
    const playBtn = document.querySelector(
      '[data-focus-key="DETAILS_PLAY_BTN"]',
    );
    expect(playBtn).toBeNull();

    // Strictly assert NO Servers button exists
    const serversBtn = document.querySelector(
      '[data-focus-key="DETAILS_SERVERS_BTN"]',
    );
    expect(serversBtn).toBeNull();

    // Verify background extractor NEVER started for unreleased movie
    expect(startSpy).not.toHaveBeenCalled();
  });

  it("renders ONLY Add to Watchlist button for unreleased TV shows with future premier dates", async () => {
    vi.spyOn(tmdb, "tvDetails").mockResolvedValue({
      id: 88888,
      name: "Stranger Things Season 5",
      overview: "The final adventure.",
      poster_path: "/st5.jpg",
      backdrop_path: "/st5_back.jpg",
      first_air_date: "2030-01-01",
      vote_average: 0,
      number_of_seasons: 1,
      seasons: [],
    } as any);

    render(
      <MemoryRouter initialEntries={["/tv/88888/s1/e1"]}>
        <Routes>
          <Route path="/tv/:id/:season/:episode" element={<DetailsView type="tv" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Stranger Things Season 5")).toBeInTheDocument();
    });

    // Verify Add to Watchlist button exists
    const watchlistBtn = document.querySelector(
      '[data-focus-key="DETAILS_WATCHLIST_BTN"]',
    );
    expect(watchlistBtn).toBeInTheDocument();

    // Verify NO Play button and NO Servers button
    expect(document.querySelector('[data-focus-key="DETAILS_PLAY_BTN"]')).toBeNull();
    expect(document.querySelector('[data-focus-key="DETAILS_SERVERS_BTN"]')).toBeNull();

    // Verify background extractor NEVER started for unreleased TV show
    expect(startSpy).not.toHaveBeenCalled();
  });
});
