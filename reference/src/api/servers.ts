import serverConfigJson from "./servers.json";
import { sortServersByStreamTime } from "./serverMemory";

export interface ServerExtractionConfig {
  /**
   * Iframe sandbox configuration:
   * - false: omit sandbox attribute (for anti-sandbox embed hosts like MegaEmbed)
   * - string: custom sandbox permissions
   * - undefined / true: defaults to "allow-scripts allow-same-origin allow-forms allow-presentation"
   */
  sandbox?: boolean | string;

  /**
   * Permissions policy for iframe allow attribute (defaults to "autoplay; encrypted-media")
   */
  allow?: string;

  /**
   * Custom request headers required when requesting media or loading embed
   */
  headers?: Record<string, string>;

  /**
   * Custom URL matching patterns for stream classification
   */
  patterns?: {
    /** Regex patterns to associate streams with this server */
    include?: string[];
    /** Regex patterns to ignore or discard */
    exclude?: string[];
  };

  /**
   * Optional script injected into iframe head before page scripts execute
   */
  injectionScript?: string;
}

export interface ServerConfig {
  name: string;
  movie: string;
  tv: string;
  extractable: boolean;
  successRate?: string;
  streamType?: string;
  autoplayStrategy?: string;
  extraction?: ServerExtractionConfig;
}

export interface ServersFileSchema {
  streamable: ServerConfig[];
  embedOnly: ServerConfig[];
}

export const DEFAULT_REMOTE_SERVERS_URL =
  "https://10xvick.github.io/apps/civet/servers.json";

const bundledConfig: ServersFileSchema = serverConfigJson as ServersFileSchema;

let activeServersSchema: ServersFileSchema = {
  streamable: [...bundledConfig.streamable],
  embedOnly: [...bundledConfig.embedOnly],
};

export const allServerConfigs: ServerConfig[] = [
  ...activeServersSchema.streamable,
  ...activeServersSchema.embedOnly,
];
export const streamableServers: ServerConfig[] = allServerConfigs.filter(
  (s) => s.extractable,
);
export const embedOnlyServers: ServerConfig[] = allServerConfigs.filter(
  (s) => !s.extractable,
);

function applyServerConfigs(schema: ServersFileSchema): void {
  activeServersSchema = {
    streamable: [...schema.streamable],
    embedOnly: [...schema.embedOnly],
  };

  allServerConfigs.length = 0;
  allServerConfigs.push(
    ...activeServersSchema.streamable,
    ...activeServersSchema.embedOnly,
  );

  streamableServers.length = 0;
  streamableServers.push(...allServerConfigs.filter((s) => s.extractable));

  embedOnlyServers.length = 0;
  embedOnlyServers.push(...allServerConfigs.filter((s) => !s.extractable));
}

export function resetServerConfigs(): void {
  applyServerConfigs(bundledConfig);
}

export function getServerConfigs(): {
  streamable: ServerConfig[];
  embedOnly: ServerConfig[];
} {
  return {
    streamable: [...activeServersSchema.streamable],
    embedOnly: [...activeServersSchema.embedOnly],
  };
}

export function getAllServerConfigs(): ServerConfig[] {
  return [...allServerConfigs];
}

export function isValidServerConfig(c: unknown): c is ServerConfig {
  if (!c || typeof c !== "object") return false;
  const item = c as Record<string, unknown>;
  return (
    typeof item.name === "string" &&
    item.name.trim().length > 0 &&
    typeof item.movie === "string" &&
    typeof item.tv === "string" &&
    typeof item.extractable === "boolean"
  );
}

export function isValidServersFileSchema(data: unknown): data is ServersFileSchema {
  if (!data || typeof data !== "object") return false;
  const schema = data as Record<string, unknown>;
  if (!Array.isArray(schema.streamable) || !Array.isArray(schema.embedOnly)) {
    return false;
  }
  return (
    schema.streamable.every(isValidServerConfig) &&
    schema.embedOnly.every(isValidServerConfig)
  );
}

