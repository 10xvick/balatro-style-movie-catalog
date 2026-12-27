import type { ServerExtractor, ExtractedMedia } from "../types";
import { parseHlsAudioTracks } from "../hlsParser";

export function createDefaultExtractor(serverName: string): ServerExtractor {
  return {
    name: serverName,
    parseManifest(url: string, manifestContent: string): ExtractedMedia | null {
      const audioTracks = parseHlsAudioTracks(url, manifestContent, serverName);
      return {
        videoUrl: url,
        audioTracks,
      };
    },
  };
}
