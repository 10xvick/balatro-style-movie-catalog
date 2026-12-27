import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fetchRemoteServerConfigs,
  getServerConfigs,
  getAllServerConfigs,
  allServerConfigs,
  getServers,
  resetServerConfigs,
  DEFAULT_REMOTE_SERVERS_URL,
  type ServersFileSchema,
} from "../api/servers";
import bundledServersJson from "../api/servers.json";

describe("Dynamic Remote Server Configuration Loader", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetServerConfigs();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetServerConfigs();
  });

  it("defaults to bundled configuration when no remote config is loaded", () => {
    const configs = getServerConfigs();
    const allConfigs = getAllServerConfigs();

    expect(configs.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(configs.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
    expect(allConfigs.length).toBe(bundledServersJson.streamable.length + bundledServersJson.embedOnly.length);
    expect(allServerConfigs.length).toBe(allConfigs.length);

    // Verify servers list generated from getServers() matches bundled
    const servers = getServers(550, "movie");
    expect(servers.length).toBe(allConfigs.length);
    expect(servers[0].name).toBe(allConfigs[0].name);
  });

  it("updates active configuration when valid remote JSON is fetched", async () => {
    const mockRemoteSchema: ServersFileSchema = {
      streamable: [
        {
          name: "RemoteDirectAlpha",
          movie: "https://alpha.stream.example/movie/{id}",
          tv: "https://alpha.stream.example/tv/{id}/{season}/{episode}",
          extractable: true,
          streamType: "hls",
          autoplayStrategy: "native",
        },
        {
          name: "RemoteDirectBeta",
          movie: "https://beta.stream.example/movie/{id}",
          tv: "https://beta.stream.example/tv/{id}/{season}/{episode}",
          extractable: true,
          streamType: "mp4",
        },
      ],
      embedOnly: [
        {
          name: "RemoteEmbedOnlyGamma",
          movie: "https://gamma.embed.example/movie/{id}",
          tv: "https://gamma.embed.example/tv/{id}/{season}/{episode}",
          extractable: false,
        },
      ],
    };

    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      expect(url).toBe("https://custom.config.example/servers.json");
      return {
        ok: true,
        json: async () => mockRemoteSchema,
      };
    });

    const success = await fetchRemoteServerConfigs("https://custom.config.example/servers.json");
    expect(success).toBe(true);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(2);
    expect(active.streamable[0].name).toBe("RemoteDirectAlpha");
    expect(active.streamable[1].name).toBe("RemoteDirectBeta");
    expect(active.embedOnly.length).toBe(1);
    expect(active.embedOnly[0].name).toBe("RemoteEmbedOnlyGamma");

    const all = getAllServerConfigs();
    expect(all.length).toBe(3);
    expect(allServerConfigs.length).toBe(3);

    const servers = getServers(777, "movie");
    expect(servers.length).toBe(3);
    expect(servers.map((s) => s.name)).toContain("RemoteDirectAlpha");
    expect(servers.map((s) => s.name)).toContain("RemoteDirectBeta");
    expect(servers.map((s) => s.name)).toContain("RemoteEmbedOnlyGamma");
  });

  it("uses DEFAULT_REMOTE_SERVERS_URL when no URL argument is provided", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        streamable: [
          {
            name: "DefaultUrlServer",
            movie: "https://def.stream.example/movie/{id}",
            tv: "https://def.stream.example/tv/{id}/{season}/{episode}",
            extractable: true,
          },
        ],
        embedOnly: [],
      }),
    });

    const success = await fetchRemoteServerConfigs();
    expect(success).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledWith(DEFAULT_REMOTE_SERVERS_URL, expect.any(Object));

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(1);
    expect(active.streamable[0].name).toBe("DefaultUrlServer");
  });

  it("falls back gracefully to bundled configuration on network error", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network offline"));

    const success = await fetchRemoteServerConfigs("https://offline.example/servers.json");
    expect(success).toBe(false);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(active.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
    expect(getAllServerConfigs().length).toBe(bundledServersJson.streamable.length + bundledServersJson.embedOnly.length);
  });

  it("falls back gracefully to bundled configuration on HTTP error", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
    });

    const success = await fetchRemoteServerConfigs("https://notfound.example/servers.json");
    expect(success).toBe(false);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(active.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
  });

  it("falls back gracefully to bundled configuration on invalid JSON content", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => {
        throw new SyntaxError("Unexpected token < in JSON at position 0");
      },
    });

    const success = await fetchRemoteServerConfigs("https://invalid-json.example/servers.json");
    expect(success).toBe(false);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(active.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
  });

  it("falls back gracefully to bundled configuration on schema violation (missing arrays)", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        streamable: "invalid-not-array",
        embedOnly: null,
      }),
    });

    const success = await fetchRemoteServerConfigs("https://bad-schema.example/servers.json");
    expect(success).toBe(false);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(active.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
  });

  it("falls back gracefully to bundled configuration on invalid server object schema", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        streamable: [
          {
            name: "IncompleteServer",
            // missing movie, tv, extractable
          },
        ],
        embedOnly: [],
      }),
    });

    const success = await fetchRemoteServerConfigs("https://bad-item.example/servers.json");
    expect(success).toBe(false);

    const active = getServerConfigs();
    expect(active.streamable.length).toBe(bundledServersJson.streamable.length);
    expect(active.embedOnly.length).toBe(bundledServersJson.embedOnly.length);
  });
});
