import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "../navigation/SpatialProvider";
import { SettingsView } from "../views/SettingsView";
import { preferencesService } from "../services/preferencesService";
import { recordServerStreamTime } from "../api/serverMemory";
import { nativeBridge } from "../services/nativeBridge";

describe("Settings Extraction & Server Stream Time", () => {
  beforeEach(() => {
    localStorage.clear();
    preferencesService.resetPreferences();
    vi.restoreAllMocks();
  });

  it("renders EXTRACTION & SERVERS section and controls", () => {
    render(
      <MemoryRouter initialEntries={["/settings/extraction"]}>
        <SettingsView category="extraction" />
      </MemoryRouter>,
    );

    expect(screen.getByText("EXTRACTION & SERVERS")).toBeDefined();
    expect(screen.getByText("Parallel Extractors")).toBeDefined();
    expect(screen.getByText("Extraction Timeout")).toBeDefined();
    expect(screen.getByText("Region / Country Filter")).toBeDefined();
    expect(screen.getByText("SERVER STREAM TIME")).toBeDefined();
    expect(screen.queryByText("Dead Server Threshold")).toBeNull();
    expect(screen.queryByText("Min Timeout for Failure")).toBeNull();
  });

  describe("Native OS Range Slider Controls for Extraction", () => {
    it("displays initial default values for extraction controls", () => {
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      const concurrentRange = document.querySelector<HTMLInputElement>(
        "[data-focus-key='SETTING_CONCURRENT_RANGE'] input",
      );
      const timeoutRange = document.querySelector<HTMLInputElement>(
        "[data-focus-key='SETTING_TIMEOUT_RANGE'] input",
      );

      expect(concurrentRange?.value).toBe("2");
      expect(timeoutRange?.value).toBe("60");
    });

    it("updates Parallel Extractors via native range slider", async () => {
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      const concurrentRange = document.querySelector<HTMLInputElement>(
        "[data-focus-key='SETTING_CONCURRENT_RANGE'] input",
      )!;

      await act(async () => {
        fireEvent.change(concurrentRange, { target: { value: "4" } });
      });
      expect(preferencesService.getPreferences().maxConcurrentIframes).toBe(4);
    });

    it("updates Extraction Timeout via native range slider", async () => {
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      const timeoutRange = document.querySelector<HTMLInputElement>(
        "[data-focus-key='SETTING_TIMEOUT_RANGE'] input",
      )!;

      await act(async () => {
        fireEvent.change(timeoutRange, { target: { value: "30" } });
      });
      expect(preferencesService.getPreferences().extractionTimeoutSeconds).toBe(30);
    });
  });

  describe("Server stream-time list", () => {
    it("sorts rows by accumulated stream time and shows zero for unused servers", () => {
      recordServerStreamTime("CineSrc", 125);
      recordServerStreamTime("EmbedBandit", 60);

      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      const rows = Array.from(
        document.querySelectorAll(".settings-server-row"),
      );
      expect(rows[0].textContent).toContain("CineSrc");
      expect(rows[0].textContent).toContain("2m 5s streamed");
      expect(rows[1].textContent).toContain("EmbedBandit");
      expect(rows[1].textContent).toContain("1m 0s streamed");
      expect(rows[2].textContent).toContain("0m 0s streamed");
    });
  });

  describe("TV D-Pad & Focusable Attributes", () => {
    it("assigns tv-focus-target to all extraction and server control buttons", () => {
      const { container } = render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      const concurrentRange = container.querySelector(
        "[data-focus-key='SETTING_CONCURRENT_RANGE']",
      );
      const timeoutRange = container.querySelector(
        "[data-focus-key='SETTING_TIMEOUT_RANGE']",
      );

      expect(concurrentRange?.classList.contains("tv-focus-target")).toBe(true);
      expect(timeoutRange?.classList.contains("tv-focus-target")).toBe(true);
      expect(
        container.querySelector("[data-focus-key='SETTING_SERVER_UP_CineSrc']"),
      ).toBeNull();
    });
  });

  describe("Genre Row Sort Order Toggle", () => {
    it("toggles between NEW TO OLD and TOP TO LOW RATING and updates preferences", () => {
      render(
        <MemoryRouter initialEntries={["/settings/content"]}>
          <SettingsView category="content" />
        </MemoryRouter>,
      );

      const toggleBtn = document.querySelector<HTMLButtonElement>(
        "[data-focus-key='SETTING_GENRE_SORT_TOGGLE']",
      );
      expect(toggleBtn).not.toBeNull();
      expect(toggleBtn?.textContent).toContain("NEW TO OLD");
      expect(preferencesService.getGenreSortOrder()).toBe("new_to_old");

      fireEvent.click(toggleBtn!);
      expect(preferencesService.getGenreSortOrder()).toBe("top_to_low");
      expect(toggleBtn?.textContent).toContain("TOP TO LOW RATING");

      fireEvent.click(toggleBtn!);
      expect(preferencesService.getGenreSortOrder()).toBe("new_to_old");
      expect(toggleBtn?.textContent).toContain("NEW TO OLD");
    });
  });

  describe("Clear Cache in SYSTEM settings", () => {
    it("renders Clear Cache button and clears temporary cache while preserving preferences and history", async () => {
      // Setup some preferences and mock bridge
      preferencesService.updatePreferences({ maxConcurrentIframes: 4 });
      const mockClearAppCache = vi.fn().mockReturnValue(true);
      const mockGetCacheSizeBytes = vi.fn().mockReturnValue(15728640); // ~15 MB
      (window as any).CivetBridge = {
        clearAppCache: mockClearAppCache,
        getCacheSizeBytes: mockGetCacheSizeBytes,
      };

      render(
        <MemoryRouter initialEntries={["/settings/system"]}>
          <SettingsView category="system" />
        </MemoryRouter>,
      );

      const clearCacheBtn = document.querySelector<HTMLButtonElement>(
        "[data-focus-key='SETTING_CLEAR_CACHE']",
      );
      expect(clearCacheBtn).not.toBeNull();
      expect(clearCacheBtn?.textContent).toContain("Clear Temporary Cache");
      expect(clearCacheBtn?.textContent).toContain("15.0 MB");

      await act(async () => {
        fireEvent.click(clearCacheBtn!);
      });

      expect(mockClearAppCache).toHaveBeenCalled();
      // Preferences must remain intact
      expect(preferencesService.getPreferences().maxConcurrentIframes).toBe(4);

      delete (window as any).CivetBridge;
    });
  });

  describe("Debug build vs Production build extraction visibility", () => {
    it("renders Manual Server Selection and SERVER STREAM TIME when isDebug is true", () => {
      vi.spyOn(nativeBridge, "isDebug").mockReturnValue(true);
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      expect(screen.getByText("Manual Server Selection")).toBeDefined();
      expect(screen.getByText("SERVER STREAM TIME")).toBeDefined();
      expect(
        document.querySelector("[data-focus-key='SETTING_MANUAL_SERVER_SELECTION_TOGGLE']"),
      ).not.toBeNull();
      expect(document.querySelector(".settings-server-list")).not.toBeNull();
    });

    it("hides Manual Server Selection and SERVER STREAM TIME in production builds", () => {
      vi.spyOn(nativeBridge, "isDebug").mockReturnValue(false);
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <SettingsView category="extraction" />
        </MemoryRouter>,
      );

      expect(screen.queryByText("Manual Server Selection")).toBeNull();
      expect(screen.queryByText("SERVER STREAM TIME")).toBeNull();
      expect(
        document.querySelector("[data-focus-key='SETTING_MANUAL_SERVER_SELECTION_TOGGLE']"),
      ).toBeNull();
      expect(document.querySelector(".settings-server-list")).toBeNull();
    });
  });
});
