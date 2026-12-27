import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "../navigation/SpatialProvider";
import { UpdateView } from "../views/UpdateView";
import {
  EXPECTED_NATIVE_CONTRACT_HASH,
  LATEST_RELEASE_INFO,
  checkNativeContractMatch,
  fetchLatestRemoteContract,
  setCachedRemoteContract,
  type ReleaseInfo,
} from "../config/nativeContract";
import { nativeBridge } from "../services/nativeBridge";

describe("Native Contract & In-App Update", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    delete (window as any).CivetBridge;
  });

  describe("checkNativeContractMatch", () => {
    it("returns true when running in standard web browser (non-native)", () => {
      expect(checkNativeContractMatch(null, false)).toBe(true);
      expect(checkNativeContractMatch(undefined, false)).toBe(true);
      expect(checkNativeContractMatch("some_hash", false)).toBe(true);
    });

    it("returns true when expected remote contract hash is not provided and no cache exists", () => {
      expect(checkNativeContractMatch("any_hash", true)).toBe(true);
    });

    it("evaluates match against custom or remote contract hash when provided", () => {
      expect(checkNativeContractMatch("hash_remote_123", true, "hash_remote_123")).toBe(true);
      expect(checkNativeContractMatch("hash_installed_old", true, "hash_remote_123")).toBe(false);
    });

    it("respects versionCode: returns true if installed versionCode is at or above remote", () => {
      expect(checkNativeContractMatch("hash_old", true, "hash_new", 60, 60)).toBe(true);
      expect(checkNativeContractMatch("hash_old", true, "hash_new", 61, 60)).toBe(true);
      expect(checkNativeContractMatch("hash_old", true, "hash_new", 59, 60)).toBe(false);
    });
  });

  describe("fetchLatestRemoteContract", () => {
    it("fetches and parses remote version.json correctly", async () => {
      const mockData = {
        contractHash: "hash_remote_999",
        versionName: "1.0.99",
        versionCode: 99,
        apkDownloadUrl: "https://example.com/custom.apk",
        releaseNotes: ["Feature A", "Feature B"],
      };

      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => mockData,
      } as any);

      try {
        const info = await fetchLatestRemoteContract(true);
        expect(info).not.toBeNull();
        expect(info!.contractHash).toBe("hash_remote_999");
        expect(info!.versionName).toBe("1.0.99");
        expect(info!.apkDownloadUrl).toBe("https://example.com/custom.apk");
        expect(info!.releaseNotes).toEqual(["Feature A", "Feature B"]);
      } finally {
        globalThis.fetch = originalFetch;
        setCachedRemoteContract(null);
      }
    });

    it("returns null if remote fetch fails and no cache exists", async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network offline"));

      try {
        const info = await fetchLatestRemoteContract(true);
        expect(info).toBeNull();
      } finally {
        globalThis.fetch = originalFetch;
        setCachedRemoteContract(null);
      }
    });
  });

  describe("UpdateView Component", () => {
    it("renders custom releaseInfo when passed as props without whats new section", () => {
      const customRelease: ReleaseInfo = {
        versionName: "2.0.0",
        apkDownloadUrl: "https://example.com/custom-v2.apk",
        releaseNotes: ["Brand new redesign", "Turbo streaming engine"],
      };

      render(
        <MemoryRouter>
          <UpdateView releaseInfo={customRelease} />
        </MemoryRouter>
      );

      expect(screen.getByText("Update Required")).toBeInTheDocument();
      expect(screen.queryByText("What's New in v2.0.0:")).not.toBeInTheDocument();
      expect(screen.queryByText("Brand new redesign")).not.toBeInTheDocument();
      expect(screen.queryByText("Turbo streaming engine")).not.toBeInTheDocument();
    });
    it("renders Update Now alongside Download button cleanly without whats new section", () => {
      render(
        <MemoryRouter>
          <UpdateView />
        </MemoryRouter>
      );

      expect(screen.getByText("Update Required")).toBeInTheDocument();
      expect(
        screen.getByText("A new version of Civet is available. Please update to continue.")
      ).toBeInTheDocument();
      expect(
        screen.queryByText(`What's New in v${LATEST_RELEASE_INFO.versionName}:`)
      ).not.toBeInTheDocument();

      for (const note of LATEST_RELEASE_INFO.releaseNotes) {
        expect(screen.queryByText(note)).not.toBeInTheDocument();
      }

      // Both buttons visible cleanly side by side
      expect(screen.getByText("Update Now")).toBeInTheDocument();
      expect(screen.getByText("Copy URL")).toBeInTheDocument();
    });

    it("triggers native startSelfUpdate when clicking Update Now on supported build", () => {
      const startSelfUpdateSpy = vi.fn();
      (window as any).CivetBridge = {
        getContractHash: () => "cd_h_old",
        getAppVersion: () => "1.0.5",
        startSelfUpdate: startSelfUpdateSpy,
      };

      render(
        <MemoryRouter>
          <UpdateView />
        </MemoryRouter>
      );

      const updateBtn = screen.getByText("Update Now");
      fireEvent.click(updateBtn);

      expect(startSelfUpdateSpy).toHaveBeenCalledWith(LATEST_RELEASE_INFO.apkDownloadUrl);
    });

    it("handles Copy URL button by copying link", () => {
      const writeTextMock = vi.fn().mockResolvedValue(undefined);
      Object.assign(navigator, {
        clipboard: {
          writeText: writeTextMock,
        },
      });

      render(
        <MemoryRouter>
          <UpdateView />
        </MemoryRouter>
      );

      const copyUrlBtn = screen.getByText("Copy URL");
      fireEvent.click(copyUrlBtn);

      expect(writeTextMock).toHaveBeenCalledWith(LATEST_RELEASE_INFO.apkDownloadUrl);
      expect(screen.getByText("Copied!")).toBeInTheDocument();
    });

    it("updates progress bar on civettv:updateProgress event", () => {
      render(
        <MemoryRouter>
          <UpdateView />
        </MemoryRouter>
      );

      act(() => {
        window.dispatchEvent(
          new CustomEvent("civettv:updateProgress", {
            detail: { percent: 45, status: "Downloading: 45%" },
          })
        );
      });

      expect(screen.getByText("Downloading: 45%")).toBeInTheDocument();
    });

    it("displays error message on civettv:updateError event", () => {
      render(
        <MemoryRouter>
          <UpdateView />
        </MemoryRouter>
      );

      act(() => {
        window.dispatchEvent(
          new CustomEvent("civettv:updateError", {
            detail: { error: "Network connection lost during download" },
          })
        );
      });

      expect(
        screen.getByText("Network connection lost during download")
      ).toBeInTheDocument();
      expect(screen.getByText("Copy URL")).toBeInTheDocument();
    });
  });

  describe("Contract mismatch contract check", () => {
    it("identifies mismatch when legacy native apk lacks getContractHash", () => {
      (window as any).CivetBridge = {
        isTV: () => true,
        // no getContractHash method
      };

      const isNative = nativeBridge.isNativePlatform();
      const hash = nativeBridge.getContractHash();
      const isMatch = checkNativeContractMatch(hash, isNative);

      expect(isNative).toBe(true);
      expect(hash).toBeNull();
      expect(isMatch).toBe(false);
    });

    it("identifies match when native apk has matching hash", () => {
      (window as any).CivetBridge = {
        isTV: () => true,
        getContractHash: () => EXPECTED_NATIVE_CONTRACT_HASH,
      };

      const isNative = nativeBridge.isNativePlatform();
      const hash = nativeBridge.getContractHash();
      const isMatch = checkNativeContractMatch(hash, isNative);

      expect(isNative).toBe(true);
      expect(hash).toBe(EXPECTED_NATIVE_CONTRACT_HASH);
      expect(isMatch).toBe(true);
    });

    it("App renders UpdateView when remote release metadata indicates an update is required", async () => {
      (window as any).CivetBridge = {
        isTV: () => false,
        getContractHash: () => "cd_h_older",
        getAppVersionCode: () => 50,
      };

      setCachedRemoteContract({
        versionName: "1.0.60",
        versionCode: 60,
        contractHash: "cd_h_newer",
        apkDownloadUrl: "https://example.com/app.apk",
        releaseNotes: ["New release"],
      });

      const { App } = await import("../App");

      render(<App />);

      expect(screen.getByText("Update Required")).toBeInTheDocument();
      expect(screen.getByText("Update Now")).toBeInTheDocument();
      expect(screen.getByText("Copy URL")).toBeInTheDocument();
    });

    it("App does not render UpdateView on cold launch when remote fetch rejects or network is offline", async () => {
      setCachedRemoteContract(null);
      (window as any).CivetBridge = {
        isTV: () => true,
        getContractHash: () => "any_hash",
        getAppVersionCode: () => 60,
      };

      const originalFetch = globalThis.fetch;
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Network offline"));

      try {
        const { App } = await import("../App");
        render(<App />);

        expect(screen.queryByText("Update Required")).not.toBeInTheDocument();
      } finally {
        globalThis.fetch = originalFetch;
        setCachedRemoteContract(null);
      }
    });
  });
});
