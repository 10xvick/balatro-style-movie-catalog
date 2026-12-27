export interface IStorageEngine {
  get<T>(key: string, defaultValue: T): T;
  set<T>(key: string, value: T): void;
  remove(key: string): void;
  clear(): void;
}

export class LocalStorageEngine implements IStorageEngine {
  private getStorage(): Storage | null {
    if (typeof window === "undefined") {
      return null;
    }
    try {
      return window.localStorage || null;
    } catch {
      return null;
    }
  }

  private getBridge(): any {
    if (typeof window === "undefined") {
      return null;
    }
    return (window as any).CivetBridge || null;
  }

  constructor() {
    this.syncWithNative();
    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
      window.addEventListener("DOMContentLoaded", () => {
        this.syncWithNative();
      });
    }
  }

  public syncWithNative(): void {
    const bridge = this.getBridge();
    const storage = this.getStorage();
    if (!bridge || !storage) return;

    try {
      // 1. Hydrate localStorage from native bridge (e.g. after reinstall/update restored by OS Auto Backup)
      if (typeof bridge.getAllPreferences === "function") {
        const rawJson = bridge.getAllPreferences();
        if (rawJson) {
          const nativePrefs = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
          if (nativePrefs && typeof nativePrefs === "object") {
            for (const [key, value] of Object.entries(nativePrefs)) {
              if (typeof value === "string") {
                if (storage.getItem(key) === null) {
                  storage.setItem(key, value);
                }
              }
            }
          }
        }
      }

      // 2. Seed existing localStorage into Native (e.g. initial run after feature addition)
      if (typeof bridge.setPreference === "function") {
        for (let i = 0; i < storage.length; i++) {
          const key = storage.key(i);
          if (key && key.startsWith("civettv_")) {
            const nativeVal = typeof bridge.getPreference === "function" ? bridge.getPreference(key) : null;
            if (nativeVal === null || nativeVal === undefined) {
              const localVal = storage.getItem(key);
              if (localVal !== null) {
                bridge.setPreference(key, localVal);
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn("Failed to synchronize storage with native bridge:", e);
    }
  }

  get<T>(key: string, defaultValue: T): T {
    const storage = this.getStorage();
    if (!storage) {
      return defaultValue;
    }
    try {
      let raw = storage.getItem(key);
      if (raw === null || raw === undefined) {
        // Fallback to native bridge if localStorage is empty for this key
        const bridge = this.getBridge();
        if (typeof bridge?.getPreference === "function") {
          try {
            const bridgeVal = bridge.getPreference(key);
            if (bridgeVal !== null && bridgeVal !== undefined && bridgeVal !== "") {
              storage.setItem(key, bridgeVal);
              raw = bridgeVal;
            }
          } catch (e) {
            console.warn(`Failed to read from CivetBridge for key "${key}":`, e);
          }
        }
      }
      if (raw === null || raw === undefined) {
        return defaultValue;
      }
      const parsed = JSON.parse(raw);
      return parsed !== null && parsed !== undefined ? (parsed as T) : defaultValue;
    } catch {
      return defaultValue;
    }
  }

  set<T>(key: string, value: T): void {
    const storage = this.getStorage();
    const serialized = JSON.stringify(value);
    if (storage) {
      try {
        storage.setItem(key, serialized);
      } catch (e) {
        console.warn(`Failed to set item in storage for key "${key}":`, e);
      }
    }
    const bridge = this.getBridge();
    if (typeof bridge?.setPreference === "function") {
      try {
        bridge.setPreference(key, serialized);
      } catch (e) {
        console.warn(`Failed to sync preference to CivetBridge for key "${key}":`, e);
      }
    }
  }

  remove(key: string): void {
    const storage = this.getStorage();
    if (storage) {
      try {
        storage.removeItem(key);
      } catch (e) {
        console.warn(`Failed to remove item from storage for key "${key}":`, e);
      }
    }
    const bridge = this.getBridge();
    if (typeof bridge?.removePreference === "function") {
      try {
        bridge.removePreference(key);
      } catch (e) {
        console.warn(`Failed to remove preference from CivetBridge for key "${key}":`, e);
      }
    }
  }

  clear(): void {
    const storage = this.getStorage();
    if (storage) {
      try {
        storage.clear();
      } catch (e) {
        console.warn("Failed to clear storage:", e);
      }
    }
    const bridge = this.getBridge();
    if (typeof bridge?.clearPreferences === "function") {
      try {
        bridge.clearPreferences();
      } catch (e) {
        console.warn("Failed to clear preferences in CivetBridge:", e);
      }
    }
    if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(new CustomEvent("civettv:storageCleared"));
    }
  }
}

export const storageService: IStorageEngine = new LocalStorageEngine();
export default storageService;
