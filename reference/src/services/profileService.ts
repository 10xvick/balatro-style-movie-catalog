import { storageService } from "./storage";

export interface UserProfile {
  id: string;
  name: string;
  avatarColor: string;
  password?: string; // Comma-separated normalized directions: e.g. "UP,RIGHT,DOWN,LEFT"
  createdAt: number;
}

const STORAGE_KEY_PROFILES = "civettv_profiles";
const STORAGE_KEY_ACTIVE_PROFILE = "civettv_active_profile_id";

export const AVATAR_PALETTE = [
  "#E50914",
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
];

const DEFAULT_PROFILE: UserProfile = {
  id: "default",
  name: "civet",
  avatarColor: "#E50914",
  createdAt: 0,
};

const DIRECTION_TO_CHAR: Record<string, string> = {
  UP: "1",
  DOWN: "2",
  LEFT: "3",
  RIGHT: "4",
};

export function isDirectionalPassword(pwd?: string): boolean {
  if (!pwd || typeof pwd !== "string") return false;
  const upper = pwd.toUpperCase();
  return (
    upper.includes("UP") ||
    upper.includes("DOWN") ||
    upper.includes("LEFT") ||
    upper.includes("RIGHT")
  );
}

export function normalizePin(directions?: string[] | string): string | undefined {
  if (!directions) return undefined;
  let list: string[];
  if (Array.isArray(directions)) {
    list = directions;
  } else if (typeof directions === "string") {
    if (directions.includes(",")) {
      list = directions.split(",");
    } else {
      list = directions.split("");
    }
  } else {
    return undefined;
  }

  const mapped = list
    .map((d) => {
      if (typeof d !== "string") return "";
      const trimmed = d.trim().toUpperCase();
      return DIRECTION_TO_CHAR[trimmed] || trimmed.replace(/\D/g, "");
    })
    .filter(Boolean);

  return mapped.length > 0 ? mapped.join("") : undefined;
}

export function canonicalPin(pin?: string[] | string): string | undefined {
  return normalizePin(pin);
}

export const profileService = {
  getProfiles(): UserProfile[] {
    const stored = storageService.get<UserProfile[] | null>(STORAGE_KEY_PROFILES, null);
    if (!stored || !Array.isArray(stored) || stored.length === 0) {
      storageService.set(STORAGE_KEY_PROFILES, [DEFAULT_PROFILE]);
      return [DEFAULT_PROFILE];
    }

    // If a profile relies on an old direction password, delete the profile
    let hasDeletions = false;
    const activeId = storageService.get<string>(STORAGE_KEY_ACTIVE_PROFILE, "default");
    let resetActiveToDefault = false;

    const cleaned: UserProfile[] = [];
    for (const p of stored) {
      if (!p || typeof p !== "object") continue;
      if (isDirectionalPassword(p.password)) {
        hasDeletions = true;
        if (p.id === activeId) {
          resetActiveToDefault = true;
        }
        if (p.id === "default") {
          // Default profile cannot be deleted; clear its directional password so it remains accessible
          const { password, ...rest } = p;
          cleaned.push(rest);
        }
        // Custom profiles with legacy directional passwords are deleted
        continue;
      }
      cleaned.push(p);
    }

    // Ensure default profile exists if somehow stripped
    if (!cleaned.some((p) => p.id === "default")) {
      cleaned.unshift(DEFAULT_PROFILE);
      hasDeletions = true;
    }

    if (hasDeletions) {
      storageService.set(STORAGE_KEY_PROFILES, cleaned);
      if (resetActiveToDefault) {
        storageService.set(STORAGE_KEY_ACTIVE_PROFILE, "default");
      }
    }

    return cleaned;
  },

  getActiveProfileId(): string {
    const activeId = storageService.get<string>(STORAGE_KEY_ACTIVE_PROFILE, "default");
    const profiles = this.getProfiles();
    if (!profiles.some((p) => p.id === activeId)) {
      storageService.set(STORAGE_KEY_ACTIVE_PROFILE, "default");
      return "default";
    }
    return activeId;
  },

  getActiveProfile(): UserProfile {
    const activeId = this.getActiveProfileId();
    const profiles = this.getProfiles();
    const found = profiles.find((p) => p.id === activeId);
    return found || profiles[0] || DEFAULT_PROFILE;
  },

  getProfile(id: string): UserProfile | undefined {
    return this.getProfiles().find((p) => p.id === id);
  },

  setActiveProfile(id: string): boolean {
    const profiles = this.getProfiles();
    const target = profiles.find((p) => p.id === id);
    if (!target) {
      return false;
    }

    const currentId = storageService.get<string>(STORAGE_KEY_ACTIVE_PROFILE, "default");
    if (currentId !== id) {
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(
          new CustomEvent("civettv:beforeProfileChanged", { detail: { fromId: currentId, toId: id } })
        );
      }
      storageService.set(STORAGE_KEY_ACTIVE_PROFILE, id);
      if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
        window.dispatchEvent(
          new CustomEvent("civettv:profileChanged", { detail: { profileId: id } })
        );
      }
    }
    return true;
  },

  createProfile(name: string, pinDirections?: string[] | string): UserProfile {
    const profiles = this.getProfiles();
    const trimmed = (name || "").trim();
    const finalName = trimmed || `Profile ${profiles.length + 1}`;
    const avatarColor = AVATAR_PALETTE[profiles.length % AVATAR_PALETTE.length];
    const password = normalizePin(pinDirections);
    const id = `profile_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    const newProfile: UserProfile = {
      id,
      name: finalName,
      avatarColor,
      ...(password ? { password } : {}),
      createdAt: Date.now(),
    };

    const updated = [...profiles, newProfile];
    storageService.set(STORAGE_KEY_PROFILES, updated);
    return newProfile;
  },

  deleteProfile(id: string): boolean {
    if (id === "default") {
      return false;
    }

    const profiles = this.getProfiles();
    const index = profiles.findIndex((p) => p.id === id);
    if (index === -1) {
      return false;
    }

    const updated = profiles.filter((p) => p.id !== id);
    storageService.set(STORAGE_KEY_PROFILES, updated);

    const activeId = storageService.get<string>(STORAGE_KEY_ACTIVE_PROFILE, "default");
    if (activeId === id) {
      this.setActiveProfile("default");
    }

    return true;
  },

  updatePin(id: string, pinDirections?: string[] | string): boolean {
    const profiles = this.getProfiles();
    const target = profiles.find((p) => p.id === id);
    if (!target) {
      return false;
    }

    const password = normalizePin(pinDirections);
    if (password) {
      target.password = password;
    } else {
      delete target.password;
    }

    storageService.set(STORAGE_KEY_PROFILES, profiles);
    return true;
  },

  verifyPin(id: string, pinDirections: string[] | string): boolean {
    const profiles = this.getProfiles();
    const target = profiles.find((p) => p.id === id);
    if (!target) {
      return false;
    }

    if (!target.password) {
      return true;
    }

    const inputCanonical = canonicalPin(pinDirections);
    const storedCanonical = canonicalPin(target.password);
    return inputCanonical !== undefined && inputCanonical === storedCanonical;
  },

  resetToDefault(): void {
    storageService.set(STORAGE_KEY_PROFILES, [DEFAULT_PROFILE]);
    storageService.set(STORAGE_KEY_ACTIVE_PROFILE, "default");
  },
};
