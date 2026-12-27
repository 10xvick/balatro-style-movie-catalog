import { describe, it, expect, beforeEach, vi } from "vitest";
import worker, {
  handlePing,
  handleStats,
  getTmdbCacheTtl,
  isAllowedOrigin,
  getCorsHeaders,
  type Env,
  type D1Database,
} from "../../cloudflare-analytics/src/index";

// Lightweight in-memory D1 mock
interface DeviceRecord {
  device_id: string;
  country: string;
  total_runtime_seconds: number;
  last_seen_at: number;
  platform: string;
  app_version: string;
}

function createMockD1Database() {
  const store = new Map<string, DeviceRecord>();

  return {
    _store: store,
    prepare(sql: string) {
      let boundArgs: any[] = [];
      const normalizedSql = sql.replace(/\s+/g, " ").trim();

      const stmt = {
        bind(...args: any[]) {
          boundArgs = args;
          return stmt;
        },
        async run() {
          if (normalizedSql.includes("INSERT INTO devices")) {
            const [deviceId, country, runtimeSeconds, now, platform, appVersion] = boundArgs;
            const existing = store.get(deviceId);
            if (!existing) {
              store.set(deviceId, {
                device_id: deviceId,
                country: country || "UNKNOWN",
                total_runtime_seconds: runtimeSeconds || 0,
                last_seen_at: now,
                platform: platform || "unknown",
                app_version: appVersion || "unknown",
              });
            } else {
              if (country && country !== "UNKNOWN") existing.country = country;
              existing.total_runtime_seconds += (runtimeSeconds || 0);
              existing.last_seen_at = now;
              if (platform && platform !== "unknown") existing.platform = platform;
              if (appVersion && appVersion !== "unknown") existing.app_version = appVersion;
            }
            return { success: true };
          }
          return { success: true };
        },
        async first<T = unknown>(): Promise<T | null> {
          if (normalizedSql.includes("COUNT(*) AS count FROM devices WHERE last_seen_at >")) {
            const minTime = boundArgs[0] as number;
            let count = 0;
            for (const record of store.values()) {
              if (record.last_seen_at > minTime) count++;
            }
            return { count } as unknown as T;
          }
          if (normalizedSql.includes("COUNT(*) AS count FROM devices")) {
            return { count: store.size } as unknown as T;
          }
          if (normalizedSql.includes("SUM(total_runtime_seconds)")) {
            let totalSec = 0;
            for (const record of store.values()) {
              totalSec += record.total_runtime_seconds;
            }
            return { hours: Math.round((totalSec / 3600.0) * 100) / 100 } as unknown as T;
          }
          return null;
        },
        async all<T = unknown>(): Promise<{ results: T[] }> {
          if (normalizedSql.includes("GROUP BY country")) {
            const countryMap = new Map<string, { count: number; seconds: number }>();
            for (const record of store.values()) {
              const entry = countryMap.get(record.country) || { count: 0, seconds: 0 };
              entry.count++;
              entry.seconds += record.total_runtime_seconds;
              countryMap.set(record.country, entry);
            }
            const results = Array.from(countryMap.entries()).map(([country, stats]) => ({
              country,
              count: stats.count,
              hours: Math.round((stats.seconds / 3600.0) * 100) / 100,
            }));
            return { results } as unknown as { results: T[] };
          }
          if (normalizedSql.includes("GROUP BY platform")) {
            const platformMap = new Map<string, number>();
            for (const record of store.values()) {
              platformMap.set(record.platform, (platformMap.get(record.platform) || 0) + 1);
            }
            const results = Array.from(platformMap.entries()).map(([platform, count]) => ({
              platform,
              count,
            }));
            return { results } as unknown as { results: T[] };
          }
          return { results: [] };
        },
      };

      return stmt;
    },
  } as unknown as D1Database & { _store: Map<string, DeviceRecord> };
}

