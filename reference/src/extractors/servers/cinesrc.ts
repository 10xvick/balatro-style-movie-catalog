import type { ServerExtractor, ExtractedMedia } from "../types";
import { parseHlsAudioTracks } from "../hlsParser";

export const cinesrcExtractor: ServerExtractor = {
  name: "CineSrc",
  matchesUrl(url: string): boolean {
    const lower = url.toLowerCase();
    return lower.includes("cinesrc.st") || lower.includes("cinesrc");
  },
  parseManifest(url: string, manifestContent: string): ExtractedMedia | null {
    const audioTracks = parseHlsAudioTracks(url, manifestContent, "CineSrc");
    return {
      videoUrl: url,
      audioTracks,
    };
  },
};
