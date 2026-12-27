export interface VideoSource {
  serverName: string;
  url: string;
  headers?: Record<string, string>;
  title?: string;
  timestamp?: number;
  trackType?: "video";
  mimeType?: string;
  quality?: string;
  qualities?: string[];
}

export interface AudioTrack {
  language?: string;
  label?: string;
  sourceServer: string;
  serverName?: string;
  url: string;
  mimeType?: string;
  headers?: Record<string, string>;
  trackType?: "audio";
}

export interface SubtitleTrack {
  language?: string;
  label?: string;
  source: "embed" | "subdl" | "external";
  sourceServer: string;
  serverName?: string;
  url: string;
  mimeType?: string;
  headers?: Record<string, string>;
  trackType?: "subtitle";
}

export interface MediaSessionTracks {
  videoSources: VideoSource[];
  audioTracks: AudioTrack[];
  subtitles: SubtitleTrack[];
}

export function extractQuality(text: string): string | undefined {
  const match =
    text.match(/\b(2160p|1440p|1080p|720p|480p|360p|4k)\b/i) ||
    text.match(/(2160p|1440p|1080p|720p|480p|360p|4k)/i);
  if (match) {
    const q = match[1].toUpperCase();
    return q === "4K" ? "2160P" : q;
  }
  return undefined;
}

export const AUDIO_EXTENSIONS = [
  ".aac",
  ".mp3",
  ".m4a",
  ".wav",
  ".ogg",
  ".opus",
  ".flac",
  ".ac3",
  ".eac3",
];

