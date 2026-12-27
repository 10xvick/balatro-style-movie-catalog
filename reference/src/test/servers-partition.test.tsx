import { describe, it, expect, vi, beforeAll } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { init } from "@noriginmedia/norigin-spatial-navigation";
import { tmdb } from "../api/tmdb";
import {
  getServers,
  getGroupedServers,
  streamableServers,
  embedOnlyServers,
  allServerConfigs,
} from "../api/servers";
import serverJson from "../api/servers.json";
import { DetailsView } from "../views/DetailsView";
import { PlayerView } from "../views/PlayerView";
import { recordServerStreamTime, clearServerStreamTimes } from "../api/serverMemory";
import { preferencesService } from "../services/preferencesService";

beforeAll(() => {
  init({ debug: false });
  vi.spyOn(tmdb, "movieDetails").mockResolvedValue({
    id: 550,
    title: "Fight Club",
    overview: "An insomniac office worker...",
    vote_average: 8.4,
    poster_path: null,
    backdrop_path: null,
    genres: [],
  });
  vi.spyOn(tmdb, "getSimilarMovies").mockResolvedValue({
    results: [],
  });
});

describe("Streaming Servers Categorization & Partitioning", () => {
  it("servers.json contains streamable (24) and embedOnly (44) sections totaling 68 servers", () => {
    expect(serverJson.streamable).toBeDefined();
    expect(serverJson.embedOnly).toBeDefined();
    expect(serverJson.streamable.length).toBe(24);
    expect(serverJson.embedOnly.length).toBe(44);
    expect(serverJson.streamable.length + serverJson.embedOnly.length).toBe(68);

    expect(streamableServers.length).toBe(24);
    expect(embedOnlyServers.length).toBe(44);
    expect(allServerConfigs.length).toBe(68);

    // Verify all streamable servers have extractable = true
    for (const s of serverJson.streamable) {
      expect(s.extractable).toBe(true);
      expect(s.name).toBeTruthy();
      expect(s.movie).toContain("{id}");
      expect(s.tv).toContain("{id}");
    }

    // Verify promoted servers are in streamable
    expect(serverJson.streamable.some((s) => s.name === "VidSrc.si VIP")).toBe(
      true,
    );
    expect(serverJson.streamable.some((s) => s.name === "VidUp")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidPhantom")).toBe(
      true,
    );
    expect(serverJson.streamable.some((s) => s.name === "MegaEmbed")).toBe(
      true,
    );
    expect(serverJson.streamable.some((s) => s.name === "NSRPlay")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "YapGrid")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "Vidnest")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidLux")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidFast")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidRock")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidCore.org")).toBe(true);
    expect(serverJson.streamable.some((s) => s.name === "VidCore.io")).toBe(true);

    // Verify all embedOnly servers have extractable = false
    for (const s of serverJson.embedOnly) {
      expect(s.extractable).toBe(false);
      expect(s.name).toBeTruthy();
      expect(s.movie).toContain("{id}");
      expect(s.tv).toContain("{id}");
    }
  });

  it("streamable servers are ranked in order of empirical reliability with top 3 at 100%", () => {
    const topThree = serverJson.streamable.slice(0, 3).map((s) => s.name);
    expect(topThree).toEqual(["EmbedBandit", "CineSrc", "CineXtream"]);
  });

  it("getServers returns catalog order with all direct streamable servers first", () => {
    const servers = getServers(550, "movie");
    expect(servers.length).toBe(68);

    // First 24 servers must be streamable
    const firstTwentyFour = servers.slice(0, 24);
    expect(firstTwentyFour.every((s) => s.extractable === true)).toBe(true);
    expect(firstTwentyFour[0].name).toBe("EmbedBandit");
    expect(firstTwentyFour[0].url).toContain("550");
  });

  it("getServers orders servers from high to low stream time across the entire catalog", () => {
    clearServerStreamTimes();
    recordServerStreamTime("StreamVault", 5000);
    recordServerStreamTime("VidLink", 10000);
    recordServerStreamTime("CineSrc", 2000);

    const servers = getServers(550, "movie");
    expect(servers[0].name).toBe("VidLink");
    expect(servers[1].name).toBe("StreamVault");
    expect(servers[2].name).toBe("CineSrc");

    clearServerStreamTimes();
  });

  it("getGroupedServers correctly partitions into streamable and embedOnly arrays", () => {
    const { streamable, embedOnly } = getGroupedServers(1396, "tv", 2, 4);
    expect(streamable.length).toBe(24);
    expect(embedOnly.length).toBe(44);

    expect(streamable[0].url).toContain("1396");
    expect(streamable[0].url).toContain("season=2");
    expect(streamable[0].url).toContain("episode=4");
  });

  it("opens the Servers dialog with direct and alternative stream choices when manual server selection is enabled", async () => {
    preferencesService.setEnableManualServerSelection(true);
    const { container } = render(
      <MemoryRouter initialEntries={["/details/movie/550"]}>
        <Routes>
          <Route path="/details/:mediaType/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Fight Club");
    const serversButton = container.querySelector<HTMLButtonElement>(
      "[data-focus-key='DETAILS_SERVERS_BTN']",
    );
    expect(serversButton).not.toBeNull();
    if (serversButton) fireEvent.click(serversButton);

    expect(
      await screen.findByRole("dialog", { name: "SERVERS" }),
    ).toBeDefined();
    expect(screen.getByText("Direct Streams")).toBeDefined();
    expect(screen.getByText("Alternative Streams")).toBeDefined();
    expect(screen.getByText("EmbedBandit")).toBeDefined();
    expect(screen.getByText("VidSrc.mov")).toBeDefined();
  });

  it("starts the selected server from the dialog", async () => {
    preferencesService.setEnableManualServerSelection(true);
    const onPlayServer = vi.fn();
    const { container } = render(
      <MemoryRouter initialEntries={["/details/movie/550"]}>
        <Routes>
          <Route
            path="/details/:mediaType/:id/*"
            element={<DetailsView onPlayServer={onPlayServer} />}
          />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Fight Club");
    fireEvent.click(
      container.querySelector("[data-focus-key='DETAILS_SERVERS_BTN']")!,
    );
    fireEvent.click(await screen.findByText("VidSrc.mov"));

    expect(onPlayServer).toHaveBeenCalledWith("VidSrc.mov", 1, 1);
    expect(screen.queryByRole("dialog", { name: "SERVERS" })).toBeNull();
  });

  it("hides Servers button on details page when manual server selection is disabled", async () => {
    preferencesService.setEnableManualServerSelection(false);
    const { container } = render(
      <MemoryRouter initialEntries={["/details/movie/550"]}>
        <Routes>
          <Route path="/details/:mediaType/:id/*" element={<DetailsView />} />
        </Routes>
      </MemoryRouter>,
    );

    await screen.findByText("Fight Club");
    expect(
      container.querySelector("[data-focus-key='DETAILS_SERVERS_BTN']"),
    ).toBeNull();
  });
  it("PlayerView displays stream tag when active server is extractable", async () => {
    render(
      <MemoryRouter initialEntries={["/player/movie/550/EmbedBandit"]}>
        <Routes>
          <Route
            path="/player/:mediaType/:id/:serverName"
            element={<PlayerView />}
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("EmbedBandit")).toBeDefined();
    expect(await screen.findByText("HLS")).toBeDefined();
  });
});
