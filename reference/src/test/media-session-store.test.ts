import { describe, it, expect } from "vitest";
import {
  MediaSessionStore,
  extractQuality,
  isAudioUrl,
  isSubtitleUrl,
  isVideoUrl,
  isMediaSegment,
  isThumbnailUrl,
  sanitizeMediaHeaders,
  inferSubtitleLabel,
  inferSubtitleLanguage,
} from "../services/mediaSessionStore";

describe("MediaSessionStore", () => {
  it("extracts qualities accurately from URLs and labels", () => {
    expect(extractQuality("https://example.com/hls/1080p.m3u8")).toBe("1080P");
    expect(extractQuality("https://example.com/hls/720p/index.m3u8")).toBe("720P");
    expect(extractQuality("4k_remux.mp4")).toBe("2160P");
    expect(extractQuality("https://example.com/hls/master.m3u8")).toBeUndefined();
  });

  it("registers each server only once as a video source and updates qualities", () => {
    const store = new MediaSessionStore();

    // 1. Initial master playlist
    const res1 = store.addVideoSource({
      serverName: "VidFast",
      url: "https://vidfast.com/master.m3u8",
    });
    expect(res1.added).toBe(true);
    expect(res1.source.serverName).toBe("VidFast");
    expect(store.getVideoSources()).toHaveLength(1);

    // 2. Secondary variant 1080p
    const res2 = store.addVideoSource({
      serverName: "VidFast",
      url: "https://vidfast.com/1080p.m3u8",
    });
    expect(res2.added).toBe(false);
    expect(store.getVideoSources()).toHaveLength(1);
    expect(store.getVideoSources()[0].qualities).toContain("1080P");

    // 3. Secondary variant 720p with case-insensitive serverName
    const res3 = store.addVideoSource({
      serverName: "vidfast",
      url: "https://vidfast.com/720p.m3u8",
    });
    expect(res3.added).toBe(false);
    expect(store.getVideoSources()).toHaveLength(1);
    expect(store.getVideoSources()[0].qualities).toContain("720P");
  });

  it("upgrades video source URL if master playlist arrives after a fixed-resolution stream", () => {
    const store = new MediaSessionStore();

    store.addVideoSource({
      serverName: "CineSrc",
      url: "https://cinesrc.com/720p.m3u8",
    });
    expect(store.getVideoSources()[0].url).toBe("https://cinesrc.com/720p.m3u8");

    store.addVideoSource({
      serverName: "CineSrc",
      url: "https://cinesrc.com/master.m3u8",
      headers: { Referer: "https://cinesrc.com" },
    });
    expect(store.getVideoSources()).toHaveLength(1);
    expect(store.getVideoSources()[0].url).toBe("https://cinesrc.com/master.m3u8");
    expect(store.getVideoSources()[0].headers).toEqual({ Referer: "https://cinesrc.com" });
  });

  it("stores audio tracks in audioTracks collection", () => {
    const store = new MediaSessionStore();

    const a1 = store.addAudioTrack({
      sourceServer: "VidFast",
      url: "https://vidfast.com/audio-en.m4a",
      language: "en",
    });
    expect(a1.added).toBe(true);
    expect(a1.track.trackType).toBe("audio");
    expect(a1.track.sourceServer).toBe("VidFast");

    const a2 = store.addAudioTrack({
      sourceServer: "VidFast",
      url: "https://vidfast.com/audio-es.m4a",
      language: "es",
    });
    expect(a2.added).toBe(true);

    // Duplicate URL should not be added
    const a3 = store.addAudioTrack({
      sourceServer: "VidFast",
      url: "https://vidfast.com/audio-en.m4a",
      language: "en",
    });
    expect(a3.added).toBe(false);

    expect(store.getAudioTracks()).toHaveLength(2);
  });

  it("stores subtitles in subtitles collection with source classification", () => {
    const store = new MediaSessionStore();

    // Embed subtitle
    const s1 = store.addSubtitleTrack({
      sourceServer: "VidFast",
      source: "embed",
      url: "https://vidfast.com/subs/en.vtt",
      language: "en",
    });
    expect(s1.added).toBe(true);
    expect(s1.track.source).toBe("embed");

    // SubDL subtitle
    const s2 = store.addSubtitleTrack({
      sourceServer: "SubDL",
      url: "https://subdl.com/subs/fr.srt",
      language: "fr",
    });
    expect(s2.added).toBe(true);
    expect(s2.track.source).toBe("subdl");

    // External subtitle
    const s3 = store.addSubtitleTrack({
      sourceServer: "OpenSubtitles",
      url: "https://opensubtitles.org/subs/de.srt",
      language: "de",
    });
    expect(s3.added).toBe(true);
    expect(s3.track.source).toBe("external");

    expect(store.getSubtitles()).toHaveLength(3);
  });

  it("serializes and restores state via toJSON and constructor", () => {
    const store1 = new MediaSessionStore();
    store1.addVideoSource({ serverName: "ServerAlpha", url: "https://alpha.com/stream.m3u8" });
    store1.addAudioTrack({ sourceServer: "ServerAlpha", url: "https://alpha.com/audio.m4a", language: "en" });
    store1.addSubtitleTrack({ sourceServer: "SubDL", url: "https://subdl.com/sub.vtt", language: "en" });

    const json = store1.toJSON();
    const store2 = new MediaSessionStore(json);

    expect(store2.getVideoSources()).toHaveLength(1);
    expect(store2.getAudioTracks()).toHaveLength(1);
    expect(store2.getSubtitles()).toHaveLength(1);
    expect(store2.getAllTracks()).toHaveLength(3);
  });

  it("identifies audio streams accurately via isAudioUrl", () => {
    expect(isAudioUrl("https://example.com/track_english.m3u8")).toBe(true);
    expect(isAudioUrl("https://img.animecurx.tech/tvshows/123/track_english.m3u8?token=xyz")).toBe(true);
    expect(isAudioUrl("https://example.com/audio_stereo.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/sound_track.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/audio/index.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/hls/a1.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/stream.aac")).toBe(true);
    expect(isAudioUrl("https://example.com/stream.mp3")).toBe(true);
    expect(isAudioUrl("https://example.com/stream.m4a")).toBe(true);

    expect(isAudioUrl("https://example.com/master.m3u8")).toBe(false);
    expect(isAudioUrl("https://example.com/tiles_720p.m3u8")).toBe(false);
    expect(isAudioUrl("https://example.com/video.mp4")).toBe(false);
  });

  it("rejects audio URLs from addVideoSource and does not overwrite existing video sources with audio playlists", () => {
    const store = new MediaSessionStore();

    // Adding an audio URL adds it to audioTracks instead of videoSources
    const resAudio = store.addVideoSource({
      serverName: "VidRift",
      url: "https://example.com/track_english.m3u8",
    });
    expect(resAudio.added).toBe(false);
    expect(store.getVideoSources()).toHaveLength(0);
    expect(store.getAudioTracks()).toHaveLength(1);
    expect(store.getAudioTracks()[0].url).toBe("https://example.com/track_english.m3u8");

    // Add a valid video variant
    const resVideo = store.addVideoSource({
      serverName: "VidRift",
      url: "https://example.com/tiles_720p.m3u8",
    });
    expect(resVideo.added).toBe(true);
    expect(store.getVideoSources()).toHaveLength(1);
    expect(store.getVideoSources()[0].url).toBe("https://example.com/tiles_720p.m3u8");

    // Attempting to upgrade with audio sub-playlist
    const resUpgrade = store.addVideoSource({
      serverName: "VidRift",
      url: "https://example.com/track_english.m3u8",
    });
    expect(resUpgrade.added).toBe(false);
    expect(store.getVideoSources()[0].url).toBe("https://example.com/tiles_720p.m3u8");

    // CineSrc opaque token master playlist preservation
    const cinesrcMaster = "https://cinesrc.st/api/playlist/vgB8Ns7w2e6VOlOzUHtrCXERTe4LrtHX.m3u8";
    const cinesrcAudio = "https://cinesrc.st/api/playlist/TiDm5eJARoacwBGSUa4r78bKGSQnlJP9I.m3u8";

    const resCineMaster = store.addVideoSource({
      serverName: "CineSrc",
      url: cinesrcMaster,
    });
    expect(resCineMaster.added).toBe(true);
    expect(store.getVideoSources().find((s) => s.serverName === "CineSrc")?.url).toBe(cinesrcMaster);

    // Secondary opaque playlist arriving for CineSrc must NEVER overwrite master playlist
    const resCineAudio = store.addVideoSource({
      serverName: "CineSrc",
      url: cinesrcAudio,
    });
    expect(resCineAudio.added).toBe(false);
    expect(store.getVideoSources().find((s) => s.serverName === "CineSrc")?.url).toBe(cinesrcMaster);
  });

  it("identifies and completely drops thumbnail and sprite tracks across video, audio, and subtitle registration", () => {
    const store = new MediaSessionStore();

    const thumbUrls = [
      "https://nebula.bright67.online/hls/b1998029/thumbnails/thumbnails.vtt",
      "https://cdn.example.com/stream/preview.vtt",
      "https://example.com/sprite.vtt",
      "https://example.com/assets/storyboard.vtt",
      "https://example.com/thumbs_10s.vtt",
      "https://example.com/scrub.vtt",
      "https://example.com/captions.vtt#xywh=0,0,160,90",
    ];

    for (const url of thumbUrls) {
      expect(isThumbnailUrl(url)).toBe(true);
      expect(isSubtitleUrl(url)).toBe(false);
      expect(isAudioUrl(url)).toBe(false);

      // Must be dropped completely from addVideoSource, addAudioTrack, and addSubtitleTrack
      const resV = store.addVideoSource({ serverName: "TestSrv", url });
      expect(resV.added).toBe(false);

      const resA = store.addAudioTrack({ sourceServer: "TestSrv", url });
      expect(resA.added).toBe(false);

      const resS = store.addSubtitleTrack({ sourceServer: "TestSrv", url });
      expect(resS.added).toBe(false);
    }

    expect(store.getVideoSources()).toHaveLength(0);
    expect(store.getAudioTracks()).toHaveLength(0);
    expect(store.getSubtitles()).toHaveLength(0);

    // Legitimate subtitle URLs must NOT be flagged as thumbnail
    const legitSubs = [
      "https://subs5.strem.io/subtitle/123.srt",
      "https://example.com/english.vtt",
      "https://sub.wyzie.ru/dialogue.vtt",
    ];
    for (const url of legitSubs) {
      expect(isThumbnailUrl(url)).toBe(false);
      expect(isSubtitleUrl(url)).toBe(true);
    }
  });

  it("does not classify video master playlists with 'sound' in proxy domain name as audio tracks", () => {
    const videoUrlWithSoundInDomain =
      "https://sweet-sound-d10b-pass.ntb7nmytsd.workers.dev/https://vip.1x2.space/playlist/fCoSH9fC_XaRiYwqoxvFWmnlooI0oXOE5InT2C1nAoFQ-99y5_rNfxw0EvR7dudsrTpqug/master.m3u8";
    expect(isAudioUrl(videoUrlWithSoundInDomain)).toBe(false);

    // Legitimate audio path patterns should still be recognized
    expect(isAudioUrl("https://example.com/audio/en.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/sound_track.m3u8")).toBe(true);
    expect(isAudioUrl("https://example.com/track_english.m3u8")).toBe(true);
  });

  it("sanitizes unsafe media headers (Range, Accept-Encoding, sec-ch-ua) from video, audio, and subtitle sources", () => {
    const dirtyHeaders = {
      Range: "bytes=0-",
      range: "bytes=0-",
      "If-Range": "etag",
      "Accept-Encoding": "identity;q=1, *;q=0",
      Host: "mb.vidrift.net",
      Connection: "keep-alive",
      "Sec-Fetch-Dest": "video",
      "sec-ch-ua": "\"Chromium\";v=\"120\"",
      "sec-ch-ua-platform": "\"Android\"",
      "Content-Length": "0",
      Referer: "https://vidrift.net/",
      Origin: "https://vidrift.net",
      Authorization: "Bearer token123",
      "X-Playback-Id": "xyz",
    };

    const sanitized = sanitizeMediaHeaders(dirtyHeaders);
    expect(sanitized).toBeDefined();
    expect(sanitized?.Range).toBeUndefined();
    expect(sanitized?.range).toBeUndefined();
    expect(sanitized?.["If-Range"]).toBeUndefined();
    expect(sanitized?.["Accept-Encoding"]).toBeUndefined();
    expect(sanitized?.Host).toBeUndefined();
    expect(sanitized?.Connection).toBeUndefined();
    expect(sanitized?.["Sec-Fetch-Dest"]).toBeUndefined();
    expect(sanitized?.["sec-ch-ua"]).toBeUndefined();
    expect(sanitized?.["sec-ch-ua-platform"]).toBeUndefined();
    expect(sanitized?.["Content-Length"]).toBeUndefined();

    expect(sanitized?.Referer).toBe("https://vidrift.net/");
    expect(sanitized?.Origin).toBe("https://vidrift.net");
    expect(sanitized?.Authorization).toBe("Bearer token123");
    expect(sanitized?.["X-Playback-Id"]).toBe("xyz");

    const store = new MediaSessionStore();
    const res = store.addVideoSource({
      serverName: "VidRift",
      url: "https://mb.vidrift.net/stream/video.mp4",
      headers: dirtyHeaders,
    });

    expect(res.added).toBe(true);
    const storedHeaders = store.getVideoSources()[0].headers;
    expect(storedHeaders?.Range).toBeUndefined();
    expect(storedHeaders?.["Accept-Encoding"]).toBeUndefined();
    expect(storedHeaders?.Referer).toBe("https://vidrift.net/");
  });

  it("infers subtitle language and label accurately from URL path and removes generic Subtitles name", () => {
    // 1. Language inference from URL
    expect(inferSubtitleLanguage("https://example.com/subs/en.vtt")).toBe("en");
    expect(inferSubtitleLanguage("https://example.com/subs/spanish_track.srt")).toBe("es");
    expect(inferSubtitleLanguage("https://example.com/subs/hindi/3.vtt")).toBe("hi");
    expect(inferSubtitleLanguage("https://example.com/subs/unknown.vtt")).toBe("und");
    expect(inferSubtitleLanguage("https://example.com/subs/track.vtt", "fr")).toBe("fr");

    // 2. Label inference: decodes and removes generic "Subtitles"
    expect(
      inferSubtitleLabel("https://example.com/subtitle/123/English%20(CC).vtt", "Subtitles"),
    ).toBe("English (CC)");
    expect(
      inferSubtitleLabel("https://example.com/subtitle/123/Spanish-SDH.srt", undefined),
    ).toBe("Spanish SDH (CC)");
    expect(
      inferSubtitleLabel("https://example.com/subtitle/french/3.vtt", "Subtitles", "VidFast"),
    ).toBe("French (VidFast)");
    expect(
      inferSubtitleLabel("https://example.com/subtitle/und/99.vtt", "Subtitles", "VidFast"),
    ).toBe("Subtitles (VidFast)");
  });

  it("disambiguates identical subtitle labels while preserving all tracks in getSubtitles()", () => {
    const store = new MediaSessionStore();

    store.addSubtitleTrack({
      sourceServer: "VidFast",
      url: "https://example.com/en1.vtt",
      label: "English",
      language: "en",
    });
    store.addSubtitleTrack({
      sourceServer: "VidRift",
      url: "https://example.com/en2.vtt",
      label: "English",
      language: "en",
    });
    store.addSubtitleTrack({
      sourceServer: "SubDL",
      url: "https://example.com/hi.vtt",
      label: "Hindi",
      language: "hi",
    });

    const subs = store.getSubtitles();
    expect(subs).toHaveLength(3);
    expect(subs[0].label).toBe("English (1)");
    expect(subs[1].label).toBe("English (2)");
    expect(subs[2].label).toBe("Hindi"); // unique name remains untouched
  });

  it("validates video stream URLs and rejects HTML sandbox endpoints and non-media pages", () => {
    // Valid video streams
    expect(isVideoUrl("https://stream.example.com/live/master.m3u8")).toBe(true);
    expect(isVideoUrl("https://stream.example.com/dash/manifest.mpd")).toBe(true);
    expect(isVideoUrl("https://proxy.workers.dev/dash-mpd?blob=12345")).toBe(true);
    expect(isVideoUrl("https://cdn.example.com/video/movie.mp4")).toBe(true);
    expect(isVideoUrl("https://cdn.example.com/stream", "application/x-mpegurl")).toBe(true);
    expect(isVideoUrl("https://cdn.example.com/stream", "video/mp4")).toBe(true);

    // Non-video web documents and pages
    expect(isVideoUrl("https://vidsrc.sh/sandbox.php?ref=vidsrc.mov")).toBe(false);
    expect(isVideoUrl("https://embed.example.com/player.php?id=99")).toBe(false);
    expect(isVideoUrl("https://embed.example.com/embed/movie/12345")).toBe(false);
    expect(isVideoUrl("https://example.com/index.html")).toBe(false);
    expect(isVideoUrl("https://example.com/track.vtt")).toBe(false);
    expect(isVideoUrl("https://example.com/audio.aac")).toBe(false);

    // Media segments (.m4s, .ts, chunks) are rejected
    expect(isMediaSegment("https://sacdn.hakunaymatata.com/dash/1487823937449906968_1_10_720_h265_770/chunk-stream1-00001.m4s")).toBe(true);
    expect(isMediaSegment("https://example.com/hls/segment-0.ts")).toBe(true);
    expect(isMediaSegment("https://example.com/dash/init.mp4")).toBe(true);
    expect(isVideoUrl("https://sacdn.hakunaymatata.com/dash/1487823937449906968_1_10_720_h265_770/chunk-stream1-00001.m4s")).toBe(false);
    expect(isVideoUrl("https://example.com/hls/segment-0.ts")).toBe(false);
    expect(isVideoUrl("https://example.com/dash/init.mp4")).toBe(false);

    // MediaSessionStore rejects non-video URLs and media chunks
    const store = new MediaSessionStore();
    const res = store.addVideoSource({
      serverName: "VidFake",
      url: "https://vidsrc.sh/sandbox.php?ref=vidsrc.mov",
    });
    expect(res.added).toBe(false);

    const chunkRes = store.addVideoSource({
      serverName: "VidRift",
      url: "https://sacdn.hakunaymatata.com/dash/1487823937449906968_1_10_720_h265_770/chunk-stream1-00001.m4s",
    });
    expect(chunkRes.added).toBe(false);
    expect(store.getVideoSources()).toHaveLength(0);
  });

  it("updates existing server stream URL and headers when token refresh arrives", () => {
    const store = new MediaSessionStore();

    // Initial stream extraction
    const initialUrl = "https://ss-cf.money-2.workers.dev/hls/r6_s_1762770000_oldtoken/1080/manifest.m3u8";
    const res1 = store.addVideoSource({
      serverName: "Vidnest",
      url: initialUrl,
      headers: { Referer: "https://new.vidnest.fun/" },
    });
    expect(res1.added).toBe(true);
    expect(store.getVideoSources()[0].url).toBe(initialUrl);

    // Mid-playback token refresh arrives for the same master manifest
    const refreshedUrl = "https://ss-cf.money-2.workers.dev/hls/r6_s_1762771200_newtoken/1080/manifest.m3u8";
    const res2 = store.addVideoSource({
      serverName: "Vidnest",
      url: refreshedUrl,
      headers: { Referer: "https://new.vidnest.fun/", "X-Refreshed": "true" },
    });
    expect(res2.added).toBe(true);
    expect(store.getVideoSources()).toHaveLength(1);
    expect(store.getVideoSources()[0].url).toBe(refreshedUrl);
    expect(store.getVideoSources()[0].headers?.["X-Refreshed"]).toBe("true");

    // Explicit server refresh for opaque stream URLs
    store.markServerRefreshing("CineSrc");
    expect(store.isServerRefreshing("CineSrc")).toBe(true);

    const cineInitial = "https://cinesrc.st/api/playlist/initial_token.m3u8";
    store.addVideoSource({
      serverName: "CineSrc",
      url: cineInitial,
    });
    expect(store.getVideoSources().find((s) => s.serverName === "CineSrc")?.url).toBe(cineInitial);

    // Refresh marked
    store.markServerRefreshing("CineSrc");
    const cineRefreshed = "https://cinesrc.st/api/playlist/refreshed_token.m3u8";
    const resCineRefresh = store.addVideoSource({
      serverName: "CineSrc",
      url: cineRefreshed,
    });
    expect(resCineRefresh.added).toBe(true);
    expect(store.getVideoSources().find((s) => s.serverName === "CineSrc")?.url).toBe(cineRefreshed);
    expect(store.isServerRefreshing("CineSrc")).toBe(false);
  });
});