export function isThumbnailUrl(url: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  const clean = lower.split(/[?#]/)[0];
  return (
    clean.includes("thumbnail") ||
    clean.includes("thumbnails") ||
    clean.includes("thumb") ||
    clean.includes("sprite") ||
    clean.includes("sprites") ||
    clean.includes("storyboard") ||
    clean.includes("preview.vtt") ||
    clean.includes("scrub") ||
    lower.includes("#xywh=") ||
    /(?:thumbnails?|thumbs?|sprites?|storyboard|preview|scrub)[^/]*\.vtt$/.test(clean)
  );
}

export function isAudioUrl(url: string): boolean {
  if (!url || isThumbnailUrl(url)) return false;
  const clean = url.split("?")[0].split("#")[0].toLowerCase();
  let path = clean;
  try {
    path = new URL(clean).pathname.toLowerCase();
  } catch {}
  if (AUDIO_EXTENSIONS.some((ext) => clean.endsWith(ext))) return true;
  if (
    path.includes("/audio") ||
    path.includes("audio_") ||
    path.includes("track_") ||
    path.includes("sound_")
  ) {
    return true;
  }
  if (/\/a\d+\.m3u8/.test(path)) {
    return true;
  }
  return false;
}

export function isSubtitleUrl(url: string): boolean {
  if (!url || isThumbnailUrl(url)) return false;
  const lower = url.toLowerCase();
  return (
    lower.endsWith(".vtt") ||
    lower.endsWith(".srt") ||
    lower.endsWith(".ass") ||
    lower.endsWith(".ssa") ||
    lower.endsWith(".ttml") ||
    lower.endsWith(".dfxp") ||
    lower.includes(".vtt?") ||
    lower.includes(".srt?") ||
    lower.includes(".ass?") ||
    lower.includes(".vtt#") ||
    lower.includes(".srt#") ||
    lower.includes("/subtitles") ||
    lower.includes("subtitles_") ||
    lower.includes("track_subtitle")
  );
}

export function isMediaSegment(url: string): boolean {
  if (!url) return false;
  let clean = url.split("?")[0].split("#")[0].toLowerCase();
  let path = clean;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {}

  const SEGMENT_EXTS = [".m4s", ".m4f", ".ts", ".init", ".cmfv", ".cmfa"];
  if (SEGMENT_EXTS.some((ext) => path.endsWith(ext))) {
    return true;
  }

  const filename = path.split("/").pop() || "";
  const SEGMENT_PATTERNS = [
    "chunk-",
    "segment-",
    "seg-",
    "init-",
    "init.mp4",
    "init.m4s",
    "-init.mp4",
    "frag-",
    "fragment-",
  ];
  if (SEGMENT_PATTERNS.some((pat) => filename.startsWith(pat) || path.includes("/" + pat))) {
    return true;
  }

  return false;
}

export function isVideoUrl(url: string, mimeType?: string): boolean {
  if (!url || isThumbnailUrl(url) || isSubtitleUrl(url) || isAudioUrl(url) || isMediaSegment(url)) return false;

  let clean = url.split("?")[0].split("#")[0].toLowerCase();
  let path = clean;
  try {
    path = new URL(url).pathname.toLowerCase();
  } catch {}

  // Exclude non-media document scripts and pages
  const EXCLUDED_PAGE_EXTS = [".php", ".html", ".htm", ".asp", ".aspx", ".jsp", ".js", ".css", ".json"];
  if (EXCLUDED_PAGE_EXTS.some((ext) => path.endsWith(ext))) {
    return false;
  }

  // Explicit check for known non-stream sandbox / iframe player endpoints lacking video extensions
  if (path.includes("/sandbox") || path.includes("/embed") || path.includes("/player")) {
    const hasMediaExt = [".m3u8", ".mpd", ".mp4", ".mkv", ".webm", ".flv", ".mov", ".m4v"].some(
      (ext) => path.endsWith(ext)
    );
    if (!hasMediaExt && (!mimeType || (!mimeType.includes("video/") && !mimeType.includes("mpegurl") && !mimeType.includes("dash")))) {
      return false;
    }
  }

  // Check known video extensions on clean path
  const VIDEO_EXTENSIONS = [".m3u8", ".mpd", ".mp4", ".mkv", ".webm", ".flv", ".mov", ".m4v"];
  if (VIDEO_EXTENSIONS.some((ext) => path.endsWith(ext))) {
    return true;
  }

  // Check streaming query indicators (e.g. /dash-mpd?blob=... or .m3u8 within query parameters)
  const lowerUrl = url.toLowerCase();
  if (
    lowerUrl.includes(".m3u8") ||
    lowerUrl.includes(".mpd") ||
    lowerUrl.includes("dash-mpd")
  ) {
    return true;
  }

  // Check MIME type
  if (mimeType) {
    const lowerMime = mimeType.toLowerCase();
    if (
      lowerMime.startsWith("video/") ||
      lowerMime.includes("application/x-mpegurl") ||
      lowerMime.includes("application/vnd.apple.mpegurl") ||
      lowerMime.includes("application/dash+xml")
    ) {
      return true;
    }
  }

  return false;
}

export const LANGUAGE_MAP: Record<string, { code: string; label: string }> = {
  en: { code: "en", label: "English" },
  eng: { code: "en", label: "English" },
  english: { code: "en", label: "English" },
  hi: { code: "hi", label: "Hindi" },
  hin: { code: "hi", label: "Hindi" },
  hindi: { code: "hi", label: "Hindi" },
  es: { code: "es", label: "Spanish" },
  spa: { code: "es", label: "Spanish" },
  spanish: { code: "es", label: "Spanish" },
  fr: { code: "fr", label: "French" },
  fre: { code: "fr", label: "French" },
  fra: { code: "fr", label: "French" },
  french: { code: "fr", label: "French" },
  de: { code: "de", label: "German" },
  ger: { code: "de", label: "German" },
  deu: { code: "de", label: "German" },
  german: { code: "de", label: "German" },
  it: { code: "it", label: "Italian" },
  ita: { code: "it", label: "Italian" },
  italian: { code: "it", label: "Italian" },
  pt: { code: "pt", label: "Portuguese" },
  por: { code: "pt", label: "Portuguese" },
  portuguese: { code: "pt", label: "Portuguese" },
  ru: { code: "ru", label: "Russian" },
  rus: { code: "ru", label: "Russian" },
  russian: { code: "ru", label: "Russian" },
  ar: { code: "ar", label: "Arabic" },
  ara: { code: "ar", label: "Arabic" },
  arabic: { code: "ar", label: "Arabic" },
  zh: { code: "zh", label: "Chinese" },
  chi: { code: "zh", label: "Chinese" },
  zho: { code: "zh", label: "Chinese" },
  chinese: { code: "zh", label: "Chinese" },
  ja: { code: "ja", label: "Japanese" },
  jpn: { code: "ja", label: "Japanese" },
  japanese: { code: "ja", label: "Japanese" },
  ko: { code: "ko", label: "Korean" },
  kor: { code: "ko", label: "Korean" },
  korean: { code: "ko", label: "Korean" },
};

export function inferSubtitleLanguage(url: string, existingLang?: string): string {
  if (existingLang && existingLang.trim().length > 0 && existingLang.toLowerCase() !== "und") {
    return existingLang.toLowerCase();
  }
  const cleanUrl = url.split("?")[0].split("#")[0].toLowerCase();
  for (const [key, info] of Object.entries(LANGUAGE_MAP)) {
    const regex = new RegExp(`(?:^|[/_.\\-?])${key}(?:$|[/_.\\-?])`, "i");
    if (regex.test(cleanUrl)) {
      return info.code;
    }
  }
  return "und";
}

export function inferSubtitleLabel(
  url: string,
  existingLabel?: string,
  serverName?: string,
): string {
  const trimmed = existingLabel?.trim();
  if (
    trimmed &&
    trimmed.toLowerCase() !== "subtitles" &&
    trimmed.toLowerCase() !== "subtitle" &&
    trimmed.toLowerCase() !== "und"
  ) {
    return trimmed;
  }

  let pathname = "";
  try {
    pathname = decodeURIComponent(new URL(url).pathname);
  } catch {
    pathname = decodeURIComponent(url.split("?")[0].split("#")[0]);
  }

  const segments = pathname.split("/").filter(Boolean);
  const lastSegment = segments[segments.length - 1] || "";
  const filename = lastSegment.replace(/\.[^/.]+$/, "");

  const isGeneric =
    !filename ||
    /^\d+$/.test(filename) ||
    /^subtitles?$/i.test(filename) ||
    /^index$/i.test(filename) ||
    /^track$/i.test(filename);

  if (!isGeneric) {
    const isCC = /CC|SDH/i.test(filename);
    const cleanName = filename.replace(/[_-]/g, " ").trim();
    return isCC && !/CC/i.test(cleanName) ? `${cleanName} (CC)` : cleanName;
  }

  // Check parent segments
  for (let i = segments.length - 2; i >= 0; i--) {
    const seg = segments[i].toLowerCase();
    for (const [key, info] of Object.entries(LANGUAGE_MAP)) {
      if (seg === key || seg.startsWith(`${key}_`) || seg.startsWith(`${key}-`)) {
        return serverName ? `${info.label} (${serverName})` : info.label;
      }
    }
  }

  const langCode = inferSubtitleLanguage(url);
  const info = Object.values(LANGUAGE_MAP).find((item) => item.code === langCode);
  if (info) {
    return serverName ? `${info.label} (${serverName})` : info.label;
  }

  return serverName ? `Subtitles (${serverName})` : "Subtitles";
}

export const UNSAFE_MEDIA_HEADERS = new Set([
  "range",
  "if-range",
  "if-match",
  "if-none-match",
  "if-modified-since",
  "if-unmodified-since",
  "accept-encoding",
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-type",
  "sec-fetch-dest",
  "sec-fetch-mode",
  "sec-fetch-site",
  "sec-fetch-user",
  "x-requested-with",
]);

export function sanitizeMediaHeaders(
  headers?: Record<string, string>,
): Record<string, string> | undefined {
  if (!headers) return undefined;
  const sanitized: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers)) {
    const lower = key.trim().toLowerCase();
    if (!UNSAFE_MEDIA_HEADERS.has(lower) && !lower.startsWith("sec-ch-ua")) {
      sanitized[key] = value;
    }
  }
  return Object.keys(sanitized).length > 0 ? sanitized : undefined;
}

