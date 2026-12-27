import { describe, it, expect, beforeEach, vi } from "vitest";
import { storageService, LocalStorageEngine, type IStorageEngine } from "../services/storage";

describe("Storage Service & LocalStorageEngine", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete (window as any).CivetBridge;
    storageService.clear();
    localStorage.clear();
  });

  describe("storageService singleton", () => {
    it("returns default fallback when key does not exist", () => {
      const fallbackValue = { name: "Default", count: 42 };
      const result = storageService.get("non_existent_key", fallbackValue);
      expect(result).toEqual(fallbackValue);
    });

    it("stores and retrieves primitive values", () => {
      storageService.set("test_string", "hello world");
      expect(storageService.get("test_string", "")).toBe("hello world");

      storageService.set("test_number", 12345);
      expect(storageService.get("test_number", 0)).toBe(12345);

      storageService.set("test_boolean", false);
      expect(storageService.get("test_boolean", true)).toBe(false);
    });

    it("stores and retrieves complex objects and arrays", () => {
      const complexData = {
        id: "abc-123",
        tags: ["movie", "sci-fi"],
        metadata: { rating: 8.5, nested: true },
      };

      storageService.set("complex_key", complexData);
      const retrieved = storageService.get("complex_key", { id: "", tags: [], metadata: { rating: 0, nested: false } });

      expect(retrieved).toEqual(complexData);
    });

    it("removes a specific key without affecting others", () => {
      storageService.set("key_a", "val_a");
      storageService.set("key_b", "val_b");

      storageService.remove("key_a");

      expect(storageService.get("key_a", "missing")).toBe("missing");
      expect(storageService.get("key_b", "missing")).toBe("val_b");
    });

    it("clears all keys from storage", () => {
      storageService.set("key_1", 1);
      storageService.set("key_2", 2);

      storageService.clear();

      expect(storageService.get("key_1", 0)).toBe(0);
      expect(storageService.get("key_2", 0)).toBe(0);
    });

    it("falls back to defaultValue when stored data is malformed JSON", () => {
      localStorage.setItem("corrupted_key", "{malformed:json,");
      const result = storageService.get("corrupted_key", { fallback: true });
      expect(result).toEqual({ fallback: true });
    });

    it("falls back to defaultValue when stored item parses to null or undefined", () => {
      localStorage.setItem("null_key", "null");
      const result = storageService.get("null_key", "default_val");
      expect(result).toBe("default_val");
    });
  });

  describe("LocalStorageEngine class instance and error resilience", () => {
    it("can be instantiated independently", () => {
      const customEngine: IStorageEngine = new LocalStorageEngine();
      customEngine.set("custom_key", "custom_val");
      expect(customEngine.get("custom_key", "")).toBe("custom_val");
    });

    it("safely handles exceptions thrown by localStorage.setItem", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("QuotaExceededError");
      });

      expect(() => {
        storageService.set("fail_key", "data");
      }).not.toThrow();

      expect(warnSpy).toHaveBeenCalled();
    });

    it("safely handles exceptions thrown by localStorage.getItem", () => {
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("SecurityError");
      });

      const result = storageService.get("fail_key", "fallback");
      expect(result).toBe("fallback");
    });

    it("safely handles exceptions thrown by localStorage.removeItem", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
        throw new Error("SecurityError");
      });

      expect(() => {
        storageService.remove("fail_key");
      }).not.toThrow();

      expect(warnSpy).toHaveBeenCalled();
    });

    it("safely handles exceptions thrown by localStorage.clear", () => {
      const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
      vi.spyOn(Storage.prototype, "clear").mockImplementation(() => {
        throw new Error("SecurityError");
      });

      expect(() => {
        storageService.clear();
      }).not.toThrow();

      expect(warnSpy).toHaveBeenCalled();
    });
  });

  describe("CivetBridge synchronization for OS Auto Backup", () => {
    let mockBridge: {
      getPreference: ReturnType<typeof vi.fn>;
      setPreference: ReturnType<typeof vi.fn>;
      removePreference: ReturnType<typeof vi.fn>;
      clearPreferences: ReturnType<typeof vi.fn>;
      getAllPreferences: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      mockBridge = {
        getPreference: vi.fn(),
        setPreference: vi.fn(),
        removePreference: vi.fn(),
        clearPreferences: vi.fn(),
        getAllPreferences: vi.fn(),
      };
      (window as any).CivetBridge = mockBridge;
    });

    it("propagates set calls to CivetBridge.setPreference", () => {
      const engine = new LocalStorageEngine();
      engine.set("civettv_preferences", { selectedCountry: "KR" });

      expect(mockBridge.setPreference).toHaveBeenCalledWith(
        "civettv_preferences",
        JSON.stringify({ selectedCountry: "KR" }),
      );
      expect(localStorage.getItem("civettv_preferences")).toBe(
        JSON.stringify({ selectedCountry: "KR" }),
      );
    });

    it("propagates remove calls to CivetBridge.removePreference", () => {
      const engine = new LocalStorageEngine();
      engine.remove("civettv_preferences");

      expect(mockBridge.removePreference).toHaveBeenCalledWith("civettv_preferences");
    });

    it("propagates clear calls to CivetBridge.clearPreferences", () => {
      const engine = new LocalStorageEngine();
      engine.clear();

      expect(mockBridge.clearPreferences).toHaveBeenCalled();
    });

    it("falls back to CivetBridge.getPreference when localStorage is empty and hydrates localStorage", () => {
      mockBridge.getPreference.mockReturnValue(JSON.stringify({ selectedCountry: "JP" }));
      expect(localStorage.getItem("civettv_preferences")).toBeNull();

      const engine = new LocalStorageEngine();
      const val = engine.get("civettv_preferences", { selectedCountry: "US" });

      expect(val).toEqual({ selectedCountry: "JP" });
      expect(mockBridge.getPreference).toHaveBeenCalledWith("civettv_preferences");
      expect(localStorage.getItem("civettv_preferences")).toBe(
        JSON.stringify({ selectedCountry: "JP" }),
      );
    });

    it("hydrates missing localStorage keys on startup from CivetBridge.getAllPreferences", () => {
      mockBridge.getAllPreferences.mockReturnValue(
        JSON.stringify({
          civettv_preferences: JSON.stringify({ selectedCountry: "FR" }),
          civettv_selected_genre: JSON.stringify("28"),
        }),
      );

      const engine = new LocalStorageEngine();
      engine.syncWithNative();

      expect(localStorage.getItem("civettv_preferences")).toBe(
        JSON.stringify({ selectedCountry: "FR" }),
      );
      expect(localStorage.getItem("civettv_selected_genre")).toBe(JSON.stringify("28"));
    });

    it("seeds missing native preferences from existing localStorage keys", () => {
      localStorage.setItem("civettv_watch_history", JSON.stringify([{ id: 101, title: "Inception" }]));
      mockBridge.getPreference.mockReturnValue(null);
      mockBridge.getAllPreferences.mockReturnValue("{}");

      const engine = new LocalStorageEngine();
      engine.syncWithNative();

      expect(mockBridge.setPreference).toHaveBeenCalledWith(
        "civettv_watch_history",
        JSON.stringify([{ id: 101, title: "Inception" }]),
      );
    });
  });
});