export async function fetchRemoteServerConfigs(
  url: string = DEFAULT_REMOTE_SERVERS_URL,
): Promise<boolean> {
  if (typeof fetch === "undefined") {
    applyServerConfigs(bundledConfig);
    return false;
  }

  try {
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) {
      applyServerConfigs(bundledConfig);
      return false;
    }
    const data = await res.json();
    if (!isValidServersFileSchema(data)) {
      applyServerConfigs(bundledConfig);
      return false;
    }

    applyServerConfigs(data);
    return true;
  } catch {
    applyServerConfigs(bundledConfig);
    return false;
  }
}

export interface Server {
  name: string;
  url: string;
  extractable: boolean;
  successRate?: string;
  streamType?: string;
  autoplayStrategy?: string;
  extraction?: ServerExtractionConfig;
  status?: "verified" | "online" | "untested" | "offline";
  latencyMs?: number;
}

function getOrigin(urlTemplate: string): string {
  try {
    const sample = urlTemplate
      .replace(/\{id\}/g, "550")
      .replace(/\{season\}/g, "1")
      .replace(/\{episode\}/g, "1");
    return new URL(sample).origin;
  } catch {
    return urlTemplate;
  }
}

// Component-level server latency & reachability probe
// Starts test concurrently for every server with a generous 60s timeout.
// When a server passes, calls onPass with its latency in milliseconds.
export function probeServerAvailability(
  onPass: (name: string, latencyMs: number) => void
): () => void {
  if (typeof window === "undefined" || typeof fetch === "undefined") {
    return () => {};
  }

  const controller = new AbortController();

  // Launch tests concurrently for all servers (prioritizing streamable)
  allServerConfigs.forEach((item) => {
    (async () => {
      if (controller.signal.aborted) return;
      const origin = getOrigin(item.movie);
      const itemCtrl = new AbortController();
      const timer = window.setTimeout(() => itemCtrl.abort(), 60000);
      const t0 = performance.now();
      try {
        await fetch(origin, {
          mode: "no-cors",
          cache: "no-store",
          signal: itemCtrl.signal,
        });
        window.clearTimeout(timer);
        if (controller.signal.aborted) return;
        const latencyMs = Math.round(performance.now() - t0);
        onPass(item.name, latencyMs);
      } catch {
        window.clearTimeout(timer);
        // Do not mark dead; slow or blocked servers remain in their pending/initial state
      }
    })().catch(() => {});
  });

  return () => {
    controller.abort();
  };
}

export function getServers(
  id: number,
  type: "movie" | "tv",
  season = 1,
  episode = 1,
  healthMap?: Record<string, { latencyMs: number }>,
  _includeDead = false,
): Server[] {
  const configs = allServerConfigs;
  const mapped = configs.map((item) => {
    const template = type === "tv" ? item.tv : item.movie;
    const url = template
      .replace(/\{id\}/g, String(id))
      .replace(/\{season\}/g, String(season))
      .replace(/\{episode\}/g, String(episode));

    const health = healthMap ? healthMap[item.name] : undefined;
    return {
      name: item.name,
      url,
      extractable: item.extractable,
      successRate: item.successRate,
      streamType: item.streamType,
      autoplayStrategy: item.autoplayStrategy,
      extraction: item.extraction,
      status: (health ? "online" : "untested") as Server["status"],
      latencyMs: health?.latencyMs,
    };
  });
  return sortServersByStreamTime(mapped);
}

export function getGroupedServers(
  id: number,
  type: "movie" | "tv",
  season = 1,
  episode = 1,
  healthMap?: Record<string, { latencyMs: number }>
): { streamable: Server[]; embedOnly: Server[] } {
  const all = getServers(id, type, season, episode, healthMap);
  return {
    streamable: all.filter((s) => s.extractable),
    embedOnly: all.filter((s) => !s.extractable),
  };
}