export class MediaSessionStore {
  private videoSources: VideoSource[] = [];
  private audioTracks: AudioTrack[] = [];
  private subtitles: SubtitleTrack[] = [];
  private refreshingServers = new Set<string>();

  constructor(initialTracks?: Partial<MediaSessionTracks>) {
    if (initialTracks) {
      if (Array.isArray(initialTracks.videoSources)) {
        this.videoSources = initialTracks.videoSources.map((v) => ({ ...v }));
      }
      if (Array.isArray(initialTracks.audioTracks)) {
        this.audioTracks = initialTracks.audioTracks.map((a) => ({
          ...a,
          serverName: a.serverName || a.sourceServer,
        }));
      }
      if (Array.isArray(initialTracks.subtitles)) {
        this.subtitles = initialTracks.subtitles.map((s) => ({
          ...s,
          serverName: s.serverName || s.sourceServer,
        }));
      }
    }
  }

  public markServerRefreshing(serverName: string): void {
    if (serverName) {
      this.refreshingServers.add(serverName.toLowerCase());
    }
  }

  public isServerRefreshing(serverName: string): boolean {
    return serverName ? this.refreshingServers.has(serverName.toLowerCase()) : false;
  }

  /**
   * Adds a video source if no video source for this server exists yet.
   * If a video stream already exists for this server, updates its qualities and returns added: false.
   * Also upgrades the stream URL to master playlist if a master playlist is intercepted later.
   */
  public addVideoSource(source: {
    serverName: string;
    url: string;
    headers?: Record<string, string>;
    title?: string;
    timestamp?: number;
    mimeType?: string;
    quality?: string;
    qualities?: string[];
  }): { added: boolean; source: VideoSource } {
    if (!source || !source.url || isThumbnailUrl(source.url)) {
      return { added: false, source: null as any };
    }
    const existing = this.videoSources.find(
      (v) => v.serverName.toLowerCase() === source.serverName.toLowerCase(),
    );

    const sanitizedHeaders = sanitizeMediaHeaders(source.headers);
    if (isAudioUrl(source.url)) {
      this.addAudioTrack({
        sourceServer: source.serverName,
        serverName: source.serverName,
        url: source.url,
        headers: sanitizedHeaders,
        mimeType: source.mimeType,
        label: source.title,
      });
      return { added: false, source: existing || ({ ...source, headers: sanitizedHeaders, trackType: "video" } as VideoSource) };
    }

    if (isSubtitleUrl(source.url)) {
      this.addSubtitleTrack({
        sourceServer: source.serverName,
        serverName: source.serverName,
        url: source.url,
        headers: sanitizedHeaders,
        mimeType: source.mimeType,
      });
      return { added: false, source: existing || ({ ...source, headers: sanitizedHeaders, trackType: "video" } as VideoSource) };
    }

    if (!isVideoUrl(source.url, source.mimeType)) {
      return { added: false, source: null as any };
    }

    const detectedQuality =
      extractQuality(source.url) ||
      (source.title ? extractQuality(source.title) : undefined);

    if (existing) {
      if (detectedQuality) {
        if (!existing.qualities) {
          existing.qualities = [];
        }
        if (!existing.qualities.includes(detectedQuality)) {
          existing.qualities.push(detectedQuality);
        }
      }
      // If incoming stream is an explicit master playlist and existing is not, upgrade the primary URL
      const isExplicitMaster =
        (/\bmaster\b/i.test(source.url) || /\/master\.m3u8/i.test(source.url) || /\/manifest\.m3u8/i.test(source.url) || /\.mpd(\?|$)/i.test(source.url)) &&
        !isAudioUrl(source.url) &&
        !isSubtitleUrl(source.url);
      const existingIsExplicitMaster =
        /\bmaster\b/i.test(existing.url) || /\/master\.m3u8/i.test(existing.url) || /\/manifest\.m3u8/i.test(existing.url) || /\.mpd(\?|$)/i.test(existing.url);

      const isSubVariantRendition = /\b(1080p|720p|480p|360p|240p)\.m3u8\b/i.test(source.url) && !isExplicitMaster;
      const isRefreshing = this.isServerRefreshing(source.serverName);

      let updated = false;
      if (isRefreshing && !isSubVariantRendition) {
        this.refreshingServers.delete(source.serverName.toLowerCase());
        existing.url = source.url;
        if (sanitizedHeaders) {
          existing.headers = sanitizedHeaders;
        }
        existing.timestamp = source.timestamp || Date.now();
        updated = true;
      } else if (isExplicitMaster && !existingIsExplicitMaster) {
        existing.url = source.url;
        if (sanitizedHeaders) {
          existing.headers = sanitizedHeaders;
        }
        existing.timestamp = source.timestamp || Date.now();
        updated = true;
      } else if (isExplicitMaster && existingIsExplicitMaster && source.url !== existing.url) {
        // Refreshed stream token or updated master manifest for active server
        existing.url = source.url;
        if (sanitizedHeaders) {
          existing.headers = sanitizedHeaders;
        }
        existing.timestamp = source.timestamp || Date.now();
        updated = true;
      }

      return { added: updated, source: existing };
    }

    const qualities = source.qualities ? [...source.qualities] : [];
    if (detectedQuality && !qualities.includes(detectedQuality)) {
      qualities.push(detectedQuality);
    }

    const newSource: VideoSource = {
      serverName: source.serverName,
      url: source.url,
      headers: sanitizedHeaders,
      title: source.title,
      timestamp: source.timestamp || Date.now(),
      trackType: "video",
      mimeType: source.mimeType,
      quality: source.quality || detectedQuality,
      qualities,
    };

    this.videoSources.push(newSource);
    return { added: true, source: newSource };
  }

