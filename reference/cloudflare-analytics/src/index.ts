export interface D1Result<T = unknown> {
  results?: T[];
  success?: boolean;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(colName?: string): Promise<T | null>;
  run(): Promise<D1Result>;
  all<T = unknown>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

export interface Env {
  DB: D1Database;
  ADMIN_KEY?: string;
  TMDB_API_KEY?: string;
}

export interface PingPayload {
  deviceId: string;
  runtimeSeconds?: number;
  platform?: string;
  appVersion?: string;
}

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
};

export function isAllowedOrigin(origin: string | null | undefined): boolean {
  if (!origin || origin === "null") {
    // Native Android WebViews (file:///android_asset), curl, server-to-server
    return true;
  }

  if (origin.startsWith("file://")) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();

    // 1. Production Web App on GitHub Pages
    if (host === "10xvick.github.io") {
      return true;
    }

    // 2. Localhost and loopback development
    if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1") {
      return true;
    }

    // 3. Local Area Network (LAN) for TV dev / testing on same WiFi
    // 192.168.x.x, 10.x.x.x, 172.16.x.x - 172.31.x.x
    if (
      host.startsWith("192.168.") ||
      host.startsWith("10.") ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

export function getCorsHeaders(origin: string | null | undefined): Record<string, string> {
  const allowed = isAllowedOrigin(origin);
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
  };

  if (allowed) {
    if (origin && origin !== "null" && !origin.startsWith("file://")) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
    } else {
      headers["Access-Control-Allow-Origin"] = "*";
    }
  }

  return headers;
}

export function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...extraHeaders,
    },
  });
}

export async function handlePing(
  request: Request,
  env: Env,
  country: string,
  now = Date.now(),
): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Forbidden: Origin not allowed" }, 403);
  }
  const corsHeaders = getCorsHeaders(origin);

  let body: PingPayload;
  try {
    body = (await request.json()) as PingPayload;
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400, corsHeaders);
  }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!deviceId || deviceId.length > 128) {
    return jsonResponse({ error: "Invalid or missing deviceId" }, 400, corsHeaders);
  }

  const rawRuntime = body.runtimeSeconds ?? 0;
  if (
    typeof rawRuntime !== "number" ||
    isNaN(rawRuntime) ||
    !isFinite(rawRuntime) ||
    rawRuntime < 0
  ) {
    return jsonResponse({ error: "Invalid runtimeSeconds" }, 400, corsHeaders);
  }

  // Clamp runtime to max 24 hours per flush to prevent bogus outliers
  const runtimeSeconds = Math.min(Math.floor(rawRuntime), 86400);
  const platform =
    typeof body.platform === "string" ? body.platform.slice(0, 32) : "unknown";
  const appVersion =
    typeof body.appVersion === "string" ? body.appVersion.slice(0, 32) : "unknown";

  const stmt = env.DB.prepare(`
    INSERT INTO devices (device_id, country, total_runtime_seconds, last_seen_at, platform, app_version)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6)
    ON CONFLICT(device_id) DO UPDATE SET
      country = CASE WHEN excluded.country != 'UNKNOWN' AND excluded.country != '' THEN excluded.country ELSE devices.country END,
      total_runtime_seconds = devices.total_runtime_seconds + excluded.total_runtime_seconds,
      last_seen_at = excluded.last_seen_at,
      platform = CASE WHEN excluded.platform != 'unknown' THEN excluded.platform ELSE devices.platform END,
      app_version = CASE WHEN excluded.app_version != 'unknown' THEN excluded.app_version ELSE devices.app_version END;
  `);

  await stmt.bind(deviceId, country, runtimeSeconds, now, platform, appVersion).run();

  return jsonResponse({ success: true, deviceId, recordedRuntime: runtimeSeconds }, 200, corsHeaders);
}

export async function handleStats(
  request: Request,
  env: Env,
  url: URL,
  now = Date.now(),
): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Forbidden: Origin not allowed" }, 403);
  }
  const corsHeaders = getCorsHeaders(origin);

  const adminKey = env.ADMIN_KEY || "civettv_secret_admin_key";
  const queryKey = url.searchParams.get("key");
  const authHeader = request.headers.get("Authorization");
  const token = authHeader ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";

  if (queryKey !== adminKey && token !== adminKey) {
    return jsonResponse({ error: "Unauthorized" }, 401, corsHeaders);
  }

  const oneDayAgo = now - 24 * 60 * 60 * 1000;
  const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;

  const [totalRes, active24hRes, active7dRes, runtimeRes, countriesRes, platformsRes] =
    await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS count FROM devices").first<{ count: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM devices WHERE last_seen_at > ?1")
        .bind(oneDayAgo)
        .first<{ count: number }>(),
      env.DB.prepare("SELECT COUNT(*) AS count FROM devices WHERE last_seen_at > ?1")
        .bind(sevenDaysAgo)
        .first<{ count: number }>(),
      env.DB.prepare(
        "SELECT ROUND(COALESCE(SUM(total_runtime_seconds), 0) / 3600.0, 2) AS hours FROM devices",
      ).first<{ hours: number }>(),
      env.DB.prepare(`
        SELECT country, COUNT(*) as count, ROUND(COALESCE(SUM(total_runtime_seconds), 0) / 3600.0, 2) as hours
        FROM devices
        GROUP BY country
        ORDER BY count DESC
        LIMIT 20
      `).all<{ country: string; count: number; hours: number }>(),
      env.DB.prepare(`
        SELECT platform, COUNT(*) as count
        FROM devices
        GROUP BY platform
        ORDER BY count DESC
      `).all<{ platform: string; count: number }>(),
    ]);

  return jsonResponse({
    totalDevices: totalRes?.count ?? 0,
    activeDevices24h: active24hRes?.count ?? 0,
    activeDevices7d: active7dRes?.count ?? 0,
    totalRuntimeHours: runtimeRes?.hours ?? 0,
    countries: countriesRes.results || [],
    platforms: platformsRes.results || [],
    serverTime: new Date(now).toISOString(),
  }, 200, corsHeaders);
}

