import { describe, it, expect, beforeEach, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { DetailsView } from "../views/DetailsView";
import { tmdb } from "../api/tmdb";
import {
  getLatencyColor,
  recordServerLatency,
  clearServerLatencies,
} from "../api/serverMemory";
import { preferencesService } from "../services/preferencesService";

describe("Server Buttons Uniformity & Dynamic Latency Coloring", () => {
  beforeEach(() => {
    clearServerLatencies();
    preferencesService.setEnableManualServerSelection(true);
    vi.restoreAllMocks();
  });

  it("calculates green-to-red latency color smoothly based on online verification time", () => {
    // Fast (< 300ms) -> Green (Hue ~140)
    const fast = getLatencyColor(200);
    expect(fast).not.toBeNull();
    expect(fast?.accent).toContain("hsl(140,");
    expect(fast?.bg).toContain("hsla(140,");

    // Medium (1500ms) -> Lime/Yellow (Hue ~100)
    const medium = getLatencyColor(1500);
    expect(medium).not.toBeNull();
    const mediumHueMatch = medium?.accent.match(/hsl\((\d+),/);
    const mediumHue = parseInt(mediumHueMatch?.[1] || "0", 10);
    expect(mediumHue).toBeGreaterThanOrEqual(90);
    expect(mediumHue).toBeLessThanOrEqual(110);

    // Moderate (2600ms) -> Amber/Yellow (Hue ~60)
    const moderate = getLatencyColor(2600);
    const modHueMatch = moderate?.accent.match(/hsl\((\d+),/);
    const modHue = parseInt(modHueMatch?.[1] || "0", 10);
    expect(modHue).toBeGreaterThanOrEqual(55);
    expect(modHue).toBeLessThanOrEqual(75);

    // Very Slow (5000ms+) -> Red (Hue 0)
    const slow = getLatencyColor(5000);
    expect(slow?.accent).toContain("hsl(0,");

    // Unverified / 0ms -> null (default neutral surface)
    expect(getLatencyColor(0)).toBeNull();
    expect(getLatencyColor(undefined)).toBeNull();
  });

  it("renders server buttons with no green dots, no recent tags, and invariant uniform structure", async () => {
    vi.spyOn(tmdb, "movieDetails").mockResolvedValueOnce({
      id: 550,
      title: "Fight Club",
      overview:
        "An insomniac office worker and a devil-may-care soap maker form an underground fight club.",
      release_date: "1999-10-15",
      vote_average: 8.4,
      poster_path: "/poster.jpg",
      backdrop_path: "/backdrop.jpg",
      genres: [{ id: 18, name: "Drama" }],
      credits: { cast: [], crew: [] },
    } as any);
    vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({ results: [] });

    recordServerLatency("EmbedBandit", 300); // Fast -> Green
    recordServerLatency("VidLink", 4800); // Slow -> Red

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

    // Verify RECENT tag is completely eliminated
    expect(screen.queryByText("RECENT")).toBeNull();
    expect(document.querySelector(".server-recent-tag")).toBeNull();

    // Verify server dot is completely eliminated
    expect(document.querySelector(".server-dot")).toBeNull();

    // Verify server-latency-text is completely eliminated
    expect(document.querySelector(".server-latency-text")).toBeNull();

    // Verify stream tags (HLS / MP4) exist inside uniform chips
    const hlsTags = screen.getAllByText("hls");
    expect(hlsTags.length).toBeGreaterThan(0);
    const mp4Tags = screen.getAllByText("mp4");
    expect(mp4Tags.length).toBeGreaterThan(0);

    // Verify buttons are rendered as uniform plain black boxes without latency style overhead
    const embedBanditBtn = screen.getByText("EmbedBandit").closest("button");
    expect(embedBanditBtn).not.toBeNull();
    expect(embedBanditBtn?.className).toContain("btn-server");
    expect(embedBanditBtn?.getAttribute("style") || "").not.toContain("--server-border");
    expect(embedBanditBtn?.getAttribute("style") || "").not.toContain("--server-bg");

    const vidLinkBtn = screen.getByText("VidLink").closest("button");
    expect(vidLinkBtn?.getAttribute("style") || "").not.toContain("--server-border");

    // Verify modal container and scroll containment structure
    const modalGroups = document.querySelector(".servers-dialog-groups");
    expect(modalGroups).not.toBeNull();
    expect(modalGroups?.classList.contains("overflow-y-auto")).toBe(true);

    const modalCard = document.querySelector(".servers-modal-card");
    expect(modalCard).not.toBeNull();
    expect(modalCard?.contains(modalGroups!)).toBe(true);
  });
});
