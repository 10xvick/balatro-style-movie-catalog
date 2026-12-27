import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { SettingsView } from "../views/SettingsView";
import { DetailsView } from "../views/DetailsView";
import { tmdb } from "../api/tmdb";
import { preferencesService } from "../services/preferencesService";
import {
  clearServerFailures,
  recordServerTimeout,
  isServerDead,
  getDeadServerNames,
} from "../api/serverMemory";

describe("Dead Server Marking Removed & All Servers Kept", () => {
  beforeEach(() => {
    clearServerFailures();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("does not render dead servers section or threshold sliders in SettingsView", () => {
    render(
      <MemoryRouter initialEntries={["/settings/extraction"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText(/DEAD SERVERS/i)).toBeNull();
    expect(screen.queryByText(/Dead Server Threshold/i)).toBeNull();
    expect(screen.queryByText(/Min Timeout for Failure/i)).toBeNull();
    expect(screen.getByText("SERVER STREAM TIME")).toBeInTheDocument();
  });

  it("never marks servers as dead regardless of timeout count", () => {
    for (let i = 1; i <= 20; i++) {
      const res = recordServerTimeout("EmbedBandit", 35, 30);
      expect(res.isDead).toBe(false);
      expect(res.failureCount).toBe(i);
    }
    expect(isServerDead("EmbedBandit")).toBe(false);
    expect(getDeadServerNames()).toEqual([]);
  });

  it("keeps all servers in DetailsView servers modal without blacklisting after timeouts", async () => {
    preferencesService.setEnableManualServerSelection(true);
    vi.spyOn(tmdb, "movieDetails").mockResolvedValueOnce({
      id: 550,
      title: "Fight Club",
      overview: "Fight Club overview.",
      release_date: "1999-10-15",
      vote_average: 8.4,
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      genres: [{ id: 18, name: "Drama" }],
      credits: { cast: [], crew: [] },
    } as any);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });

    for (let i = 1; i <= 10; i++) {
      recordServerTimeout("EmbedBandit", 35, 30);
    }

    render(
      <MemoryRouter initialEntries={["/movie/550"]}>
        <Routes>
          <Route path="/movie/:id/*" element={<DetailsView type="movie" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText("Fight Club")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Servers"));

    // EmbedBandit is NOT blacklisted: it remains available in modal
    await waitFor(() => {
      expect(screen.getByText("EmbedBandit")).toBeInTheDocument();
    });
    expect(isServerDead("EmbedBandit")).toBe(false);
  });
});
