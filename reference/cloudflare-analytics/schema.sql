-- Cloudflare D1 Schema for Civet TV Analytics
CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  country TEXT NOT NULL DEFAULT 'UNKNOWN',
  total_runtime_seconds INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL,
  platform TEXT NOT NULL DEFAULT 'unknown',
  app_version TEXT NOT NULL DEFAULT 'unknown'
);

CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices(last_seen_at);
CREATE INDEX IF NOT EXISTS idx_devices_country ON devices(country);
CREATE INDEX IF NOT EXISTS idx_devices_platform ON devices(platform);
