import type { AudioTrack } from "../services/mediaSessionStore";

/**
 * Parses RFC 8216 HLS Multivariant Master Playlists to extract all declared
 * alternate and multi-language audio renditions (#EXT-X-MEDIA:TYPE=AUDIO).
 */
export function parseHlsAudioTracks(
  masterUrl: string,
  manifestContent: string,
  serverName: string,
): AudioTrack[] {
  if (!manifestContent || !manifestContent.includes("TYPE=AUDIO")) return [];

  const lines = manifestContent.split("\n");
  const tracks: AudioTrack[] = [];
  const seenUrls = new Set<string>();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("#EXT-X-MEDIA:") && line.includes("TYPE=AUDIO")) {
      const uriMatch = line.match(/URI=["']?([^"',\s]+)["']?/i);
      const nameMatch = line.match(/NAME=["']?([^"',]+)["']?/i);
      const langMatch = line.match(/LANGUAGE=["']?([^"',]+)["']?/i);

      if (uriMatch && uriMatch[1]) {
        const rawUri = uriMatch[1];
        let resolved = rawUri;
        try {
          resolved = new URL(rawUri, masterUrl).toString();
        } catch {
          const base = masterUrl.split("?")[0];
          const lastSlash = base.lastIndexOf("/");
          resolved = lastSlash >= 0 ? base.slice(0, lastSlash + 1) + rawUri : rawUri;
        }

        if (seenUrls.has(resolved)) continue;
        seenUrls.add(resolved);

        const label = nameMatch ? nameMatch[1] : undefined;
        const language = langMatch ? langMatch[1] : undefined;

        tracks.push({
          url: resolved,
          sourceServer: serverName,
          serverName,
          label: label || (language ? `Audio (${language})` : "Audio"),
          language,
          mimeType: "application/x-mpegurl",
          trackType: "audio",
        });
      }
    }
  }

  return tracks;
}
