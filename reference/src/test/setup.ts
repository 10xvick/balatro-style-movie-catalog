import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/dom";
import { beforeEach } from "vitest";
import { resetServerMemoryCache } from "../api/serverMemory";
import { resetHistoryServiceState } from "../services/historyService";

configure({
  asyncUtilTimeout: 3500,
});

beforeEach(() => {
  resetServerMemoryCache();
  resetHistoryServiceState();
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.setItem("civettv_session_profile_active", "default");
    } catch {}
  }
});


