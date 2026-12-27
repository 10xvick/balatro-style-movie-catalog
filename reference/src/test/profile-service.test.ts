import { describe, it, expect, beforeEach, vi } from "vitest";
import { profileService } from "../services/profileService";

describe("profileService", () => {
  beforeEach(() => {
    localStorage.clear();
    profileService.resetToDefault();
  });

  describe("Default Profile & Initialization", () => {
    it("initializes with default profile 'civet' when storage is empty", () => {
      const profiles = profileService.getProfiles();
      expect(profiles).toHaveLength(1);
      expect(profiles[0]).toEqual({
        id: "default",
        name: "civet",
        avatarColor: "#E50914",
        createdAt: 0,
      });
      expect(profileService.getActiveProfileId()).toBe("default");
      expect(profileService.getActiveProfile()).toEqual(profiles[0]);
    });

    it("verifies PIN for default profile returns true (no password set)", () => {
      expect(profileService.verifyPin("default", ["UP", "DOWN"])).toBe(true);
      expect(profileService.verifyPin("default", [])).toBe(true);
    });

    it("deletes custom profile from storage if it relies on old direction password", () => {
      const legacyProfiles = [
        { id: "default", name: "civet", avatarColor: "#E50914", createdAt: 0 },
        { id: "prof_legacy", name: "OldKids", password: "UP,RIGHT,DOWN,LEFT", avatarColor: "#3B82F6", createdAt: 123 },
        { id: "prof_numeric", name: "ModernUser", password: "1234", avatarColor: "#10B981", createdAt: 456 },
      ];
      localStorage.setItem("civettv_profiles", JSON.stringify(legacyProfiles));
      localStorage.setItem("civettv_active_profile_id", JSON.stringify("prof_legacy"));

      const profiles = profileService.getProfiles();
      expect(profiles).toHaveLength(2);
      expect(profiles.some((p) => p.id === "prof_legacy")).toBe(false);
      expect(profiles.some((p) => p.id === "prof_numeric")).toBe(true);
      expect(profileService.getActiveProfileId()).toBe("default");
    });

    it("clears directional password from default profile if present without deleting default", () => {
      const legacyDefault = [
        { id: "default", name: "civet", password: "UP,DOWN", avatarColor: "#E50914", createdAt: 0 },
      ];
      localStorage.setItem("civettv_profiles", JSON.stringify(legacyDefault));

      const profiles = profileService.getProfiles();
      expect(profiles).toHaveLength(1);
      expect(profiles[0].id).toBe("default");
      expect(profiles[0].password).toBeUndefined();
    });
  });

  describe("createProfile", () => {
    it("creates profile with trimmed name and normalized PIN", () => {
      const profile = profileService.createProfile("  Alice  ", ["up", "RIGHT", "Down", "left"]);
      expect(profile.name).toBe("Alice");
      expect(profile.password).toBe("1423");
      expect(profile.avatarColor).toBe("#3B82F6"); // Second color in palette (index 1)
      expect(profile.id).toMatch(/^profile_\d+_[a-z0-9]+$/);
      expect(profile.createdAt).toBeGreaterThan(0);

      const all = profileService.getProfiles();
      expect(all).toHaveLength(2);
      expect(all[1]).toEqual(profile);
    });

    it("creates profile without PIN when omitted or empty", () => {
      const profileNoPin = profileService.createProfile("Bob");
      expect(profileNoPin.password).toBeUndefined();

      const profileEmptyPin = profileService.createProfile("Charlie", ["", "  "]);
      expect(profileEmptyPin.password).toBeUndefined();
    });

    it("cycles avatar colors across multiple profiles", () => {
      // 0: default (#E50914)
      const p1 = profileService.createProfile("User 1"); // index 1: #3B82F6
      const p2 = profileService.createProfile("User 2"); // index 2: #10B981
      const p3 = profileService.createProfile("User 3"); // index 3: #F59E0B
      const p4 = profileService.createProfile("User 4"); // index 4: #8B5CF6
      const p5 = profileService.createProfile("User 5"); // index 5: #EC4899
      const p6 = profileService.createProfile("User 6"); // index 0: #E50914 (cycled)

      expect(p1.avatarColor).toBe("#3B82F6");
      expect(p2.avatarColor).toBe("#10B981");
      expect(p3.avatarColor).toBe("#F59E0B");
      expect(p4.avatarColor).toBe("#8B5CF6");
      expect(p5.avatarColor).toBe("#EC4899");
      expect(p6.avatarColor).toBe("#E50914");
    });

    it("generates fallback name when name is empty or only whitespace", () => {
      const profile = profileService.createProfile("   ");
      expect(profile.name).toMatch(/^Profile \d+$/);
    });
  });

  describe("verifyPin & updatePin", () => {
    it("validates correct PIN and rejects incorrect PIN", () => {
      const profile = profileService.createProfile("SecretUser", ["UP", "UP", "DOWN", "DOWN"]);
      expect(profileService.verifyPin(profile.id, ["UP", "UP", "DOWN", "DOWN"])).toBe(true);
      expect(profileService.verifyPin(profile.id, ["up", "UP", "down", "DOWN"])).toBe(true);
      expect(profileService.verifyPin(profile.id, ["UP", "UP", "DOWN"])).toBe(false);
      expect(profileService.verifyPin(profile.id, ["UP", "DOWN", "UP", "DOWN"])).toBe(false);
      expect(profileService.verifyPin("non_existent_id", ["UP"])).toBe(false);
    });

    it("updates PIN and clears PIN", () => {
      const profile = profileService.createProfile("Dave", ["LEFT", "RIGHT"]);
      expect(profileService.verifyPin(profile.id, ["LEFT", "RIGHT"])).toBe(true);

      // Update PIN
      const updated = profileService.updatePin(profile.id, ["UP", "DOWN"]);
      expect(updated).toBe(true);
      expect(profileService.verifyPin(profile.id, ["UP", "DOWN"])).toBe(true);
      expect(profileService.verifyPin(profile.id, ["LEFT", "RIGHT"])).toBe(false);

      // Clear PIN
      const cleared = profileService.updatePin(profile.id, []);
      expect(cleared).toBe(true);
      expect(profileService.verifyPin(profile.id, ["ANYTHING"])).toBe(true);
      const fetched = profileService.getProfiles().find((p) => p.id === profile.id);
      expect(fetched?.password).toBeUndefined();

      // Non-existent profile
      expect(profileService.updatePin("unknown_id", ["UP"])).toBe(false);
    });
  });

  describe("setActiveProfile", () => {
    it("switches active profile and dispatches civettv:profileChanged event", () => {
      const profile = profileService.createProfile("Eve");
      const eventHandler = vi.fn();
      window.addEventListener("civettv:profileChanged", eventHandler);

      const success = profileService.setActiveProfile(profile.id);
      expect(success).toBe(true);
      expect(profileService.getActiveProfileId()).toBe(profile.id);
      expect(profileService.getActiveProfile().name).toBe("Eve");
      expect(eventHandler).toHaveBeenCalledTimes(1);
      expect(eventHandler.mock.calls[0][0].detail).toEqual({ profileId: profile.id });

      // Setting to the same active profile does not dispatch another event
      profileService.setActiveProfile(profile.id);
      expect(eventHandler).toHaveBeenCalledTimes(1);

      window.removeEventListener("civettv:profileChanged", eventHandler);
    });

    it("rejects non-existent profile ID", () => {
      const success = profileService.setActiveProfile("fake_profile_id");
      expect(success).toBe(false);
      expect(profileService.getActiveProfileId()).toBe("default");
    });
  });

  describe("deleteProfile", () => {
    it("refuses to delete the default profile", () => {
      const result = profileService.deleteProfile("default");
      expect(result).toBe(false);
      expect(profileService.getProfiles()).toHaveLength(1);
    });

    it("deletes a custom profile", () => {
      const p1 = profileService.createProfile("Frank");
      expect(profileService.getProfiles()).toHaveLength(2);

      const deleted = profileService.deleteProfile(p1.id);
      expect(deleted).toBe(true);
      expect(profileService.getProfiles()).toHaveLength(1);
      expect(profileService.getProfiles().find((p) => p.id === p1.id)).toBeUndefined();
    });

    it("resets active profile to default if the deleted profile was active", () => {
      const p1 = profileService.createProfile("Grace");
      profileService.setActiveProfile(p1.id);
      expect(profileService.getActiveProfileId()).toBe(p1.id);

      const eventHandler = vi.fn();
      window.addEventListener("civettv:profileChanged", eventHandler);

      profileService.deleteProfile(p1.id);
      expect(profileService.getActiveProfileId()).toBe("default");
      expect(eventHandler).toHaveBeenCalledWith(
        expect.objectContaining({ detail: { profileId: "default" } })
      );

      window.removeEventListener("civettv:profileChanged", eventHandler);
    });

    it("returns false when deleting a non-existent profile", () => {
      const deleted = profileService.deleteProfile("unknown_123");
      expect(deleted).toBe(false);
    });
  });

  describe("resetToDefault", () => {
    it("resets all profiles and active profile to default", () => {
      profileService.createProfile("User 1");
      profileService.createProfile("User 2");
      expect(profileService.getProfiles().length).toBe(3);

      profileService.resetToDefault();
      expect(profileService.getProfiles().length).toBe(1);
      expect(profileService.getActiveProfileId()).toBe("default");
      expect(profileService.getProfiles()[0].id).toBe("default");
    });
  });
});