  public addAudioTrack(track: {
    language?: string;
    label?: string;
    sourceServer: string;
    serverName?: string;
    url: string;
    mimeType?: string;
    headers?: Record<string, string>;
  }): { added: boolean; track: AudioTrack } {
    if (!track || !track.url || isThumbnailUrl(track.url)) {
      return { added: false, track: null as any };
    }
    const serverName = track.serverName || track.sourceServer;
    const existing = this.audioTracks.find(
      (a) =>
        a.url === track.url &&
        a.sourceServer.toLowerCase() === track.sourceServer.toLowerCase(),
    );

    if (existing) {
      return { added: false, track: existing };
    }

    const sanitizedHeaders = sanitizeMediaHeaders(track.headers);
    const newTrack: AudioTrack = {
      language: track.language,
      label: track.label || (track.language ? `Audio (${track.language})` : "Audio"),
      sourceServer: track.sourceServer,
      serverName,
      url: track.url,
      mimeType: track.mimeType,
      headers: sanitizedHeaders,
      trackType: "audio",
    };

    this.audioTracks.push(newTrack);
    return { added: true, track: newTrack };
  }

  public addSubtitleTrack(track: {
    language?: string;
    label?: string;
    source?: "embed" | "subdl" | "external";
    sourceServer: string;
    serverName?: string;
    url: string;
    mimeType?: string;
    headers?: Record<string, string>;
  }): { added: boolean; track: SubtitleTrack } {
    if (!track || !track.url || isThumbnailUrl(track.url)) {
      return { added: false, track: null as any };
    }
    const serverName = track.serverName || track.sourceServer;
    const existing = this.subtitles.find((s) => s.url === track.url);

    if (existing) {
      return { added: false, track: existing };
    }

    const source =
      track.source ||
      (track.sourceServer.toLowerCase() === "subdl" ||
      serverName.toLowerCase() === "subdl"
        ? "subdl"
        : "external");

    const inferredLang = inferSubtitleLanguage(track.url, track.language);
    const inferredLabel = inferSubtitleLabel(track.url, track.label, serverName);

    const sanitizedHeaders = sanitizeMediaHeaders(track.headers);
    const newTrack: SubtitleTrack = {
      language: inferredLang !== "und" ? inferredLang : track.language,
      label: inferredLabel,
      source,
      sourceServer: track.sourceServer,
      serverName,
      url: track.url,
      mimeType: track.mimeType || "text/vtt",
      headers: sanitizedHeaders,
      trackType: "subtitle",
    };

    this.subtitles.push(newTrack);
    return { added: true, track: newTrack };
  }

