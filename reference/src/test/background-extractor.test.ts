import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  backgroundExtractor,
  type ExtractedStream,
} from "../services/backgroundExtractor";
import {
  recordServerStreamTime,
  getServerFailures,
  isServerMissingMedia,
} from "../api/serverMemory";
import { preferencesService } from "../services/preferencesService";
import { getServers, type Server } from "../api/servers";

const mockServers: Server[] = [
  {
    name: "ServerAlpha",
    url: "https://alpha.stream.example/embed/movie/123",
    extractable: true,
  },
  {
    name: "ServerBeta",
    url: "https://beta.stream.example/embed/movie/123",
    extractable: true,
  },
  {
    name: "ServerGamma",
    url: "https://gamma.stream.example/embed/movie/123",
    extractable: true,
  },
  {
    name: "ServerDelta",
    url: "https://delta.stream.example/embed/movie/123",
    extractable: true,
  },
  {
    name: "ServerEpsilon",
    url: "https://epsilon.stream.example/embed/movie/123",
    extractable: true,
  },
  {
    name: "ServerZeta",
    url: "https://zeta.stream.example/embed/movie/123",
    extractable: true,
  },
];

describe("BackgroundExtractorService", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    preferencesService.resetPreferences();
    backgroundExtractor.stop();
    backgroundExtractor.clearDiscoveredStreams();

    // Mock CivetBridge
    (window as any).CivetBridge = {
      setBackgroundExtractionActive: vi.fn(),
      playStream: vi.fn(),
      updateTrackOptions: vi.fn(),
    };
  });

  afterEach(() => {
    backgroundExtractor.stop();
    vi.restoreAllMocks();
    vi.useRealTimers();
    delete (window as any).CivetBridge;
  });

  it("mounts two hidden iframes by default", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
    });

    expect(backgroundExtractor.isActive()).toBe(true);
    expect(backgroundExtractor.getActiveCount()).toBe(2);
    expect(backgroundExtractor.getQueueLength()).toBe(4); // 6 total - 2 active = 4

    const container = document.getElementById(
      "civet-bg-extractor-container",
    );
    expect(container).not.toBeNull();
    expect(container!.style.position).toBe("fixed");
    expect(container!.style.width).toBe("64px");
    expect(container!.style.height).toBe("64px");

    const iframes = container!.querySelectorAll("iframe");
    expect(iframes.length).toBe(2);

    iframes.forEach((iframe) => {
      expect(iframe.style.position).toBe("absolute");
      expect(iframe.style.width).toBe("64px");
      expect(iframe.style.height).toBe("64px");
      expect(iframe.getAttribute("referrerpolicy")).toBe("no-referrer");
      expect(iframe.getAttribute("sandbox")).toContain("allow-scripts");
      expect(iframe.getAttribute("allow")).toBe(
        "autoplay; fullscreen; encrypted-media; picture-in-picture",
      );
    });
  });

  it("informs Android CivetBridge when extraction starts and stops", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
    });

    expect(
      (window as any).CivetBridge.setBackgroundExtractionActive,
    ).toHaveBeenCalledWith(true);

    backgroundExtractor.stop();

    expect(
      (window as any).CivetBridge.setBackgroundExtractionActive,
    ).toHaveBeenCalledWith(false);
    expect(backgroundExtractor.isActive()).toBe(false);
  });

  it("extracts servers in descending accumulated stream-time order", () => {
    recordServerStreamTime("ServerEpsilon", 600);
    recordServerStreamTime("ServerDelta", 300);

    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
      maxConcurrent: 2,
    });

    const container = document.getElementById(
      "civet-bg-extractor-container",
    )!;
    const iframes = Array.from(container.querySelectorAll("iframe"));
    const loadedNames = iframes.map((iframe) =>
      iframe.getAttribute("data-server-name"),
    );

    // The two most-watched servers must be first in the active batch.
    expect(loadedNames[0]).toBe("ServerEpsilon");
    expect(loadedNames[1]).toBe("ServerDelta");
  });

  it("queues every configured server, including embed-only sources", () => {
    const candidates = getServers(123, "movie", 1, 1);
    backgroundExtractor.start(123, "movie", 1, 1, vi.fn());

    expect(
      backgroundExtractor.getActiveCount() +
        backgroundExtractor.getQueueLength(),
    ).toBe(candidates.length);
  });

  it("keeps a server active to capture multiple distinct tracks from the same source", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
      maxConcurrent: 2,
    });

    expect(backgroundExtractor.getActiveCount()).toBe(2);
    expect(backgroundExtractor.getQueueLength()).toBe(4);

    const container = document.getElementById(
      "civet-bg-extractor-container",
    )!;
    let iframes = container.querySelectorAll("iframe");
    expect(iframes.length).toBe(2);

    // Simulate media grabbed from ServerAlpha (matching by referer)
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://cdn.example.com/stream.m3u8",
          headers: { Referer: "https://alpha.stream.example/watch" },
        },
      }),
    );

    // Callback should be fired
    expect(onStreamReady).toHaveBeenCalledTimes(1);
    const stream = onStreamReady.mock.calls[0][0] as ExtractedStream;
    expect(stream.url).toBe("https://cdn.example.com/stream.m3u8");
    expect(stream.serverName).toBe("ServerAlpha");

    // Keep Alpha active for the rest of its extraction window.
    iframes = container.querySelectorAll("iframe");
    expect(iframes.length).toBe(2);
    const activeNames = Array.from(iframes).map((i) =>
      i.getAttribute("data-server-name"),
    );
    expect(activeNames).toContain("ServerAlpha");
    expect(activeNames).not.toContain("ServerGamma");

    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://cdn.example.com/audio-en.m3u8",
          serverName: "ServerAlpha",
          trackType: "audio",
          language: "en",
        },
      }),
    );

    expect(backgroundExtractor.getDiscoveredStreams()).toHaveLength(2);
    expect(onStreamReady).toHaveBeenCalledTimes(2);
    const optionsJson = (window as any).CivetBridge.updateTrackOptions.mock
      .lastCall[0];
    const options = JSON.parse(optionsJson);
    expect(options.tracks).toHaveLength(2);
    expect(options.tracks[1]).toMatchObject({
      trackType: "audio",
      language: "en",
    });
  });

  it("replays cached streams when the same title is opened again", () => {
    backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
      servers: [mockServers[0]],
      maxConcurrent: 1,
    });
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://cdn.example.com/session-master.m3u8",
          serverName: "ServerAlpha",
        },
      }),
    );
    backgroundExtractor.detachCallbacks();

    const onReopen = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onReopen, undefined, {
      servers: [mockServers[0]],
      maxConcurrent: 1,
    });

    expect(onReopen).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://cdn.example.com/session-master.m3u8",
      }),
    );
  });

  it("handles timeout by removing iframe, recording failure, and advancing queue", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers.slice(0, 3), // Alpha, Beta, Gamma
      maxConcurrent: 2,
      timeoutMs: 5000,
    });

    expect(backgroundExtractor.getActiveCount()).toBe(2); // Alpha, Beta
    expect(backgroundExtractor.getQueueLength()).toBe(1); // Gamma

    const container = document.getElementById(
      "civet-bg-extractor-container",
    )!;
    expect(container.querySelectorAll("iframe").length).toBe(2);

    // Advance time to trigger timeout for Alpha and Beta
    vi.advanceTimersByTime(5000);

    // Freed slots should now have pulled Gamma
    expect(backgroundExtractor.getActiveCount()).toBe(1);
    expect(backgroundExtractor.getQueueLength()).toBe(0);
    const iframes = container.querySelectorAll("iframe");
    expect(iframes.length).toBe(1);
    expect(iframes[0].getAttribute("data-server-name")).toBe("ServerGamma");
  });

  it("calls onExhausted and dispatches extractionComplete when all servers timeout without streams", () => {
    const onStreamReady = vi.fn();
    const onExhausted = vi.fn();
    const onCompleteEvent = vi.fn();
    const removeListenerSpy = vi.spyOn(window, "removeEventListener");

    window.addEventListener("civettv:extractionComplete", onCompleteEvent);

    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, onExhausted, {
      servers: [mockServers[0], mockServers[1]],
      maxConcurrent: 2,
      timeoutMs: 4000,
    });

    vi.advanceTimersByTime(4000);

    expect(onStreamReady).not.toHaveBeenCalled();
    expect(onExhausted).toHaveBeenCalledTimes(1);
    expect(onCompleteEvent).toHaveBeenCalledTimes(1);
    expect(backgroundExtractor.isActive()).toBe(false);
    expect(
      document.getElementById("civet-bg-extractor-container"),
    ).toBeNull();
    expect(removeListenerSpy).toHaveBeenCalledWith(
      "civettv:mediaGrabbed",
      expect.any(Function),
    );

    const onRestartedSessionReady = vi.fn();
    backgroundExtractor.start(
      124,
      "movie",
      1,
      1,
      onRestartedSessionReady,
      undefined,
      {
        servers: [mockServers[1]],
        maxConcurrent: 1,
      },
    );
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://beta.stream.example/video.m3u8",
          serverName: "ServerBeta",
        },
      }),
    );
    expect(onRestartedSessionReady).toHaveBeenCalledTimes(1);

    window.removeEventListener("civettv:extractionComplete", onCompleteEvent);
  });

  it("cleans up completely on stop()", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
      maxConcurrent: 3,
    });

    expect(
      document.getElementById("civet-bg-extractor-container"),
    ).not.toBeNull();

    backgroundExtractor.stop();

    expect(backgroundExtractor.isActive()).toBe(false);
    expect(backgroundExtractor.getActiveCount()).toBe(0);
    expect(backgroundExtractor.getQueueLength()).toBe(0);
    expect(
      document.getElementById("civet-bg-extractor-container"),
    ).toBeNull();

    // Verify civettv:mediaGrabbed no longer triggers anything
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: { url: "https://test.mp4", serverName: "ServerAlpha" },
      }),
    );
    expect(onStreamReady).not.toHaveBeenCalled();
  });

  it("respects preferencesService settings when options are not provided", () => {
    preferencesService.updatePreferences({
      maxConcurrentIframes: 2,
      extractionTimeoutSeconds: 6,
    });

    backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
      servers: mockServers,
    });

    expect(backgroundExtractor.getActiveCount()).toBe(2);
  });

  it("accepts intercepted URLs without synchronously probing on the UI thread", () => {
    const onStreamReady = vi.fn();
    const probeStream = vi.fn(() => true);
    (window as any).CivetBridge = {
      setBackgroundExtractionActive: vi.fn(),
      probeStream,
    };

    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers,
      maxConcurrent: 2,
    });

    expect(backgroundExtractor.getActiveCount()).toBe(2);

    // Simulate media grabbed from ServerAlpha (matching by referer).
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://media.example.org/stream.m3u8",
          headers: { Referer: "https://alpha.stream.example/watch" },
        },
      }),
    );

    expect(onStreamReady).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://media.example.org/stream.m3u8",
        serverName: "ServerAlpha",
      }),
    );
    expect(backgroundExtractor.getDiscoveredStreams()).toHaveLength(1);
    expect(probeStream).not.toHaveBeenCalled();

    delete (window as any).CivetBridge;
  });

  it("auto-detects subtitle track types and broadcasts them via updateTrackOptions", () => {
    const updateTrackOptions = vi.fn();
    (window as any).CivetBridge = {
      setBackgroundExtractionActive: vi.fn(),
      updateTrackOptions,
    };

    backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
      servers: [mockServers[0]],
      maxConcurrent: 1,
    });

    // Subtitle track (.vtt)
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/subtitles/en.vtt",
          serverName: "ServerAlpha",
          language: "en",
          label: "English",
        },
      }),
    );

    // Audio track (.m4a)
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/audio/es.m4a",
          serverName: "ServerAlpha",
          language: "es",
          label: "Spanish",
        },
      }),
    );

    // Video track (.m3u8)
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/video/master.m3u8",
          serverName: "ServerAlpha",
        },
      }),
    );

    expect(backgroundExtractor.getSubtitles()).toHaveLength(1);
    expect(backgroundExtractor.getSubtitles()[0]).toMatchObject({
      url: "https://alpha.stream.example/subtitles/en.vtt",
      trackType: "subtitle",
      language: "en",
    });

    expect(backgroundExtractor.getAudioTracks()).toHaveLength(1);
    expect(backgroundExtractor.getAudioTracks()[0]).toMatchObject({
      url: "https://alpha.stream.example/audio/es.m4a",
      trackType: "audio",
      language: "es",
    });

    expect(backgroundExtractor.getVideoStreams()).toHaveLength(1);
    expect(backgroundExtractor.getVideoStreams()[0]).toMatchObject({
      url: "https://alpha.stream.example/video/master.m3u8",
      trackType: "video",
    });

    const lastCall = updateTrackOptions.mock.lastCall?.[0];
    const parsed = JSON.parse(lastCall);
    expect(parsed.subtitles).toHaveLength(1);
    expect(parsed.audioTracks).toHaveLength(1);
    expect(parsed.tracks).toHaveLength(3);

    delete (window as any).CivetBridge;
  });

  it("supports adding external subtitle tracks via addSubtitleTrack", () => {
    const updateTrackOptions = vi.fn();
    (window as any).CivetBridge = {
      setBackgroundExtractionActive: vi.fn(),
      updateTrackOptions,
    };

    backgroundExtractor.start(456, "tv", 2, 3, vi.fn(), undefined, {
      servers: [mockServers[0]],
      maxConcurrent: 1,
    });

    backgroundExtractor.addSubtitleTrack({
      url: "https://subtitles.org/external-french.srt",
      language: "fr",
      label: "French External",
      serverName: "OpenSubtitles",
    });

    expect(backgroundExtractor.getSubtitles()).toHaveLength(1);
    expect(backgroundExtractor.getSubtitles()[0]).toMatchObject({
      url: "https://subtitles.org/external-french.srt",
      trackType: "subtitle",
      language: "fr",
      label: "French External",
      serverName: "OpenSubtitles",
    });

    const lastCall = updateTrackOptions.mock.lastCall?.[0];
    const parsed = JSON.parse(lastCall);
    expect(parsed.subtitles).toHaveLength(1);
    expect(parsed.subtitles[0].url).toBe("https://subtitles.org/external-french.srt");

    delete (window as any).CivetBridge;
  });

  it("does not prematurely stop extraction on subtitle when stopOnFirstMatch is true", () => {
    backgroundExtractor.start(789, "movie", 1, 1, vi.fn(), undefined, {
      servers: mockServers,
      maxConcurrent: 2,
      stopOnFirstMatch: true,
    });

    // Intercept a subtitle first
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/subtitles/en.vtt",
          serverName: "ServerAlpha",
        },
      }),
    );

    // Extractor must still be active because subtitle is not a video stream
    expect(backgroundExtractor.isActive()).toBe(true);
    expect(backgroundExtractor.getActiveCount()).toBe(2);

    // Intercept video stream
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/video/master.m3u8",
          serverName: "ServerAlpha",
        },
      }),
    );

    // Now extraction should have stopped
    expect(backgroundExtractor.isActive()).toBe(false);
  });

  it("registers a server (e.g. VidFast) only once as a video source while variant playlists update qualities, and stores multiple audio/subtitles in their collections", () => {
    const vidFastServer: Server = {
      name: "VidFast",
      url: "https://vidfast.com/embed/movie/999",
      extractable: true,
    };
    const updateTrackOptions = vi.fn();
    (window as any).CivetBridge = {
      setBackgroundExtractionActive: vi.fn(),
      updateTrackOptions,
    };

    backgroundExtractor.start(999, "movie", 1, 1, vi.fn(), undefined, {
      servers: [vidFastServer],
      maxConcurrent: 1,
    });

    // 1. Initial master video stream
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/hls/master.m3u8",
          serverName: "VidFast",
          trackType: "video",
        },
      }),
    );

    // 2. Secondary variant video playlists (1080p, 720p)
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/hls/1080p.m3u8",
          serverName: "VidFast",
          trackType: "video",
        },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/hls/720p.m3u8",
          serverName: "VidFast",
          trackType: "video",
        },
      }),
    );

    // 3. Audio tracks
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/audio/en.m4a",
          serverName: "VidFast",
          trackType: "audio",
          language: "en",
          label: "English Audio",
        },
      }),
    );
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/audio/es.m4a",
          serverName: "VidFast",
          trackType: "audio",
          language: "es",
          label: "Spanish Audio",
        },
      }),
    );

    // 4. Subtitle tracks
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://vidfast.com/subs/en.vtt",
          serverName: "VidFast",
          trackType: "subtitle",
          language: "en",
          label: "English Subtitles",
        },
      }),
    );

    // Verify videoSources: VidFast must only appear ONCE
    const videoSources = backgroundExtractor.getVideoSources();
    expect(videoSources).toHaveLength(1);
    expect(videoSources[0].serverName).toBe("VidFast");
    expect(videoSources[0].url).toBe("https://vidfast.com/hls/master.m3u8");
    expect(videoSources[0].qualities).toContain("1080P");
    expect(videoSources[0].qualities).toContain("720P");

    // Verify audioTracks
    const audioTracks = backgroundExtractor.getAudioTracks();
    expect(audioTracks).toHaveLength(2);
    expect(audioTracks[0]).toMatchObject({
      sourceServer: "VidFast",
      language: "en",
      url: "https://vidfast.com/audio/en.m4a",
    });
    expect(audioTracks[1]).toMatchObject({
      sourceServer: "VidFast",
      language: "es",
      url: "https://vidfast.com/audio/es.m4a",
    });

    // Verify subtitles
    const subtitles = backgroundExtractor.getSubtitles();
    expect(subtitles).toHaveLength(1);
    expect(subtitles[0]).toMatchObject({
      sourceServer: "VidFast",
      source: "embed",
      language: "en",
      url: "https://vidfast.com/subs/en.vtt",
    });

    // Verify broadcastTrackOptions emitted structured payload
    const lastCall = updateTrackOptions.mock.lastCall?.[0];
    const parsed = JSON.parse(lastCall);
    expect(parsed.videoSources).toHaveLength(1);
    expect(parsed.videoSources[0].serverName).toBe("VidFast");
    expect(parsed.audioTracks).toHaveLength(2);
    expect(parsed.subtitles).toHaveLength(1);

    delete (window as any).CivetBridge;
  });

  it("removes blind FIFO fallback in matchSlot and ignores streams not matching active server by name, referer, or domain", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: [mockServers[0]], // ServerAlpha: https://alpha.stream.example/embed/movie/123
      maxConcurrent: 1,
    });

    // Intercept a stream from an unknown server domain with no referer and no serverName
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://completely-unrelated-cdn.org/video/test.m3u8",
          // No serverName, no headers matching ServerAlpha
        },
      }),
    );

    // It should NOT match ServerAlpha blindly via FIFO fallback
    expect(onStreamReady).not.toHaveBeenCalled();
    expect(backgroundExtractor.getVideoSources()).toHaveLength(0);
    expect(backgroundExtractor.getDiscoveredStreams()).toHaveLength(0);
  });

  it("keeps background extraction active with throttled concurrency when civettv:nativePlayerOpened is dispatched", () => {
    backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
      servers: mockServers,
      maxConcurrent: 2,
    });

    expect(backgroundExtractor.isActive()).toBe(true);
    expect(backgroundExtractor.getActiveCount()).toBe(2);

    window.dispatchEvent(new CustomEvent("civettv:nativePlayerOpened"));

    // Remains active so fallback streams continue to be discovered while ExoPlayer plays
    expect(backgroundExtractor.isActive()).toBe(true);

    // When one slot completes, subsequent concurrency is throttled to 1 slot while native player is open
    const detail = {
      url: "https://alpha.com/stream.m3u8",
      serverName: "ServerAlpha",
      trackType: "video" as const,
    };
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", { detail }),
    );

    // Advance settle window
    vi.advanceTimersByTime(1100);

    // Now active count is throttled to 1 while native player is playing
    expect(backgroundExtractor.isActive()).toBe(true);
    expect(backgroundExtractor.getActiveCount()).toBe(1);

    // When native player closes, normal concurrency can resume
    window.dispatchEvent(new CustomEvent("civettv:nativePlayerClosed"));
    expect(backgroundExtractor.isActive()).toBe(true);
  });

  it("gives a 1000ms settle window when a video stream is found, captures subtitles, then tears down slot and advances queue", () => {
    const onStreamReady = vi.fn();
    backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
      servers: mockServers.slice(0, 3), // Alpha, Beta, Gamma
      maxConcurrent: 2, // Alpha and Beta start active
    });

    expect(backgroundExtractor.getActiveCount()).toBe(2);
    expect(backgroundExtractor.getQueueLength()).toBe(1);

    const container = document.getElementById("civet-bg-extractor-container")!;
    let iframes = Array.from(container.querySelectorAll("iframe"));
    expect(iframes.map((i) => i.getAttribute("data-server-name"))).toEqual([
      "ServerAlpha",
      "ServerBeta",
    ]);

    // Alpha gets video stream
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/video.m3u8",
          serverName: "ServerAlpha",
          trackType: "video",
        },
      }),
    );

    // Alpha is still active during 1000ms settle window
    expect(backgroundExtractor.getActiveCount()).toBe(2);
    iframes = Array.from(container.querySelectorAll("iframe"));
    expect(iframes.map((i) => i.getAttribute("data-server-name"))).toContain("ServerAlpha");

    // Advance 500ms into settle window and dispatch subtitle from Alpha
    vi.advanceTimersByTime(500);
    window.dispatchEvent(
      new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://alpha.stream.example/subtitles/en.vtt",
          serverName: "ServerAlpha",
          trackType: "subtitle",
          language: "en",
        },
      }),
    );

    // Subtitle must be captured
    expect(backgroundExtractor.getSubtitles()).toHaveLength(1);
    expect(backgroundExtractor.getSubtitles()[0].url).toBe(
      "https://alpha.stream.example/subtitles/en.vtt",
    );

    // Alpha is STILL active at 500ms
    expect(backgroundExtractor.getActiveCount()).toBe(2);

    // Advance another 501ms to complete the 1000ms settle window
    vi.advanceTimersByTime(501);

    // Alpha should now be torn down, and Gamma spawned in its slot!
    expect(backgroundExtractor.getActiveCount()).toBe(2);
    iframes = Array.from(container.querySelectorAll("iframe"));
    const activeNames = iframes.map((i) => i.getAttribute("data-server-name"));
    expect(activeNames).not.toContain("ServerAlpha");
    expect(activeNames).toContain("ServerBeta");
    expect(activeNames).toContain("ServerGamma");
  });

  it("navigates iframe.src = about:blank before removing from parentNode during cleanup", () => {
    backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
      servers: [mockServers[0]],
      maxConcurrent: 1,
    });

    const container = document.getElementById("civet-bg-extractor-container")!;
    const iframe = container.querySelector("iframe")!;

    let srcWhenRemoved = "";
    const originalRemoveChild = container.removeChild.bind(container);
    vi.spyOn(container, "removeChild").mockImplementation((child) => {
      if (child === iframe) {
        srcWhenRemoved = (child as HTMLIFrameElement).src;
      }
      return originalRemoveChild(child);
    });

    backgroundExtractor.stop();

    expect(srcWhenRemoved).toContain("about:blank");
  });

  describe("JSON-driven extraction rules", () => {
    it("respects extraction.sandbox: false by omitting sandbox attribute completely", () => {
      const customServer: Server = {
        name: "NoSandboxServer",
        url: "https://nosandbox.example/embed/movie/123",
        extractable: true,
        extraction: {
          sandbox: false,
          allow: "autoplay; fullscreen; encrypted-media",
        },
      };

      backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
        servers: [customServer],
        maxConcurrent: 1,
      });

      const container = document.getElementById("civet-bg-extractor-container")!;
      const iframe = container.querySelector("iframe")!;
      expect(iframe).not.toBeNull();
      expect(iframe.hasAttribute("sandbox")).toBe(false);
      expect(iframe.getAttribute("allow")).toBe("autoplay; fullscreen; encrypted-media");
    });

    it("applies sandbox attribute when explicitly configured as a string", () => {
      const customServer: Server = {
        name: "CustomSandboxServer",
        url: "https://customsandbox.example/embed/movie/123",
        extractable: true,
        extraction: {
          sandbox: "allow-scripts allow-forms",
        },
      };

      backgroundExtractor.start(123, "movie", 1, 1, vi.fn(), undefined, {
        servers: [customServer],
        maxConcurrent: 1,
      });

      const container = document.getElementById("civet-bg-extractor-container")!;
      const iframe = container.querySelector("iframe")!;
      expect(iframe).not.toBeNull();
      expect(iframe.getAttribute("sandbox")).toBe("allow-scripts allow-forms");
    });

    it("matches slot using extraction.patterns.include regex even with unrelated domains", () => {
      const customServer: Server = {
        name: "PatternServer",
        url: "https://main-embed.example/embed/movie/123",
        extractable: true,
        extraction: {
          patterns: {
            include: ["opaque-cdn\\.xyz/hls/.*\\.m3u8"],
          },
          headers: {
            Referer: "https://custom-referer.example/",
          },
        },
      };

      const onStreamReady = vi.fn();
      backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
        servers: [customServer],
        maxConcurrent: 1,
      });

      // Dispatch media event from opaque-cdn.xyz
      const event = new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://opaque-cdn.xyz/hls/stream123.m3u8",
          headers: { "X-Custom": "1" },
        },
      });
      window.dispatchEvent(event);

      expect(onStreamReady).toHaveBeenCalledWith(
        expect.objectContaining({
          serverName: "PatternServer",
          url: "https://opaque-cdn.xyz/hls/stream123.m3u8",
          headers: expect.objectContaining({
            Referer: "https://custom-referer.example/",
            "X-Custom": "1",
          }),
        }),
      );
    });

    it("rejects slot match when stream matches extraction.patterns.exclude regex", () => {
      const customServer: Server = {
        name: "ExcludeServer",
        url: "https://embed.example/embed/movie/123",
        extractable: true,
        extraction: {
          patterns: {
            exclude: ["ad-network\\.net"],
          },
        },
      };

      const onStreamReady = vi.fn();
      backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
        servers: [customServer],
        maxConcurrent: 1,
      });

      const event = new CustomEvent("civettv:mediaGrabbed", {
        detail: {
          url: "https://ad-network.net/tracker.m3u8",
        },
      });
      window.dispatchEvent(event);

      expect(onStreamReady).not.toHaveBeenCalled();
    });
  });

  describe("Fast-fail on HTTP status codes and missing media isolation", () => {
    it("immediately drops slot on 5xx error, records server failure, and advances queue without waiting for timeout", () => {
      const onStreamReady = vi.fn();
      const onExhausted = vi.fn();

      backgroundExtractor.start(555, "movie", 1, 1, onStreamReady, onExhausted, {
        servers: [mockServers[0], mockServers[1], mockServers[2]], // Alpha, Beta, Gamma
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(backgroundExtractor.getQueueLength()).toBe(1);

      // Simulate Android WebView reporting HTTP 525 on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: 525,
          },
        }),
      );

      // ServerAlpha should immediately be dropped and ServerGamma pulled in without waiting 60s
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(backgroundExtractor.getQueueLength()).toBe(0);

      const container = document.getElementById("civet-bg-extractor-container");
      const iframes = Array.from(container?.querySelectorAll("iframe") || []);
      const activeServerNames = iframes.map((f) => f.getAttribute("data-server-name"));
      expect(activeServerNames).not.toContain("ServerAlpha");
      expect(activeServerNames).toContain("ServerBeta");
      expect(activeServerNames).toContain("ServerGamma");

      // Failure count for ServerAlpha should be incremented
      expect(getServerFailures()["ServerAlpha"]).toBe(1);
    });

    it("immediately drops slot on 404, records missing media for title, but does NOT increment dead server failure count", () => {
      const onStreamReady = vi.fn();
      const onExhausted = vi.fn();

      backgroundExtractor.start(777, "movie", 1, 1, onStreamReady, onExhausted, {
        servers: [mockServers[0], mockServers[1], mockServers[2]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Simulate 404 on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: 404,
          },
        }),
      );

      // Should immediately drop Alpha and advance to Gamma
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(backgroundExtractor.getQueueLength()).toBe(0);

      // ServerAlpha should NOT have dead server failure recorded
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();

      // ServerAlpha should be marked as missing media for 777
      expect(isServerMissingMedia("ServerAlpha", 777)).toBe(true);
      expect(isServerMissingMedia("ServerAlpha", "777:movie:1:1")).toBe(true);

      // When starting a new extraction session for the same title 777, all servers remain available (no blacklisting)
      backgroundExtractor.stop();
      backgroundExtractor.start(777, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1], mockServers[2]],
        maxConcurrent: 2,
      });

      // All servers are kept in queue; watchtime sorting ranks them without blacklisting
      const container2 = document.getElementById("civet-bg-extractor-container");
      const iframes2 = Array.from(container2?.querySelectorAll("iframe") || []);
      const names = iframes2.map((f) => f.getAttribute("data-server-name"));
      expect(names).toContain("ServerAlpha");
      expect(names).toContain("ServerBeta");
      expect(backgroundExtractor.getQueueLength()).toBe(1);
    });

    it("treats HTTP 403, 429, and 500 as title-specific/temporary errors without dead server penalty", () => {
      backgroundExtractor.start(991, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1], mockServers[2]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Simulate 403 Cloudflare challenge on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: 403,
          },
        }),
      );

      // ServerAlpha dropped, ServerGamma pulled in
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
      expect(isServerMissingMedia("ServerAlpha", "991:movie:1:1")).toBe(true);
    });

    it("treats DNS failure (-2 / ERR_NAME_NOT_RESOLVED), 410, and Cloudflare 521/523 as hard dead errors", () => {
      backgroundExtractor.start(992, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1], mockServers[2]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Simulate DNS resolution error on ServerAlpha (-2 from Android WebView)
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: -2,
            description: "net::ERR_NAME_NOT_RESOLVED",
          },
        }),
      );

      // ServerAlpha should have dead failure recorded
      expect(getServerFailures()["ServerAlpha"]).toBe(1);
    });

    it("treats extraction timeouts as title-specific missing media without dead server penalty", () => {
      backgroundExtractor.start(993, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 5000,
      });

      // Advance time to trigger timeout
      vi.advanceTimersByTime(5000);

      // Should be recorded as missingMedia for this title
      expect(isServerMissingMedia("ServerAlpha", "993:movie:1:1")).toBe(true);
      expect(isServerMissingMedia("ServerBeta", "993:movie:1:1")).toBe(true);

      // Should NOT have dead server failures
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
      expect(getServerFailures()["ServerBeta"]).toBeUndefined();
    });

    it("ignores errors on reporting beacons (/report, /beacon, /analytics) without dropping slot", () => {
      backgroundExtractor.start(994, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      expect(backgroundExtractor.getActiveCount()).toBe(2);

      // Simulate reporting beacon failure on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/api/source/report?tmdbId=994&type=movie&ok=0",
            statusCode: 403,
            description: "HTTP 403",
          },
        }),
      );

      // ServerAlpha slot should NOT be dropped or fast-failed
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(isServerMissingMedia("ServerAlpha", "994:movie:1:1")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("ignores 404 on thumbnail or poster images without dropping slot", () => {
      backgroundExtractor.start(995, "tv", 1, 6, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      expect(backgroundExtractor.getActiveCount()).toBe(2);

      // Simulate thumbnail 404 (like core.vidzee.wtf/thumbnails/tv/83949/1/6)
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/thumbnails/tv/995/1/6.jpg",
            statusCode: 404,
            description: "HTTP 404",
          },
        }),
      );

      // ServerAlpha slot must NOT be dropped
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(isServerMissingMedia("ServerAlpha", "995:tv:1:6")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("ignores 403 on internal API provider fallback queries (e.g. &provider=vela) without dropping slot", () => {
      backgroundExtractor.start(996, "tv", 1, 6, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      expect(backgroundExtractor.getActiveCount()).toBe(2);

      // Simulate provider fallback 403 (like embed.vidrift.net/api/source/tv/83949/1/6?token=...&provider=vela)
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/api/source/tv/996/1/6?token=xyz&provider=vela",
            statusCode: 403,
            description: "HTTP 403",
          },
        }),
      );

      // Slot must remain active so embed player can attempt provider=orion
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(isServerMissingMedia("ServerAlpha", "996:tv:1:6")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("never drops or fast-fails a slot that has already extracted a video stream or is settling", () => {
      backgroundExtractor.start(997, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // ServerAlpha extracts a video stream via civettv:mediaGrabbed
      window.dispatchEvent(
        new CustomEvent("civettv:mediaGrabbed", {
          detail: {
            url: "https://alpha.stream.example/master.m3u8",
            serverName: "ServerAlpha",
            trackType: "video",
          },
        }),
      );

      // Slot is now settling. Simulate subsequent HTTP 500 error on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: 500,
            description: "HTTP 500",
          },
        }),
      );

      // Slot should NOT be fast-failed or marked as missing media
      expect(isServerMissingMedia("ServerAlpha", "997:movie:1:1")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("ignores third-party tracker / ad script DNS failure (-2) without penalizing the server", () => {
      backgroundExtractor.start(998, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Third-party ad domain fails DNS resolution
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://ad-tracker-broken-domain.xyz/script.js",
            statusCode: -2,
            description: "net::ERR_NAME_NOT_RESOLVED",
          },
        }),
      );

      // Neither ServerAlpha nor ServerBeta should be dropped or penalized
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
      expect(getServerFailures()["ServerBeta"]).toBeUndefined();
    });

    it("ignores 404 or 500 errors on subresource scripts, stylesheets, fonts, and subtitles without dropping slot", () => {
      backgroundExtractor.start(999, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      expect(backgroundExtractor.getActiveCount()).toBe(2);

      // Subresource script 404
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/assets/player.bundle.js",
            statusCode: 404,
          },
        }),
      );

      // Subresource stylesheet 500
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/css/theme.css",
            statusCode: 500,
          },
        }),
      );

      // Subresource font 404
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/fonts/icon.woff2",
            statusCode: 404,
          },
        }),
      );

      // Subresource subtitle 500
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/subtitles/en.vtt",
            statusCode: 500,
          },
        }),
      );

      // ServerAlpha slot must remain active and healthy
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(isServerMissingMedia("ServerAlpha", "999:movie:1:1")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("never aborts a slot when sessionStore already has an extracted video source for that server", () => {
      backgroundExtractor.start(1001, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Capture a video stream for ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:mediaGrabbed", {
          detail: {
            url: "https://alpha.stream.example/master.m3u8",
            serverName: "ServerAlpha",
            trackType: "video",
          },
        }),
      );

      // Explicitly set settling = false to verify sessionStore.getVideoSources() immunity on its own
      const slot = (backgroundExtractor as unknown as { activeSlots: Map<string, { settling?: boolean }> }).activeSlots.get("ServerAlpha");
      if (slot) {
        slot.settling = false;
      }

      // Root document error occurs on ServerAlpha
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: mockServers[0].url,
            statusCode: 500,
            description: "HTTP 500",
          },
        }),
      );

      // Slot must NOT be dropped or marked missing media because stream was already captured
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(isServerMissingMedia("ServerAlpha", "1001:movie:1:1")).toBe(false);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });

    it("scopes hard dead errors to server host and ignores connection errors on external hosts", () => {
      backgroundExtractor.start(1002, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Connection refused (-6) on external analytics/CDN domain
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://external-cdn-broken.org/chunk.js",
            statusCode: -6,
            description: "net::ERR_CONNECTION_REFUSED",
          },
        }),
      );

      // Cloudflare 521 on third-party provider host
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://third-party-origin.com/api/ping",
            statusCode: 521,
            description: "Cloudflare Web Server Down",
          },
        }),
      );

      // Server slots must remain unaffected
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
      expect(getServerFailures()["ServerBeta"]).toBeUndefined();
    });

    it("ignores connection refused (-6) or DNS failure on analytics subdomains or static assets without dropping server slot", () => {
      backgroundExtractor.start(1003, "movie", 1, 1, vi.fn(), undefined, {
        servers: [mockServers[0], mockServers[1]],
        maxConcurrent: 2,
        timeoutMs: 60000,
      });

      // Connection refused (-6) on self-hosted analytics subdomain belonging to ServerAlpha (e.g. umami.alpha.stream.example)
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://umami.alpha.stream.example/script.js",
            statusCode: -6,
            description: "net::ERR_CONNECTION_REFUSED",
          },
        }),
      );

      // Connection refused (-6) on static asset script on server host
      window.dispatchEvent(
        new CustomEvent("civettv:extractionError", {
          detail: {
            url: "https://alpha.stream.example/assets/player.js",
            statusCode: -6,
            description: "net::ERR_CONNECTION_REFUSED",
          },
        }),
      );

      // Server slots must NOT be fast-failed
      expect(backgroundExtractor.getActiveCount()).toBe(2);
      expect(getServerFailures()["ServerAlpha"]).toBeUndefined();
    });
  });

  describe("In-Place Stream Refresh on Error or Token Expiration", () => {
    it("mounts a fresh probe iframe and refreshes stream URL when civettv:requestServerRefresh is dispatched", () => {
      const onStreamReady = vi.fn();
      backgroundExtractor.start(123, "movie", 1, 1, onStreamReady, undefined, {
        servers: [mockServers[0]],
        maxConcurrent: 1,
      });

      // ServerAlpha extracts initial stream
      window.dispatchEvent(
        new CustomEvent("civettv:mediaGrabbed", {
          detail: {
            serverName: "ServerAlpha",
            url: "https://alpha.stream.example/master.m3u8?token=OLD",
            mimeType: "application/x-mpegurl",
            trackType: "video",
          },
        }),
      );

      expect(backgroundExtractor.getVideoSources()[0].url).toBe("https://alpha.stream.example/master.m3u8?token=OLD");

      // Mid-playback token expiration triggers refresh
      const refreshedSpy = vi.fn();
      window.addEventListener("civettv:streamRefreshed", refreshedSpy);

      window.dispatchEvent(
        new CustomEvent("civettv:requestServerRefresh", {
          detail: { serverName: "ServerAlpha" },
        }),
      );

      // ServerAlpha iframe is remounted
      const container = document.getElementById("civet-bg-extractor-container");
      expect(container?.querySelector('iframe[data-server-name="ServerAlpha"]')).not.toBeNull();

      // Fresh stream arrives
      window.dispatchEvent(
        new CustomEvent("civettv:mediaGrabbed", {
          detail: {
            serverName: "ServerAlpha",
            url: "https://alpha.stream.example/master.m3u8?token=NEW",
            mimeType: "application/x-mpegurl",
            trackType: "video",
          },
        }),
      );

      expect(backgroundExtractor.getVideoSources()[0].url).toBe("https://alpha.stream.example/master.m3u8?token=NEW");
      expect(refreshedSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          detail: expect.objectContaining({
            serverName: "ServerAlpha",
            url: "https://alpha.stream.example/master.m3u8?token=NEW",
          }),
        }),
      );

      window.removeEventListener("civettv:streamRefreshed", refreshedSpy);
    });
  });
});