describe("Cloudflare Analytics Worker", () => {
  let mockDb: ReturnType<typeof createMockD1Database>;
  let env: Env;

  beforeEach(() => {
    mockDb = createMockD1Database();
    env = {
      DB: mockDb,
      ADMIN_KEY: "test_secret_admin_key",
    };
  });

  it("handles CORS OPTIONS pre-flight request", async () => {
    const req = new Request("https://worker.test/api/analytics/ping", {
      method: "OPTIONS",
    });
    const res = await worker.fetch(req, env);
    expect(res.status).toBe(204);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("successfully ingests a ping and creates a new device record with country", async () => {
    const req = new Request("https://worker.test/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId: "dev_user_1",
        runtimeSeconds: 300,
        platform: "android_tv",
        appVersion: "1.0.8",
      }),
    });

    const res = await handlePing(req, env, "US", 1700000000000);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.recordedRuntime).toBe(300);

    const stored = mockDb._store.get("dev_user_1");
    expect(stored).toBeDefined();
    expect(stored?.country).toBe("US");
    expect(stored?.total_runtime_seconds).toBe(300);
    expect(stored?.platform).toBe("android_tv");
    expect(stored?.last_seen_at).toBe(1700000000000);
  });

  it("accumulates total_runtime_seconds on subsequent pings from the same device (UPSERT) and preserves known country", async () => {
    const req1 = new Request("https://worker.test/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: "dev_user_repeat", runtimeSeconds: 400 }),
    });
    await handlePing(req1, env, "CA", 1700000001000);

    const req2 = new Request("https://worker.test/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: "dev_user_repeat", runtimeSeconds: 600 }),
    });
    // Subsequent ping with UNKNOWN country header should not overwrite "CA"
    await handlePing(req2, env, "UNKNOWN", 1700000002000);

    expect(mockDb._store.size).toBe(1);
    const stored = mockDb._store.get("dev_user_repeat");
    expect(stored?.total_runtime_seconds).toBe(1000);
    expect(stored?.last_seen_at).toBe(1700000002000);
    expect(stored?.country).toBe("CA");
  });

  it("rejects invalid pings with 400 status", async () => {
    // Missing deviceId
    const reqNoDevice = new Request("https://worker.test/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ runtimeSeconds: 100 }),
    });
    const res1 = await handlePing(reqNoDevice, env, "US");
    expect(res1.status).toBe(400);

    // Negative runtime
    const reqNegative = new Request("https://worker.test/api/analytics/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId: "valid_id", runtimeSeconds: -50 }),
    });
    const res2 = await handlePing(reqNegative, env, "US");
    expect(res2.status).toBe(400);
  });

  it("enforces authentication on GET /api/analytics/stats", async () => {
    const urlUnauthorized = new URL("https://worker.test/api/analytics/stats");
    const reqUnauthorized = new Request(urlUnauthorized.toString(), { method: "GET" });
    const resAuthFailed = await handleStats(reqUnauthorized, env, urlUnauthorized);
    expect(resAuthFailed.status).toBe(401);

    const urlAuthorized = new URL("https://worker.test/api/analytics/stats?key=test_secret_admin_key");
    const reqAuthorized = new Request(urlAuthorized.toString(), { method: "GET" });
    const resAuthSuccess = await handleStats(reqAuthorized, env, urlAuthorized);
    expect(resAuthSuccess.status).toBe(200);

    const data = await resAuthSuccess.json();
    expect(data.totalDevices).toBeDefined();
    expect(data.totalRuntimeHours).toBeDefined();
    expect(data.countries).toBeDefined();
  });

  describe("TMDB Edge Proxy & Caching", () => {
    it("computes correct cache TTL per path domain", () => {
      expect(getTmdbCacheTtl("/trending/all/week")).toBe(14400); // 4 hours
      expect(getTmdbCacheTtl("/discover/movie")).toBe(14400); // 4 hours
      expect(getTmdbCacheTtl("/genre/movie/list")).toBe(86400); // 24 hours
      expect(getTmdbCacheTtl("/search/multi")).toBe(86400); // 24 hours
      expect(getTmdbCacheTtl("/configuration")).toBe(86400); // 24 hours
      expect(getTmdbCacheTtl("/movie/550")).toBe(604800); // 7 days
      expect(getTmdbCacheTtl("/tv/1399/season/1")).toBe(604800); // 7 days
      expect(getTmdbCacheTtl("/person/287")).toBe(604800); // 7 days
      expect(getTmdbCacheTtl("/collection/10")).toBe(604800); // 7 days
      expect(getTmdbCacheTtl("/unknown/endpoint")).toBe(3600); // 1 hour
    });

    it("rejects non-GET requests to /api/tmdb with 405", async () => {
      const postReq = new Request("https://worker.test/api/tmdb/movie/550", {
        method: "POST",
      });
      const res = await worker.fetch(postReq, env);
      expect(res.status).toBe(405);
    });

    it("rejects missing subpath with 400", async () => {
      const badReq = new Request("https://worker.test/api/tmdb", { method: "GET" });
      const res = await worker.fetch(badReq, env);
      expect(res.status).toBe(400);
    });

    it("proxies GET request, injects TMDB API key, and sets caching headers", async () => {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 550, title: "Fight Club" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
      );

      const req = new Request("https://worker.test/api/tmdb/movie/550?language=en-US", {
        method: "GET",
      });
      const res = await worker.fetch(req, env);

      expect(res.status).toBe(200);
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
      expect(res.headers.get("Cache-Control")).toContain("max-age=604800");
      expect(res.headers.get("X-Civet-Cache")).toBe("MISS");

      const body = await res.json();
      expect(body.title).toBe("Fight Club");

      // Verify upstream URL was called with injected api_key
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const upstreamCallUrl = new URL(fetchSpy.mock.calls[0][0] as string);
      expect(upstreamCallUrl.origin).toBe("https://api.themoviedb.org");
      expect(upstreamCallUrl.pathname).toBe("/3/movie/550");
      expect(upstreamCallUrl.searchParams.get("api_key")).toBeDefined();
      expect(upstreamCallUrl.searchParams.get("language")).toBe("en-US");

      fetchSpy.mockRestore();
    });

    it("verifies origin whitelist validation logic", () => {
      // Allowed origins
      expect(isAllowedOrigin(null)).toBe(true);
      expect(isAllowedOrigin(undefined)).toBe(true);
      expect(isAllowedOrigin("null")).toBe(true);
      expect(isAllowedOrigin("file:///android_asset/index.html")).toBe(true);
      expect(isAllowedOrigin("https://10xvick.github.io")).toBe(true);
      expect(isAllowedOrigin("https://10xvick.github.io/apps/civet/")).toBe(true);
      expect(isAllowedOrigin("http://localhost:5173")).toBe(true);
      expect(isAllowedOrigin("http://127.0.0.1:3000")).toBe(true);
      expect(isAllowedOrigin("http://192.168.1.100:5173")).toBe(true);
      expect(isAllowedOrigin("http://10.27.187.55:5173")).toBe(true);
      expect(isAllowedOrigin("http://172.20.10.2:8080")).toBe(true);

      // Disallowed external origins
      expect(isAllowedOrigin("https://evil-hacker.com")).toBe(false);
      expect(isAllowedOrigin("https://stolen-civet.net")).toBe(false);
      expect(isAllowedOrigin("https://fake10xvick.github.io")).toBe(false);
      expect(isAllowedOrigin("https://10xvick.github.io.scam.org")).toBe(false);
      expect(isAllowedOrigin("not-a-valid-url")).toBe(false);
    });

    it("rejects requests from unauthorized external origins with 403 and no CORS headers", async () => {
      // Preflight OPTIONS from unauthorized origin
      const optionsReq = new Request("https://worker.test/api/tmdb/movie/550", {
        method: "OPTIONS",
        headers: { Origin: "https://unauthorized-domain.com" },
      });
      const optionsRes = await worker.fetch(optionsReq, env);
      expect(optionsRes.status).toBe(403);
      expect(optionsRes.headers.get("Access-Control-Allow-Origin")).toBeNull();

      // GET /api/tmdb from unauthorized origin
      const getReq = new Request("https://worker.test/api/tmdb/movie/550", {
        method: "GET",
        headers: { Origin: "https://unauthorized-domain.com" },
      });
      const getRes = await worker.fetch(getReq, env);
      expect(getRes.status).toBe(403);
      expect(getRes.headers.get("Access-Control-Allow-Origin")).toBeNull();
      const body = await getRes.json();
      expect(body.error).toContain("Forbidden");
    });

    it("reflects allowed origins in Access-Control-Allow-Origin and adds Vary: Origin", async () => {
      const allowedOrigin = "https://10xvick.github.io";
      const corsHeaders = getCorsHeaders(allowedOrigin);
      expect(corsHeaders["Access-Control-Allow-Origin"]).toBe("https://10xvick.github.io");
      expect(corsHeaders["Vary"]).toBe("Origin");

      const optionsReq = new Request("https://worker.test/api/tmdb/movie/550", {
        method: "OPTIONS",
        headers: { Origin: allowedOrigin },
      });
      const optionsRes = await worker.fetch(optionsReq, env);
      expect(optionsRes.status).toBe(204);
      expect(optionsRes.headers.get("Access-Control-Allow-Origin")).toBe("https://10xvick.github.io");
      expect(optionsRes.headers.get("Vary")).toBe("Origin");
    });
  });
});
