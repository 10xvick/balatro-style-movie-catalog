import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { networkService } from "../services/networkService";
import {
  recordServerTimeout,
  recordServerFailure,
  getServerFailures,
  recordServerMissingMedia,
  isServerMissingMedia,
  clearServerMissingMedia,
  clearServerFailures,
} from "../api/serverMemory";

describe("NetworkService and Offline Handling", () => {
  beforeEach(() => {
    localStorage.clear();
    clearServerFailures();
    clearServerMissingMedia();
    networkService.setOnline(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reports online state correctly and notifies subscribers", () => {
    expect(networkService.isOnline()).toBe(true);

    const listener = vi.fn();
    const unsub = networkService.subscribe(listener);

    networkService.setOnline(false);
    expect(networkService.isOnline()).toBe(false);
    expect(listener).toHaveBeenCalledWith(false);

    networkService.setOnline(true);
    expect(networkService.isOnline()).toBe(true);
    expect(listener).toHaveBeenCalledWith(true);

    unsub();
    networkService.setOnline(false);
    expect(listener).toHaveBeenCalledTimes(2); // No new invocation after unsub
  });

  it("dispatches window events when status changes", () => {
    const offlineSpy = vi.fn();
    const statusSpy = vi.fn();

    window.addEventListener("civettv:offlineDetected", offlineSpy);
    window.addEventListener("civettv:networkStatusChanged", statusSpy);

    networkService.setOnline(false);

    expect(offlineSpy).toHaveBeenCalledTimes(1);
    expect(statusSpy).toHaveBeenCalledTimes(1);

    window.removeEventListener("civettv:offlineDetected", offlineSpy);
    window.removeEventListener("civettv:networkStatusChanged", statusSpy);
  });

  it("pauses server failure tracking in serverMemory when offline", () => {
    // 1. Online: server failure should be recorded
    networkService.setOnline(true);
    const countOnline = recordServerFailure("ServerAlpha");
    expect(countOnline).toBe(1);
    expect(getServerFailures()["ServerAlpha"]).toBe(1);

    // 2. Offline: client network down, failures should NOT increment
    networkService.setOnline(false);
    const countOffline = recordServerFailure("ServerAlpha");
    expect(countOffline).toBe(1); // Unchanged!
    expect(getServerFailures()["ServerAlpha"]).toBe(1);

    const timeoutRes = recordServerTimeout("ServerAlpha", 45, 30);
    expect(timeoutRes.failureCount).toBe(1); // Unchanged!
    expect(timeoutRes.isDead).toBe(false);

    // 3. Back online: failure resumes
    networkService.setOnline(true);
    const countResumed = recordServerFailure("ServerAlpha");
    expect(countResumed).toBe(2);
    expect(getServerFailures()["ServerAlpha"]).toBe(2);
  });

  it("tracks missing media per server and title without marking servers as dead", () => {
    expect(isServerMissingMedia("VidFast", 12345)).toBe(false);

    recordServerMissingMedia("VidFast", 12345);
    expect(isServerMissingMedia("VidFast", 12345)).toBe(true);
    expect(isServerMissingMedia("VidFast", 67890)).toBe(false);
    expect(isServerMissingMedia("VidLink", 12345)).toBe(false);

    // Recording missing media should NOT increment dead server failure count
    expect(getServerFailures()["VidFast"]).toBeUndefined();

    clearServerMissingMedia();
    expect(isServerMissingMedia("VidFast", 12345)).toBe(false);
  });
});
