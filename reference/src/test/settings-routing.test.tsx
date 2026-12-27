import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../navigation/SpatialProvider";
import { Navbar } from "../components/Navbar";
import { SettingsView } from "../views/SettingsView";
import { PinView } from "../views/PinView";
import { profileService } from "../services/profileService";
import { preferencesService } from "../services/preferencesService";

describe("Navbar Profile Button & Categorized Settings Routing", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    sessionStorage.setItem("civettv_session_profile_active", "1");
    profileService.resetToDefault();
    preferencesService.resetPreferences();
    vi.restoreAllMocks();
  });

  describe("Navbar Profile Button", () => {
    it("renders Profile button with active profile name and User icon instead of generic Settings", () => {
      let navigatedTo = "";
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Navbar
            currentRoute="/"
            onNavigate={(to) => {
              navigatedTo = to;
            }}
          />
        </MemoryRouter>
      );

      // Should not have generic "Settings" button text
      expect(screen.queryByText(/^Settings$/i)).toBeNull();

      // Should have active profile name (default: "civet")
      const activeProfile = profileService.getActiveProfile();
      const profileBtn = screen.getByText(activeProfile.name).closest("button");
      expect(profileBtn).not.toBeNull();
      expect(profileBtn?.getAttribute("data-focus-key")).toBe("NAV_PROFILE");

      // Clicking navigates to /settings (or #/settings)
      fireEvent.click(profileBtn!);
      expect(navigatedTo).toMatch(/#?\/settings$/);
    });

    it("dynamically updates profile name when civettv:profileChanged event fires", () => {
      render(
        <MemoryRouter initialEntries={["/"]}>
          <Navbar currentRoute="/" />
        </MemoryRouter>
      );

      expect(screen.getByText("civet")).toBeInTheDocument();

      // Create and switch profile
      const newProfile = profileService.createProfile("MovieBuff");
      act(() => {
        profileService.setActiveProfile(newProfile.id);
      });

      expect(screen.getByText("MovieBuff")).toBeInTheDocument();
      expect(screen.queryByText("civet")).toBeNull();
    });

    it("marks Profile button active when current route starts with /settings", () => {
      render(
        <MemoryRouter initialEntries={["/settings/content"]}>
          <Navbar currentRoute="/settings/content" />
        </MemoryRouter>
      );

      const profileBtn = screen.getByText("civet").closest("button");
      expect(profileBtn).toHaveClass("active");
    });
  });

  describe("Categorized Settings Routes", () => {
    it("renders main settings menu with 5 categories (Profile, Content, Playback, Extraction, System)", () => {
      render(
        <MemoryRouter initialEntries={["/settings"]}>
          <Routes>
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("PROFILE")).toBeInTheDocument();
      expect(screen.getByText("CONTENT")).toBeInTheDocument();
      expect(screen.getByText("PLAYBACK")).toBeInTheDocument();
      expect(screen.getByText("EXTRACTION")).toBeInTheDocument();
      expect(screen.getByText("SYSTEM")).toBeInTheDocument();

      expect(document.querySelector("[data-focus-key='SETTING_TAB_PROFILE']")).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_TAB_CONTENT']")).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_TAB_PLAYBACK']")).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_TAB_EXTRACTION']")).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_TAB_SYSTEM']")).not.toBeNull();
    });

    it("drills down to Profile category when /settings/profile is accessed", () => {
      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      // Profile details should be displayed
      expect(screen.getByText("Current Profile")).toBeInTheDocument();
      expect(screen.getByText("Switch Profile")).toBeInTheDocument();
      expect(screen.getByText("Change PIN")).toBeInTheDocument();
    });

    it("route /settings/profile renders profile details, switch profile button, change PIN button", () => {
      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Current Profile")).toBeInTheDocument();
      expect(screen.getByText("civet")).toBeInTheDocument();
      expect(screen.getByText("Switch Profile")).toBeInTheDocument();
      expect(screen.getByText("Change PIN")).toBeInTheDocument();

      // Delete button is hidden or disabled for default profile
      const delBtn = screen.queryByText("Delete Profile");
      if (delBtn) {
        expect(delBtn.closest("button")).toBeDisabled();
      } else {
        expect(delBtn).toBeNull();
      }
    });

    it("route /settings/profile allows deleting a custom profile", async () => {
      const customProfile = profileService.createProfile("GuestUser");
      profileService.setActiveProfile(customProfile.id);

      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("GuestUser")).toBeInTheDocument();
      const delBtn = screen.getByText("Delete Profile").closest("button");
      expect(delBtn).not.toBeNull();
      expect(delBtn).not.toBeDisabled();

      act(() => {
        fireEvent.click(delBtn!);
      });

      // After deletion of active profile, falls back to default profile
      expect(profileService.getActiveProfile().id).toBe("default");
    });

    it("route /settings/content renders country filter and genre section toggles", () => {
      render(
        <MemoryRouter initialEntries={["/settings/content"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Region / Country Filter")).toBeInTheDocument();
      expect(screen.getByText("Genre Row Sort Order")).toBeInTheDocument();
      expect(screen.getByText("Action & Adventure")).toBeInTheDocument();
      expect(screen.getByText("Comedy")).toBeInTheDocument();
      expect(screen.getByText("Sci-Fi & Fantasy")).toBeInTheDocument();
    });

    it("route /settings/playback renders subtitle controls and autoplay toggle", () => {
      render(
        <MemoryRouter initialEntries={["/settings/playback"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Autoplay Next Episode")).toBeInTheDocument();
      expect(screen.getByText("Default Subtitle Language")).toBeInTheDocument();
    });

    it("route /settings/extraction renders extraction controls and server stream time without dead server blacklisting", () => {
      render(
        <MemoryRouter initialEntries={["/settings/extraction"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Parallel Extractors")).toBeInTheDocument();
      expect(screen.getByText("Extraction Timeout")).toBeInTheDocument();
      expect(screen.getByText("Region / Country Filter")).toBeInTheDocument();
      expect(screen.getByText("SERVER STREAM TIME")).toBeInTheDocument();
      expect(screen.queryByText("Dead Server Threshold")).toBeNull();
      expect(screen.queryByText(/DEAD SERVERS/i)).toBeNull();
    });

    it("route /settings/system renders cache controls and watch history clear button", () => {
      render(
        <MemoryRouter initialEntries={["/settings/system"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText(/Clear Temporary Cache/i)).toBeInTheDocument();
      expect(screen.getByText("Clear Watch History")).toBeInTheDocument();
      expect(screen.getByText("Reset Preferences")).toBeInTheDocument();
    });

    it("route /settings/profile allows removing PIN when profile has password", () => {
      const p = profileService.createProfile("ProtectedUser", ["UP", "DOWN"]);
      profileService.setActiveProfile(p.id);

      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      expect(screen.getByText("Remove PIN")).toBeInTheDocument();
      const removeBtn = screen.getByText("Remove PIN").closest("button");
      act(() => {
        fireEvent.click(removeBtn!);
      });

      expect(profileService.getActiveProfile().password).toBeUndefined();
      expect(screen.queryByText("Remove PIN")).not.toBeInTheDocument();
    });

    it("route /settings/profile opens clean /pin/change route and handles D-pad + OK/Back", async () => {
      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings/:category" element={<SettingsView />} />
            <Route path="/pin/change" element={<PinView />} />
          </Routes>
        </MemoryRouter>
      );

      const changePinBtn = screen.getByText("Change PIN").closest("button");
      act(() => {
        fireEvent.click(changePinBtn!);
      });

      await waitFor(() => {
        expect(document.querySelector(".pin-route-page")).toBeInTheDocument();
        expect(document.querySelector("h1, h2, h3, p")).toBeNull();
      });

      // Step 1: Enter arrows and press Enter
      act(() => {
        fireEvent.keyDown(window, { key: "ArrowUp" });
        fireEvent.keyDown(window, { key: "ArrowLeft" });
        fireEvent.keyDown(window, { key: "Enter" });
      });

      // Step 2 mismatch: Enter wrong arrows and press Enter
      act(() => {
        fireEvent.keyDown(window, { key: "ArrowDown" });
        fireEvent.keyDown(window, { key: "ArrowRight" });
        fireEvent.keyDown(window, { key: "Enter" });
      });

      expect(screen.getByText("Wrong PIN!")).toBeInTheDocument();

      // Step 2 match: Enter matching arrows and press Enter
      act(() => {
        fireEvent.keyDown(window, { key: "ArrowUp" });
        fireEvent.keyDown(window, { key: "ArrowLeft" });
        fireEvent.keyDown(window, { key: "Enter" });
      });

      await waitFor(() => {
        expect(document.querySelector(".pin-route-page")).not.toBeInTheDocument();
      });

      expect(profileService.getActiveProfile().password).toBe("13");
    });

    it("PIN input enforces numeric keypad (inputMode=numeric) and strictly rejects non-digits", async () => {
      render(
        <MemoryRouter initialEntries={["/pin/verify/1"]}>
          <Routes>
            <Route path="/pin/verify/:profileId" element={<PinView />} />
          </Routes>
        </MemoryRouter>
      );

      const input = screen.getByPlaceholderText("Enter PIN") as HTMLInputElement;
      expect(input).toHaveAttribute("inputmode", "numeric");
      expect(input).toHaveAttribute("pattern", "[0-9]*");

      // Attempt to enter letters
      act(() => {
        fireEvent.change(input, { target: { value: "abc" } });
      });
      expect(input.value).toBe("");

      // Enter mixed numbers and letters
      act(() => {
        fireEvent.change(input, { target: { value: "12a3b4" } });
      });
      expect(input.value).toBe("1234");
    });

    it("spatial navigation connects main settings menu and drill-down category view", () => {
      const { unmount } = render(
        <MemoryRouter initialEntries={["/settings"]}>
          <Routes>
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      const menuContainer = document.querySelector(".settings-menu-container");
      expect(menuContainer).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_TAB_PROFILE']")).toBeInTheDocument();

      unmount();

      render(
        <MemoryRouter initialEntries={["/settings/profile"]}>
          <Routes>
            <Route path="/settings" element={<SettingsView />} />
            <Route path="/settings/:category" element={<SettingsView />} />
          </Routes>
        </MemoryRouter>
      );

      const contentContainer = document.querySelector(".settings-detail-view");
      expect(contentContainer).not.toBeNull();
      expect(document.querySelector("[data-focus-key='SETTING_SWITCH_PROFILE']")).toBeInTheDocument();
    });
  });
});
