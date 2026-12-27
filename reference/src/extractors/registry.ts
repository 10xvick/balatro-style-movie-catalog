import type { ServerExtractor } from "./types";

/**
 * Registry to load server extractors on-demand.
 * Keeps each server's extractor logic in their specific files that can be fetched dynamically.
 */
export async function getExtractor(serverName: string): Promise<ServerExtractor> {
  const normalized = (serverName || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  try {
    if (normalized.includes("vidrift")) {
      const mod = await import("./servers/vidrift");
      return mod.vidriftExtractor;
    }
    if (normalized.includes("cinesrc")) {
      const mod = await import("./servers/cinesrc");
      return mod.cinesrcExtractor;
    }
    if (normalized.includes("megaembed")) {
      const mod = await import("./servers/megaembed");
      return mod.megaembedExtractor;
    }
  } catch (error) {
    console.warn(`[Extractors] Failed dynamic import for ${serverName}:`, error);
  }

  const defMod = await import("./servers/default");
  return defMod.createDefaultExtractor(serverName);
}
