import { describe, it, expect, beforeEach } from "vitest";
import { historyService } from "../services/historyService";
import { storageService } from "../services/storage";

describe("historyService", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns empty history initially", () => {
    expect(historyService.getHistory()).toEqual([]);
  });

  it("adds a movie to history and retrieves it", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
      poster_path: "/fightclub.jpg",
      vote_average: 8.4,
      release_date: "1999-10-15",
    });

    const history = historyService.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
      subtitle: "1999",
    });
  });

  it("adds a tv episode to history with season and episode subtitle", () => {
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      poster_path: "/got.jpg",
      vote_average: 8.4,
      season: 1,
      episode: 3,
    });

    const history = historyService.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 3,
      subtitle: "S1 E3",
    });
  });

  it("deduplicates and bumps re-watched movie to the top", () => {
    historyService.addHistory({
      id: 1,
      media_type: "movie",
      title: "First Movie",
    });
    historyService.addHistory({
      id: 2,
      media_type: "movie",
      title: "Second Movie",
    });

    expect(historyService.getHistory()[0].title).toBe("Second Movie");

    // Re-watch First Movie
    historyService.addHistory({
      id: 1,
      media_type: "movie",
      title: "First Movie",
    });

    const history = historyService.getHistory();
    expect(history).toHaveLength(2);
    expect(history[0].title).toBe("First Movie");
    expect(history[1].title).toBe("Second Movie");
  });

  it("shows a TV show only once even when multiple episodes are watched", () => {
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 1,
    });
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 2,
    });
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 3,
    });

    const history = historyService.getHistory();
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(1399);
    expect(history[0].title).toBe("Game of Thrones");
    expect(history[0].season).toBe(1);
    expect(history[0].episode).toBe(3);
    expect(history[0].subtitle).toBe("S1 E3");
    expect(history[0].episodeProgress).toBeDefined();
    expect(history[0].episodeProgress?.["s1e1"]).toBeDefined();
    expect(history[0].episodeProgress?.["s1e2"]).toBeDefined();
    expect(history[0].episodeProgress?.["s1e3"]).toBeDefined();
  });

  it("records exact second last played and calculates resume time accurately", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
    });

    // Played to 1542 seconds (~25m 42s)
    historyService.updatePlaybackPosition(550, "movie", 1542, 7200);

    expect(historyService.getPlaybackPosition(550, "movie")).toBe(1542);
    // 1542 - 3s buffer = 1539
    expect(historyService.getResumeTime(550, "movie")).toBe(1539);

    // If played only 8 seconds (under 10s initial threshold), resumes safely from beginning (0)
    historyService.updatePlaybackPosition(550, "movie", 8, 7200);
    expect(historyService.getPlaybackPosition(550, "movie")).toBe(8);
    expect(historyService.getResumeTime(550, "movie")).toBe(0);

    // If played 90 seconds, resumes accurately (90 - 3 = 87)
    historyService.updatePlaybackPosition(550, "movie", 90, 7200);
    expect(historyService.getPlaybackPosition(550, "movie")).toBe(90);
    expect(historyService.getResumeTime(550, "movie")).toBe(87);

    // If watched till credits / end of video (within 15s of 7200), starts fresh from 0
    historyService.updatePlaybackPosition(550, "movie", 7190, 7200);
    expect(historyService.getResumeTime(550, "movie")).toBe(0);
  });

  it("records exact second per TV episode and resumes each episode accurately", () => {
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 1,
    });
    // S1E1 watched to 1800s (30m)
    historyService.updatePlaybackPosition(1399, "tv", 1800, 3600, 1, 1);

    // Later user watches S1E2 to 600s (10m)
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 1,
      episode: 2,
    });
    historyService.updatePlaybackPosition(1399, "tv", 600, 3600, 1, 2);

    // Show appears only once in history
    expect(historyService.getHistory()).toHaveLength(1);

    // Exact positions preserved per episode
    expect(historyService.getPlaybackPosition(1399, "tv", 1, 1)).toBe(1800);
    expect(historyService.getPlaybackPosition(1399, "tv", 1, 2)).toBe(600);

    // Resumes with 3s buffer
    expect(historyService.getResumeTime(1399, "tv", 1, 1)).toBe(1797);
    expect(historyService.getResumeTime(1399, "tv", 1, 2)).toBe(597);
  });

  it("deduplicates legacy history entries that contained multiple episodes of the same show", () => {
    const legacyHistory = [
      {
        id: 1399,
        media_type: "tv",
        title: "Game of Thrones",
        season: 1,
        episode: 1,
        playbackPosition: 1200,
        watchedAt: 1000,
      },
      {
        id: 1399,
        media_type: "tv",
        title: "Game of Thrones",
        season: 1,
        episode: 2,
        playbackPosition: 600,
        watchedAt: 2000,
      },
      {
        id: 550,
        media_type: "movie",
        title: "Fight Club",
        playbackPosition: 300,
        watchedAt: 1500,
      },
    ];
    localStorage.setItem("civettv_watch_history", JSON.stringify(legacyHistory));

    const history = historyService.getHistory();
    // Only 2 titles: Game of Thrones and Fight Club
    expect(history).toHaveLength(2);
    expect(history[0].id).toBe(1399);
    expect(history[0].season).toBe(1);
    expect(history[0].episode).toBe(2);
    expect(history[0].episodeProgress?.["s1e1"]?.playbackPosition).toBe(1200);
    expect(history[0].episodeProgress?.["s1e2"]?.playbackPosition).toBe(600);
  });

  it("updates active playback progress when receiving civettv:playbackProgress event", () => {
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
      season: 2,
      episode: 4,
    });

    window.dispatchEvent(
      new CustomEvent("civettv:playbackProgress", {
        detail: { position: 1000, duration: 3600 },
      })
    );

    expect(historyService.getPlaybackPosition(1399, "tv", 2, 4)).toBe(1000);
    expect(historyService.getResumeTime(1399, "tv", 2, 4)).toBe(997);
  });

  it("flushes pending history immediately when nativePlayerClosed or playbackEnded events fire", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
    });

    // Send playback progress which queues a 2-second debounce timer
    window.dispatchEvent(
      new CustomEvent("civettv:playbackProgress", {
        detail: { position: 420, duration: 7200 },
      })
    );

    expect(historyService.getPlaybackPosition(550, "movie")).toBe(420);

    // Dispatch nativePlayerClosed
    window.dispatchEvent(new CustomEvent("civettv:nativePlayerClosed"));

    // Storage is flushed immediately without waiting for timer
    const raw = storageService.get<any[]>("civettv_watch_history", []);
    expect(raw[0].playbackPosition).toBe(420);
    expect(historyService.getResumeTime(550, "movie")).toBe(417);
  });

  it("removes single history item", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
    });
    historyService.removeHistoryItem(550);
    expect(historyService.getHistory()).toEqual([]);
  });

  it("clears entire history", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
    });
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
    });
    expect(historyService.getHistory()).toHaveLength(2);

    historyService.clearHistory();
    expect(historyService.getHistory()).toEqual([]);
  });

  it("filters history by mediaType when specified", () => {
    historyService.addHistory({
      id: 550,
      media_type: "movie",
      title: "Fight Club",
    });
    historyService.addHistory({
      id: 1399,
      media_type: "tv",
      title: "Game of Thrones",
    });

    const allHistory = historyService.getHistory();
    const movieHistory = historyService.getHistory("movie");
    const tvHistory = historyService.getHistory("tv");

    expect(allHistory).toHaveLength(2);
    expect(movieHistory).toHaveLength(1);
    expect(movieHistory[0].title).toBe("Fight Club");
    expect(tvHistory).toHaveLength(1);
    expect(tvHistory[0].title).toBe("Game of Thrones");
  });
});