  public getDisambiguatedSubtitles(): SubtitleTrack[] {
    const counts = new Map<string, number>();
    const seen = new Map<string, number>();
    for (const sub of this.subtitles) {
      const base = sub.label || "Subtitles";
      counts.set(base, (counts.get(base) || 0) + 1);
    }
    return this.subtitles.map((sub) => {
      const base = sub.label || "Subtitles";
      const total = counts.get(base) || 0;
      if (total <= 1) return sub;
      const index = (seen.get(base) || 0) + 1;
      seen.set(base, index);
      return {
        ...sub,
        label: `${base} (${index})`,
      };
    });
  }

  public getVideoSources(): VideoSource[] {
    return [...this.videoSources];
  }

  public getAudioTracks(): AudioTrack[] {
    return [...this.audioTracks];
  }

  public getSubtitles(): SubtitleTrack[] {
    return this.getDisambiguatedSubtitles();
  }

  public getAllTracks(): Array<VideoSource | AudioTrack | SubtitleTrack> {
    return [...this.videoSources, ...this.audioTracks, ...this.getSubtitles()];
  }

  public clear(): void {
    this.videoSources = [];
    this.audioTracks = [];
    this.subtitles = [];
  }

  public toJSON(): MediaSessionTracks {
    return {
      videoSources: this.videoSources.map((v) => ({ ...v })),
      audioTracks: this.audioTracks.map((a) => ({ ...a })),
      subtitles: this.getSubtitles().map((s) => ({ ...s })),
    };
  }
}
