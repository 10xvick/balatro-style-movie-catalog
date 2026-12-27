import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { SettingsView } from "../views/SettingsView";
import { nativeBridge, type DownloadItem } from "../services/nativeBridge";
import { profileService } from "../services/profileService";
import { preferencesService } from "../services/preferencesService";

describe("SettingsView - Downloads Category & Native Bridge", () => {
  let mockDownloads: DownloadItem[] = [];

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem("civettv_session_profile_active", "1");
    profileService.resetToDefault();
    preferencesService.resetPreferences();
    mockDownloads = [];

    vi.spyOn(nativeBridge, "getDownloads").mockImplementation(() => mockDownloads);
    vi.spyOn(nativeBridge, "cancelDownload").mockImplementation(() => {});
    vi.spyOn(nativeBridge, "deleteDownloadedFile").mockImplementation(() => true);
    vi.spyOn(nativeBridge, "playDownloadedFile").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders the Downloads category tab with label and icon", () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <Routes>
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    const downloadsTab = screen.getByText("DOWNLOADS");
    expect(downloadsTab).toBeInTheDocument();
  });

  it("shows empty state when no downloads are available", () => {
    render(
      <MemoryRouter initialEntries={["/settings/downloads"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("No Downloaded Media")).toBeInTheDocument();
    expect(screen.getByText("Downloads/Civet")).toBeInTheDocument();
  });

  it("displays active download with progress and allows cancellation", () => {
    mockDownloads = [
      {
        fileName: "Fight_Club.mp4",
        title: "Fight Club (1999)",
        sizeBytes: 150 * 1024 * 1024,
        totalBytes: 500 * 1024 * 1024,
        status: "downloading",
        progress: 30,
      },
    ];

    render(
      <MemoryRouter initialEntries={["/settings/downloads"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Fight Club (1999)")).toBeInTheDocument();
    expect(screen.getByText(/Downloading: 30%/i)).toBeInTheDocument();

    const cancelBtn = screen.getByText("Cancel").closest("button");
    expect(cancelBtn).toBeInTheDocument();
    fireEvent.click(cancelBtn!);
    expect(nativeBridge.cancelDownload).toHaveBeenCalledWith("Fight_Club.mp4");
  });

  it("displays multiple active concurrent downloads with distinct progress bars and individual cancel actions", () => {
    mockDownloads = [
      {
        fileName: "Movie_A.mp4",
        title: "Movie A",
        sizeBytes: 100 * 1024 * 1024,
        totalBytes: 500 * 1024 * 1024,
        status: "downloading",
        progress: 20,
      },
      {
        fileName: "Movie_B.mp4",
        title: "Movie B",
        sizeBytes: 300 * 1024 * 1024,
        totalBytes: 400 * 1024 * 1024,
        status: "downloading",
        progress: 75,
      },
    ];

    render(
      <MemoryRouter initialEntries={["/settings/downloads"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Movie A")).toBeInTheDocument();
    expect(screen.getByText(/Downloading: 20%/i)).toBeInTheDocument();
    expect(screen.getByText("Movie B")).toBeInTheDocument();
    expect(screen.getByText(/Downloading: 75%/i)).toBeInTheDocument();

    const cancelButtons = screen.getAllByText("Cancel");
    expect(cancelButtons).toHaveLength(2);

    // Cancel Movie B
    fireEvent.click(cancelButtons[1]);
    expect(nativeBridge.cancelDownload).toHaveBeenCalledWith("Movie_B.mp4");
  });

  it("displays completed downloads with Play and Delete actions", () => {
    mockDownloads = [
      {
        fileName: "Interstellar.mp4",
        title: "Interstellar",
        sizeBytes: 1200 * 1024 * 1024,
        status: "completed",
        progress: 100,
        lastModified: Date.now(),
      },
    ];

    render(
      <MemoryRouter initialEntries={["/settings/downloads"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Interstellar")).toBeInTheDocument();
    expect(screen.getByText(/1.2 GB • Interstellar.mp4/i)).toBeInTheDocument();

    const playBtn = screen.getByText("Play").closest("button");
    expect(playBtn).toBeInTheDocument();
    fireEvent.click(playBtn!);
    expect(nativeBridge.playDownloadedFile).toHaveBeenCalledWith("Interstellar.mp4");

    const deleteBtn = screen.getByText("Delete").closest("button");
    expect(deleteBtn).toBeInTheDocument();
    fireEvent.click(deleteBtn!);
    expect(nativeBridge.deleteDownloadedFile).toHaveBeenCalledWith("Interstellar.mp4");
  });

  it("updates real-time when window events civettv:downloadProgress and downloadComplete fire", () => {
    render(
      <MemoryRouter initialEntries={["/settings/downloads"]}>
        <Routes>
          <Route path="/settings/:category" element={<SettingsView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("No Downloaded Media")).toBeInTheDocument();

    // Simulate download progressing
    mockDownloads = [
      {
        fileName: "The_Matrix.mp4",
        title: "The Matrix",
        sizeBytes: 250 * 1024 * 1024,
        status: "downloading",
        progress: 50,
      },
    ];

    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:downloadProgress", {
          detail: { title: "The Matrix", percent: 50, bytesDownloaded: 250 * 1024 * 1024, totalBytes: 500 * 1024 * 1024 },
        })
      );
    });

    expect(screen.getByText("The Matrix")).toBeInTheDocument();
    expect(screen.getByText(/Downloading: 50%/i)).toBeInTheDocument();

    // Simulate download completed
    mockDownloads = [
      {
        fileName: "The_Matrix.mp4",
        title: "The Matrix",
        sizeBytes: 500 * 1024 * 1024,
        status: "completed",
        progress: 100,
      },
    ];

    act(() => {
      window.dispatchEvent(
        new CustomEvent("civettv:downloadComplete", {
          detail: { title: "The Matrix", uri: "content://downloads/123" },
        })
      );
    });

    expect(screen.getByText("Play")).toBeInTheDocument();
    expect(screen.getByText("Delete")).toBeInTheDocument();
  });
});
