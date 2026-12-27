import type { AudioTrack, SubtitleTrack } from "../services/mediaSessionStore";

export interface ExtractorContext {
  id: number;
  type: "movie" | "tv";
  season: number;
  episode: number;
}

export interface ExtractedMedia {
  videoUrl?: string;
  audioTracks?: AudioTrack[];
  subtitles?: SubtitleTrack[];
  headers?: Record<string, string>;
  mimeType?: string;
}

export interface ServerExtractor {
  name: string;
  /** Sandbox override (e.g. false for anti-sandbox hosts) */
  sandbox?: boolean | string;
  /** Permissions policy allow header */
  allow?: string;
  /** Custom default request headers */
  headers?: Record<string, string>;
  /** Check if URL belongs to this server */
  matchesUrl?(url: string): boolean;
  /** Inspect and extract multi-audio / subtitle tracks from manifest */
  parseManifest?(url: string, manifestContent: string): ExtractedMedia | null;
}
