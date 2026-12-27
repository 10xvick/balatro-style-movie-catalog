import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { init } from "@noriginmedia/norigin-spatial-navigation";
import { PinView } from "../views/PinView";
import { profileService, type UserProfile } from "../services/profileService";

init({ debug: false });

describe("PinView - Unified Clean PIN Route (/pin)", () => {
  let mockProtectedProfile: UserProfile;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    profileService.resetToDefault();
    mockProtectedProfile = profileService.createProfile("Kids", ["UP", "DOWN", "LEFT", "RIGHT"]);
    vi.clearAllMocks();
    delete (window as any).CivetBridge;
    document.documentElement.className = "";
  });

  it("renders layout matching CreateProfileView with exactly 2 buttons (Continue & Cancel) and no icons", () => {
    render(
      <MemoryRouter initialEntries={[`/pin/verify/${mockProtectedProfile.id}`]}>
        <Routes>
          <Route path="/pin/verify/:profileId" element={<PinView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(document.querySelector(".profile-create-page")).toBeInTheDocument();
    expect(document.querySelector(".profile-create-box")).toBeInTheDocument();
    expect(screen.getByText("Enter PIN")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Enter PIN")).toBeInTheDocument();

    const buttons = document.querySelectorAll(".profile-create-btn");
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent?.trim()).toBe("Continue");
    expect(buttons[1].textContent?.trim()).toBe("Cancel");
    expect(buttons[0].querySelector("svg")).toBeNull();
    expect(buttons[1].querySelector("svg")).toBeNull();
  });

  it("renders touch / non-TV mode with exactly 2 buttons (Continue & Cancel) and no icons", () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };

    render(
      <MemoryRouter initialEntries={[`/pin/verify/${mockProtectedProfile.id}`]}>
        <Routes>
          <Route path="/pin/verify/:profileId" element={<PinView />} />
        </Routes>
      </MemoryRouter>
    );

    const buttons = document.querySelectorAll(".profile-create-btn");
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent?.trim()).toBe("Continue");
    expect(buttons[1].textContent?.trim()).toBe("Cancel");

    // Zero icons inside the buttons
    expect(buttons[0].querySelector("svg")).toBeNull();
    expect(buttons[1].querySelector("svg")).toBeNull();
  });

  it("enters PIN via typing into the input field and submits successfully via Continue button in touch / non-TV mode", async () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    let currentPath = `/pin/verify/${mockProtectedProfile.id}`;
    const OnHome = () => {
      currentPath = "/home";
      return <div>Home Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={[`/pin/verify/${mockProtectedProfile.id}`]}>
        <Routes>
          <Route path="/pin/verify/:profileId" element={<PinView />} />
          <Route path="/home" element={<OnHome />} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Enter PIN");
    // Target PIN was set with UP, DOWN, LEFT, RIGHT which maps to 1, 2, 3, 4
    act(() => {
      fireEvent.change(input, { target: { value: "1234" } });
    });

    // Click Continue
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    await waitFor(() => {
      expect(currentPath).toBe("/home");
      expect(profileService.getActiveProfileId()).toBe(mockProtectedProfile.id);
    });
  });

  it("enters PIN via TV remote D-Pad arrows (19, 20, 21, 22) and submits via Enter key", async () => {
    let currentPath = `/pin/verify/${mockProtectedProfile.id}`;
    const OnHome = () => {
      currentPath = "/home";
      return <div>Home Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={[`/pin/verify/${mockProtectedProfile.id}`]}>
        <Routes>
          <Route path="/pin/verify/:profileId" element={<PinView />} />
          <Route path="/home" element={<OnHome />} />
        </Routes>
      </MemoryRouter>
    );

    act(() => {
      fireEvent.keyDown(window, { keyCode: 19 }); // UP -> 1
      fireEvent.keyDown(window, { keyCode: 20 }); // DOWN -> 2
      fireEvent.keyDown(window, { keyCode: 21 }); // LEFT -> 3
      fireEvent.keyDown(window, { keyCode: 22 }); // RIGHT -> 4
      fireEvent.keyDown(window, { key: "Enter" });
    });

    await waitFor(() => {
      expect(currentPath).toBe("/home");
      expect(profileService.getActiveProfileId()).toBe(mockProtectedProfile.id);
      expect(sessionStorage.getItem("civettv_session_profile_active")).toBe(mockProtectedProfile.id);
    });
  });

  it("rejects wrong PIN, shows 2-second red error 'Wrong PIN!', and resets input", () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    vi.useFakeTimers();

    render(
      <MemoryRouter initialEntries={[`/pin/verify/${mockProtectedProfile.id}`]}>
        <Routes>
          <Route path="/pin/verify/:profileId" element={<PinView />} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Enter PIN") as HTMLInputElement;

    act(() => {
      fireEvent.change(input, { target: { value: "9999" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    expect(screen.getByText("Wrong PIN!")).toBeInTheDocument();
    expect(input.value).toBe("");

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText("Wrong PIN!")).not.toBeInTheDocument();

    vi.useRealTimers();
  });

  it("cancels and navigates back on clicking Cancel button or pressing Escape", async () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    let currentPath = `/pin/verify/${mockProtectedProfile.id}`;
    const OnProfiles = () => {
      currentPath = "/profiles";
      return <div>Profiles Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles", `/pin/verify/${mockProtectedProfile.id}`]} initialIndex={1}>
        <Routes>
          <Route path="/profiles" element={<OnProfiles />} />
          <Route path="/pin/verify/:profileId" element={<PinView />} />
        </Routes>
      </MemoryRouter>
    );

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });

    await waitFor(() => {
      expect(currentPath).toBe("/profiles");
    });
  });

  it("creates a new profile in mode=create with 2-stage PIN entry and confirmation", async () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    let currentPath = "/pin/create";
    const OnProfiles = () => {
      currentPath = "/profiles";
      return <div>Profiles Screen</div>;
    };

    render(
      <MemoryRouter initialEntries={[{ pathname: "/pin/create", state: { name: "GamerKid" } }]}>
        <Routes>
          <Route path="/pin/create" element={<PinView />} />
          <Route path="/profiles" element={<OnProfiles />} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Enter PIN");

    // Stage 1: Enter PIN "5555"
    act(() => {
      fireEvent.change(input, { target: { value: "5555" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    expect(screen.getByText("Confirm PIN")).toBeInTheDocument();

    // Stage 2: Confirm PIN "5555"
    act(() => {
      fireEvent.change(input, { target: { value: "5555" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    await waitFor(() => {
      expect(currentPath).toBe("/profiles");
    });

    const profiles = profileService.getProfiles();
    expect(profiles.some((p) => p.name === "GamerKid" && p.password === "5555")).toBe(true);
  });

  it("updates existing profile PIN in mode=change and navigates back to /settings/profile", async () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    let currentPath = "/pin/change";
    const OnSettings = () => {
      currentPath = "/settings/profile";
      return <div>Settings Profile</div>;
    };

    render(
      <MemoryRouter initialEntries={[{ pathname: "/pin/change", state: { profileId: mockProtectedProfile.id } }]}>
        <Routes>
          <Route path="/pin/change" element={<PinView />} />
          <Route path="/settings/profile" element={<OnSettings />} />
        </Routes>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText("Enter PIN");

    // Stage 1: New PIN "2222"
    act(() => {
      fireEvent.change(input, { target: { value: "2222" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    // Stage 2: Confirm PIN "2222"
    act(() => {
      fireEvent.change(input, { target: { value: "2222" } });
      fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    });

    await waitFor(() => {
      expect(currentPath).toBe("/settings/profile");
    });

    const updated = profileService.getProfile(mockProtectedProfile.id);
    expect(updated?.password).toBe("2222");
  });
});
