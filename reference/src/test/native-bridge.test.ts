import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { nativeBridge, initDeviceClasses } from "../services/nativeBridge";

describe("nativeBridge facade", () => {
  beforeEach(() => {
    delete (window as any).CivetBridge;
    document.documentElement.className = "";
  });

  afterEach(() => {
    delete (window as any).CivetBridge;
    document.documentElement.className = "";
  });

  it("handles missing bridge safely with no-ops and zero defaults", () => {
    expect(nativeBridge.raw).toBeNull();
    expect(() => nativeBridge.hideKeyboard()).not.toThrow();
    expect(() => nativeBridge.clearAppCache()).not.toThrow();
    expect(nativeBridge.getCacheSizeBytes()).toBe(0);
    expect(nativeBridge.hasTouchSupport()).toBe(false);
    expect(nativeBridge.isTV()).toBe(true);
    expect(nativeBridge.getScreenDensity()).toBe(1);
    expect(() => nativeBridge.setCurrentServer("alpha", "Movie")).not.toThrow();
    expect(() => nativeBridge.showMenu()).not.toThrow();
  });

  it("delegates hideKeyboard, clearAppCache, and setCurrentServer to CivetBridge", () => {
    const mockBridge = {
      hideKeyboard: vi.fn(),
      clearAppCache: vi.fn(),
      getCacheSizeBytes: vi.fn().mockReturnValue(1048576),
      setCurrentServer: vi.fn(),
      hasTouchSupport: vi.fn().mockReturnValue(true),
      isTV: vi.fn().mockReturnValue(false),
      getScreenDensity: vi.fn().mockReturnValue(2.5),
      showMenu: vi.fn(),
    };
    (window as any).CivetBridge = mockBridge;

    nativeBridge.hideKeyboard();
    expect(mockBridge.hideKeyboard).toHaveBeenCalledOnce();

    nativeBridge.clearAppCache();
    expect(mockBridge.clearAppCache).toHaveBeenCalledOnce();

    expect(nativeBridge.getCacheSizeBytes()).toBe(1048576);
    expect(nativeBridge.hasTouchSupport()).toBe(true);
    expect(mockBridge.hasTouchSupport).toHaveBeenCalledOnce();

    expect(nativeBridge.isTV()).toBe(false);
    expect(mockBridge.isTV).toHaveBeenCalledOnce();

    nativeBridge.showMenu();
    expect(mockBridge.showMenu).toHaveBeenCalledOnce();

    expect(nativeBridge.getScreenDensity()).toBe(2.5);
    expect(mockBridge.getScreenDensity).toHaveBeenCalledOnce();

    nativeBridge.setCurrentServer("server1", "Title");
    expect(mockBridge.setCurrentServer).toHaveBeenCalledWith("server1", "Title");
  });

  it("initDeviceClasses toggles device-tv and device-touch accurately", () => {
    // 1. TV device mode
    (window as any).CivetBridge = {
      isTV: () => true,
      hasTouchSupport: () => false,
    };
    initDeviceClasses();
    expect(document.documentElement.classList.contains("device-tv")).toBe(true);
    expect(document.documentElement.classList.contains("device-touch")).toBe(false);

    // 2. Touch mobile device mode
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    initDeviceClasses();
    expect(document.documentElement.classList.contains("device-tv")).toBe(false);
    expect(document.documentElement.classList.contains("device-touch")).toBe(true);
  });

  describe("isDebug resolution", () => {
    const originalLocation = window.location;

    afterEach(() => {
      // Restore window.location if modified
      if (window.location !== originalLocation) {
        Object.defineProperty(window, "location", {
          configurable: true,
          writable: true,
          value: originalLocation,
        });
      }
    });

    it("evaluates to true in standard web browser (CivetBridge absent)", () => {
      delete (window as any).CivetBridge;
      expect(nativeBridge.isDebug()).toBe(true);
    });

    it("evaluates to false when CivetBridge.isDebug returns false (Android release build)", () => {
      (window as any).CivetBridge = {
        isDebug: () => false,
      };
      expect(nativeBridge.isDebug()).toBe(false);
    });

    it("evaluates to true when CivetBridge.isDebug returns true (Android debug build)", () => {
      (window as any).CivetBridge = {
        isDebug: () => true,
      };
      expect(nativeBridge.isDebug()).toBe(true);
    });

    it("respects explicit ?debug=0 or ?debug=false query parameter in browser", () => {
      delete (window as any).CivetBridge;
      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: new URL("https://example.com/?debug=0"),
      });
      expect(nativeBridge.isDebug()).toBe(false);

      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: new URL("https://example.com/?debug=false"),
      });
      expect(nativeBridge.isDebug()).toBe(false);
    });

    it("respects explicit ?debug=1 or ?debug=true query parameter even with release CivetBridge", () => {
      (window as any).CivetBridge = {
        isDebug: () => false,
      };
      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: new URL("https://example.com/?debug=1"),
      });
      expect(nativeBridge.isDebug()).toBe(true);

      Object.defineProperty(window, "location", {
        configurable: true,
        writable: true,
        value: new URL("https://example.com/?debug=true"),
      });
      expect(nativeBridge.isDebug()).toBe(true);
    });
  });
});