export async function handleDashboard(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const statsRes = await handleStats(request, env, url);
  if (statsRes.status !== 200) {
    return new Response(
      `<!DOCTYPE html><html><body style="font-family:sans-serif;background:#0d1117;color:#fff;display:grid;place-items:center;height:90vh;">
      <div style="text-align:center;"><h2>🔒 Unauthorized</h2><p>Please provide ?key=YOUR_ADMIN_KEY in the URL.</p></div></body></html>`,
      { status: 401, headers: { "Content-Type": "text/html" } }
    );
  }

  const data = (await statsRes.json()) as any;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Civet Live Analytics</title>
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <style>
    :root { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f19; color: #f3f4f6; }
    body { margin: 0; padding: 2rem; max-width: 1000px; margin-inline: auto; }
    h1 { font-size: 1.75rem; margin-bottom: 0.25rem; display: flex; align-items: center; gap: 0.5rem; }
    .badge { font-size: 0.75rem; background: #10b98122; color: #10b981; border: 1px solid #10b98144; padding: 0.2rem 0.5rem; border-radius: 999px; }
    .subtitle { color: #9ca3af; font-size: 0.875rem; margin-bottom: 2rem; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 2rem; }
    .card { background: #161e2e; border: 1px solid #283548; border-radius: 0.75rem; padding: 1.25rem; }
    .card-title { color: #9ca3af; font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 0.5rem; }
    .card-value { font-size: 2rem; font-weight: bold; color: #60a5fa; }
    table { width: 100%; border-collapse: collapse; margin-top: 1rem; }
    th, td { text-align: left; padding: 0.75rem 1rem; border-bottom: 1px solid #283548; font-size: 0.9rem; }
    th { color: #9ca3af; font-weight: 600; background: #131b28; }
    tr:hover { background: #1a2333; }
    .section-title { font-size: 1.25rem; margin-top: 2rem; margin-bottom: 0.5rem; }
  </style>
</head>
<body>
  <h1><span>🎬 Civet Analytics</span> <span class="badge">Live Edge</span></h1>
  <div class="subtitle">Cloudflare D1 & Workers · Server Time: ${new Date(data.serverTime).toLocaleString()}</div>

  <div class="grid">
    <div class="card">
      <div class="card-title">Active Devices (24h)</div>
      <div class="card-value">${data.activeDevices24h}</div>
    </div>
    <div class="card">
      <div class="card-title">Active Devices (7d)</div>
      <div class="card-value">${data.activeDevices7d}</div>
    </div>
    <div class="card">
      <div class="card-title">Total Devices</div>
      <div class="card-value">${data.totalDevices}</div>
    </div>
    <div class="card">
      <div class="card-title">Total Watchtime</div>
      <div class="card-value">${data.totalRuntimeHours} hrs</div>
    </div>
  </div>

  <div class="section-title">🌍 Geographic Breakdown (Top Countries)</div>
  <div class="card" style="padding:0;overflow:hidden;">
    <table>
      <thead>
        <tr><th>Country Code</th><th>Devices</th><th>Total Hours</th></tr>
      </thead>
      <tbody>
        ${data.countries.length === 0 ? '<tr><td colspan="3" style="text-align:center;color:#6b7280;padding:2rem;">No data recorded yet</td></tr>' : data.countries.map((c: any) => `
          <tr>
            <td><strong>${c.country}</strong></td>
            <td>${c.count}</td>
            <td>${c.hours} hrs</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>

  <div class="section-title">📱 Platforms</div>
  <div class="card" style="padding:0;overflow:hidden;margin-bottom:2rem;">
    <table>
      <thead>
        <tr><th>Platform</th><th>Devices</th></tr>
      </thead>
      <tbody>
        ${data.platforms.length === 0 ? '<tr><td colspan="2" style="text-align:center;color:#6b7280;padding:2rem;">No data recorded yet</td></tr>' : data.platforms.map((p: any) => `
          <tr>
            <td>${p.platform}</td>
            <td>${p.count}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  </div>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

export function getTmdbCacheTtl(path: string): number {
  if (path.startsWith("/trending") || path.startsWith("/discover")) {
    return 14400; // 4 hours
  }
  if (path.startsWith("/genre") || path.startsWith("/configuration") || path.startsWith("/search")) {
    return 86400; // 24 hours
  }
  if (
    path.startsWith("/movie") ||
    path.startsWith("/tv") ||
    path.startsWith("/person") ||
    path.startsWith("/collection")
  ) {
    return 604800; // 7 days
  }
  return 3600; // 1 hour default
}

export async function handleTmdbProxy(
  request: Request,
  env: Env,
  url: URL,
): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && !isAllowedOrigin(origin)) {
    return jsonResponse({ error: "Forbidden: Origin not allowed" }, 403);
  }
  const corsHeaders = getCorsHeaders(origin);

  if (request.method !== "GET") {
    return jsonResponse({ error: "Method Not Allowed" }, 405, corsHeaders);
  }

  const subpath = url.pathname.replace(/^\/(api\/tmdb|3)/, "");
  if (!subpath || subpath === "/") {
    return jsonResponse({ error: "Missing TMDB endpoint path" }, 400, corsHeaders);
  }

  const cleanSubpath = subpath.startsWith("/") ? subpath : `/${subpath}`;
  const upstreamUrl = new URL(`https://api.themoviedb.org/3${cleanSubpath}`);
  const apiKey = env.TMDB_API_KEY || "72062d1a73210f87f50eab949e247cb0";
  upstreamUrl.searchParams.set("api_key", apiKey);

  for (const [key, val] of url.searchParams.entries()) {
    if (key !== "api_key") {
      upstreamUrl.searchParams.set(key, val);
    }
  }

  const cacheKey = new Request(upstreamUrl.toString(), {
    headers: { "x-civet-cache-id": "tmdb" },
  });

  const cache =
    typeof caches !== "undefined" && (caches as any).default
      ? (caches as any).default
      : null;

  if (cache) {
    try {
      const cachedResponse = await cache.match(cacheKey);
      if (cachedResponse) {
        const res = new Response(cachedResponse.body, cachedResponse);
        res.headers.set("X-Civet-Cache", "HIT");
        for (const [k, v] of Object.entries(corsHeaders)) {
          res.headers.set(k, v);
        }
        return res;
      }
    } catch {
      // Ignore cache match errors and fallback to upstream
    }
  }

  try {
    const upstreamRes = await fetch(upstreamUrl.toString());
    if (!upstreamRes.ok) {
      const errorText = await upstreamRes.text();
      return new Response(errorText, {
        status: upstreamRes.status,
        headers: {
          "Content-Type": "application/json",
          ...corsHeaders,
        },
      });
    }

    const data = await upstreamRes.json();
    const cacheTtl = getTmdbCacheTtl(cleanSubpath);
    const responseHeaders: Record<string, string> = {
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${cacheTtl}, s-maxage=${cacheTtl}, stale-while-revalidate=86400`,
      "X-Civet-Cache": "MISS",
      ...corsHeaders,
    };

    const responseBody = JSON.stringify(data);
    const response = new Response(responseBody, {
      status: 200,
      headers: responseHeaders,
    });

    if (cache) {
      try {
        const toCache = new Response(responseBody, {
          status: 200,
          headers: responseHeaders,
        });
        await cache.put(cacheKey, toCache);
      } catch (cacheErr) {
        console.warn("Failed to write to edge cache:", cacheErr);
      }
    }

    return response;
  } catch (err: any) {
    return jsonResponse(
      { error: "Failed to fetch from upstream TMDB", details: err?.message },
      502,
      corsHeaders,
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    if (origin && !isAllowedOrigin(origin)) {
      return jsonResponse({ error: "Forbidden: Origin not allowed" }, 403);
    }
    const corsHeaders = getCorsHeaders(origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    const url = new URL(request.url);
    const country = (request as any).cf?.country || "UNKNOWN";

    if (url.pathname.startsWith("/api/tmdb") || url.pathname.startsWith("/3/")) {
      return handleTmdbProxy(request, env, url);
    }

    if (request.method === "POST" && (url.pathname === "/api/analytics/ping" || url.pathname === "/ping" || url.pathname === "/")) {
      return handlePing(request, env, country);
    }

    if (request.method === "GET" && (url.pathname === "/api/analytics/stats" || url.pathname === "/stats")) {
      return handleStats(request, env, url);
    }

    if (request.method === "GET" && (url.pathname === "/dashboard" || url.pathname === "/api/analytics/dashboard")) {
      return handleDashboard(request, env, url);
    }

    return jsonResponse({ error: "Not Found" }, 404, corsHeaders);
  },
};
