export const REMOTE_VERSION_URL =
  "https://raw.githubusercontent.com/10xvick/civettv-releases/main/version.json";
export const FALLBACK_REMOTE_VERSION_URL =
  "https://github.com/10xvick/civettv-releases/releases/latest/download/version.json";

export interface ReleaseInfo {
  versionName: string;
  releaseDate?: string;
  apkDownloadUrl: string;
  githubReleaseUrl?: string;
  releaseNotes: string[];
  contractHash?: string;
  versionCode?: number;
  publishedAt?: string;
}

export const LATEST_RELEASE_INFO: ReleaseInfo = {
  versionName: "1.0.8",
  releaseDate: "November 2026",
  apkDownloadUrl: "https://github.com/10xvick/civettv-releases/releases/latest/download/civet.apk",
  githubReleaseUrl: "https://github.com/10xvick/civettv-releases/releases",
  contractHash: "b4d7c2e1",
  releaseNotes: [
    "Native in-app self-updater support with automated installation.",
    "Hardware-accelerated native playback stability enhancements.",
    "Improved audio sub-track extraction and subtitle synchronization.",
    "Dynamic audio focus and TV sleep timer enhancements."
  ],
};

export const EXPECTED_NATIVE_CONTRACT_HASH = LATEST_RELEASE_INFO.contractHash!;

let cachedRemoteContract: ReleaseInfo | null = null;
let remoteContractPromise: Promise<ReleaseInfo | null> | null = null;

export function getCachedRemoteContract(): ReleaseInfo | null {
  return cachedRemoteContract;
}

export function setCachedRemoteContract(info: ReleaseInfo | null) {
  cachedRemoteContract = info;
  if (!info) {
    remoteContractPromise = null;
  }
}

/**
 * Dynamically fetches the latest contract and release metadata from the public release repo.
 * Falls back to DEFAULT/LATEST_RELEASE_INFO if offline.
 */
export async function fetchLatestRemoteContract(forceRefresh = false): Promise<ReleaseInfo | null> {
  if (cachedRemoteContract && !forceRefresh) {
    return cachedRemoteContract;
  }
  if (remoteContractPromise && !forceRefresh) {
    return remoteContractPromise;
  }

  const promise = (async (): Promise<ReleaseInfo | null> => {
    try {
      const res = await fetch(`${REMOTE_VERSION_URL}?_t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.contractHash === "string") {
          const info: ReleaseInfo = {
            versionName: data.versionName || LATEST_RELEASE_INFO.versionName,
            contractHash: data.contractHash,
            apkDownloadUrl: data.apkDownloadUrl || LATEST_RELEASE_INFO.apkDownloadUrl,
            githubReleaseUrl: LATEST_RELEASE_INFO.githubReleaseUrl,
            releaseNotes: Array.isArray(data.releaseNotes) && data.releaseNotes.length > 0
              ? data.releaseNotes
              : LATEST_RELEASE_INFO.releaseNotes,
            versionCode: data.versionCode,
            publishedAt: data.publishedAt,
          };
          cachedRemoteContract = info;
          return info;
        }
      }
    } catch (_) {}

    try {
      const res = await fetch(`${FALLBACK_REMOTE_VERSION_URL}?_t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.contractHash === "string") {
          const info: ReleaseInfo = {
            versionName: data.versionName || LATEST_RELEASE_INFO.versionName,
            contractHash: data.contractHash,
            apkDownloadUrl: data.apkDownloadUrl || LATEST_RELEASE_INFO.apkDownloadUrl,
            githubReleaseUrl: LATEST_RELEASE_INFO.githubReleaseUrl,
            releaseNotes: Array.isArray(data.releaseNotes) && data.releaseNotes.length > 0
              ? data.releaseNotes
              : LATEST_RELEASE_INFO.releaseNotes,
            versionCode: data.versionCode,
            publishedAt: data.publishedAt,
          };
          cachedRemoteContract = info;
          return info;
        }
      }
    } catch (_) {}

    return cachedRemoteContract || null;
  })();

  remoteContractPromise = promise;
  return promise;
}

// Prefetch remote contract immediately in background
fetchLatestRemoteContract().catch(() => {});

/**
 * Checks whether the current native shell matches the latest remote contract hash.
 * If running in standard web browser (non-native), returns true.
 * While remote metadata check is in-flight or unavailable, returns true to prevent startup blocking/flashing.
 * If remote metadata is provided, verifies installed version code or contract hash against remote release.
 */
export function checkNativeContractMatch(
  installedHash: string | null | undefined,
  isNative: boolean,
  expectedHash?: string,
  installedVersionCode?: number | null,
  remoteVersionCode?: number
): boolean {
  if (!isNative) {
    return true; // Regular web browser - no native contract requirement
  }
  if (!installedHash) {
    return false; // Legacy native app with no contract hash
  }
  const targetHash = expectedHash || cachedRemoteContract?.contractHash;
  if (!targetHash) {
    return true; // Remote metadata is unavailable / in-flight; do NOT block user
  }
  // If remote version code is known and installed is at or above remote, it matches
  if (
    typeof installedVersionCode === "number" &&
    typeof remoteVersionCode === "number" &&
    installedVersionCode >= remoteVersionCode
  ) {
    return true;
  }
  return installedHash === targetHash;
}
