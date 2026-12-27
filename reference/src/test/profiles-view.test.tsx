import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { SpatialProvider } from "../navigation/SpatialProvider";
import { ProfilesView } from "../views/ProfilesView";
import { CreateProfileView } from "../views/CreateProfileView";
import { PinView } from "../views/PinView";
import { profileService } from "../services/profileService";
import { App } from "../App";

describe("Profiles Selection Screen View (ProfilesView & /profiles)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    profileService.resetToDefault();
    delete (window as any).CivetBridge;
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it("renders default 'civet' profile card and '+ Add Profile' button with hero header", () => {
    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <SpatialProvider>
          <ProfilesView />
        </SpatialProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Who's watching?")).toBeDefined();
    expect(screen.getByText("civet")).toBeDefined();
    expect(screen.getByText("Add Profile")).toBeDefined();

    const civetCard = screen.getByText("civet").closest(".profile-card");
    expect(civetCard).not.toBeNull();
    expect(civetCard?.getAttribute("data-focus-key")).toBe("PROFILE_CARD_default");

    const addCard = screen.getByText("Add Profile").closest(".profile-card");
    expect(addCard).not.toBeNull();
    expect(addCard?.getAttribute("data-focus-key")).toBe("PROFILE_CARD_ADD");
  });

  it("clicking 'civet' (no password) switches active profile, marks session active, and navigates to /home", async () => {
    let currentPath = "/profiles";
    const OnHome = () => {
      currentPath = "/home";
      return <div>Home Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles" element={<ProfilesView />} />
            <Route path="/home" element={<OnHome />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const civetCard = screen.getByText("civet").closest(".profile-card");
    expect(civetCard).not.toBeNull();

    fireEvent.click(civetCard!);

    await waitFor(() => {
      expect(sessionStorage.getItem("civettv_session_profile_active")).toBe("default");
      expect(profileService.getActiveProfileId()).toBe("default");
      expect(currentPath).toBe("/home");
    });
  });

  it("clicking a password-protected profile opens /pin/verify route", async () => {
    // Create a protected profile
    profileService.createProfile("Kids", ["UP", "DOWN"]);

    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles" element={<ProfilesView />} />
            <Route path="/pin/verify/:profileId" element={<PinView />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    expect(screen.getByText("Kids")).toBeDefined();
    const kidsCard = screen.getByText("Kids").closest(".profile-card");
    expect(kidsCard).not.toBeNull();

    fireEvent.click(kidsCard!);

    // Should navigate to /pin/verify/:profileId
    await waitFor(() => {
      expect(document.querySelector(".pin-route-page")).toBeInTheDocument();
      expect(document.querySelector("h1, h2, h3, p")).toBeNull();
    });
  });

  it("entering correct PIN on a password-protected profile activates profile and navigates to /home", async () => {
    const protectedProfile = profileService.createProfile("Secret", ["UP", "RIGHT"]);

    let currentPath = "/profiles";
    const OnHome = () => {
      currentPath = "/home";
      return <div>Home Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles" element={<ProfilesView />} />
            <Route path="/pin/verify/:profileId" element={<PinView />} />
            <Route path="/home" element={<OnHome />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const secretCard = screen.getByText("Secret").closest(".profile-card");
    fireEvent.click(secretCard!);

    await waitFor(() => {
      expect(document.querySelector(".pin-route-page")).toBeInTheDocument();
    });

    // Enter PIN: UP, RIGHT, Enter
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "ArrowRight" });
    fireEvent.keyDown(window, { key: "Enter" });

    await waitFor(() => {
      expect(sessionStorage.getItem("civettv_session_profile_active")).toBe(
        protectedProfile.id
      );
      expect(profileService.getActiveProfileId()).toBe(protectedProfile.id);
      expect(currentPath).toBe("/home");
    });
  });

  it("clicking '+ Add Profile' opens clean /profiles/create route and creates a new profile via /pin/create", async () => {
    const OnHome = () => {
      return <div>Home Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles" element={<ProfilesView />} />
            <Route path="/profiles/create" element={<CreateProfileView />} />
            <Route path="/pin/create" element={<PinView />} />
            <Route path="/" element={<OnHome />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const addCard = screen.getByText("Add Profile").closest(".profile-card");
    fireEvent.click(addCard!);

    await waitFor(() => {
      expect(document.querySelector(".profile-create-page")).toBeInTheDocument();
      expect(document.querySelector("h1, h2, h3, p")).toBeNull();
      expect(screen.getByPlaceholderText(/Profile Name/i)).toBeInTheDocument();
    });

    const nameInput = screen.getByPlaceholderText(/Profile Name/i);
    fireEvent.change(nameInput, { target: { value: "Guest" } });

    // OK / Enter: advances to clean /pin/create route
    fireEvent.keyDown(window, { key: "Enter", keyCode: 13 });

    await waitFor(() => {
      expect(document.querySelector(".pin-route-page")).toBeInTheDocument();
      expect(document.querySelector("h1, h2, h3, p")).toBeNull();
    });

    // Enter PIN: UP + Enter
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "Enter" });

    // Confirm PIN: UP + Enter
    fireEvent.keyDown(window, { key: "ArrowUp" });
    fireEvent.keyDown(window, { key: "Enter" });

    // Profile is created and returns to /profiles
    await waitFor(() => {
      const allProfiles = profileService.getProfiles();
      expect(allProfiles.some((p) => p.name === "Guest")).toBe(true);
    });
  });

  it("redirects to /profiles on cold boot if session profile is not active", async () => {
    sessionStorage.removeItem("civettv_session_profile_active");
    window.location.hash = "#/";

    render(<App />);

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/profiles");
      expect(screen.getByText("Who's watching?")).toBeDefined();
    });
  });

  it("handles back button on /profiles: does nothing on cold boot, navigates to / if session was already active", async () => {
    // 1. Cold boot on /profiles
    sessionStorage.removeItem("civettv_session_profile_active");
    window.location.hash = "#/profiles";

    const { unmount } = render(<App />);

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/profiles");
    });

    // Invoke navigateBack on cold boot
    act(() => {
      (window as any).navigateBack();
    });

    // Should stay on /profiles
    expect((window as any).currentRoute).toBe("/profiles");

    unmount();

    // 2. Active session on /profiles
    sessionStorage.setItem("civettv_session_profile_active", "default");
    window.location.hash = "#/profiles";

    render(<App />);

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/profiles");
    });

    // Invoke navigateBack when session is active
    act(() => {
      (window as any).navigateBack();
    });

    await waitFor(() => {
      expect((window as any).currentRoute).toBe("/home");
    });
  });
});
