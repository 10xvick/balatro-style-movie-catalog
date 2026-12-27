import type { ServerExtractor, ExtractedMedia } from "../types";
import { parseHlsAudioTracks } from "../hlsParser";

export const vidriftExtractor: ServerExtractor = {
  name: "VidRift",
  headers: {
    Referer: "https://embed.vidrift.net/",
    Origin: "https://embed.vidrift.net",
  },
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return lower.includes("vidrift.net") || lower.includes("vividstone.top");
  },
  parseManifest(url: string, manifestContent: string): ExtractedMedia | null {
    const audioTracks = parseHlsAudioTracks(url, manifestContent, "VidRift");
    return {
      videoUrl: url,
      audioTracks,
      headers: {
        Referer: "https://embed.vidrift.net/",
        Origin: "https://embed.vidrift.net",
      },
    };
  },
};
