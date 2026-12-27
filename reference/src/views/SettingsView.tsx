import React, { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  User,
  Sliders,
  Settings,
  Tv,
  Zap,
  HardDrive,
  Download,
  Play,
  Trash2,
  RefreshCw,
  X,
  Users,
  ChevronRight,
} from "lucide-react";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import { profileService, type UserProfile } from "../services/profileService";
import {
  favoritePeopleService,
  type FavoritePersonItem,
} from "../services/favoritePeopleService";
import { historyService } from "../services/historyService";
import { nativeBridge, type DownloadItem } from "../services/nativeBridge";
import {
  preferencesService,
  type SitePreferences,
  AVAILABLE_COUNTRIES,
  AVAILABLE_SUBTITLE_LANGUAGES,
  AVAILABLE_GENRE_SECTIONS,
  TOTAL_AVAILABLE_SERVERS,
} from "../services/preferencesService";
import { allServerConfigs } from "../api/servers";
import {
  getServerStreamTimes,
  sortServersByStreamTime,
} from "../api/serverMemory";
import { tmdb } from "../api/tmdb";
import { subdlService } from "../services/subdlService";
import { SafeZone } from "../components/SafeZone";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { FocusableCard } from "../components/primitives/FocusableCard";
import { FocusableSelect } from "../components/primitives/FocusableSelect";
import { FocusableRange } from "../components/primitives/FocusableRange";

export type SettingsCategory =
  | "profile"
  | "content"
  | "playback"
  | "extraction"
  | "system"
  | "downloads";

export interface SettingsViewProps {
  category?: SettingsCategory;
  subpage?: string;
}

interface CategoryTabItem {
  id: SettingsCategory;
  label: string;
  icon: React.ReactNode;
}

const SETTINGS_CATEGORIES: CategoryTabItem[] = [
  { id: "profile", label: "Profile", icon: <User className="icon-sm" /> },
  { id: "content", label: "Content", icon: <Sliders className="icon-sm" /> },
  { id: "playback", label: "Playback", icon: <Tv className="icon-sm" /> },
  { id: "extraction", label: "Extraction", icon: <Zap className="icon-sm" /> },
  { id: "system", label: "System", icon: <HardDrive className="icon-sm" /> },
  { id: "downloads", label: "Downloads", icon: <Download className="icon-sm" /> },
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

const getFirstControlForCategory = (cat: SettingsCategory, sub?: string): string => {
  if (cat === "content" && sub === "favorites") {
    const all = favoritePeopleService.getAllFavoritePeople();
    if (all.length > 0) {
      return `SETTING_FAV_CARD_${all[0].id}`;
    }
    return "NAV_BACK";
  }
  switch (cat) {
    case "profile":
      return "SETTING_SWITCH_PROFILE";
    case "content":
      return "SETTING_COUNTRY_SELECT";
    case "playback":
      return "SETTING_AUTOPLAY_TOGGLE";
    case "extraction":
      return "SETTING_TIMEOUT_RANGE";
    case "system":
      return "SETTING_RESET_PREFS";
    case "downloads":
      return "SETTING_DOWNLOADS_REFRESH";
  }
};

let lastActiveSettingsCategory: SettingsCategory = "profile";

export const SettingsView: React.FC<SettingsViewProps> = ({
  category: propCategory,
  subpage: propSubpage,
}) => {
  const navigate = useNavigate();
  const { category: paramCategory, subpage: paramSubpage } = useParams<{
    category?: string;
    subpage?: string;
  }>();

  const validCategories: SettingsCategory[] = [
    "profile",
    "content",
    "playback",
    "extraction",
    "system",
    "downloads",
  ];
  const isDrillDown = Boolean(propCategory || paramCategory);
  const activeCandidate = propCategory || paramCategory || "profile";
  const activeCategory: SettingsCategory = validCategories.includes(
    activeCandidate as any,
  )
    ? (activeCandidate as SettingsCategory)
    : "profile";

  const activeSubpage = propSubpage || paramSubpage;

  if (isDrillDown) {
    lastActiveSettingsCategory = activeCategory;
  }

  useEffect(() => {
    return () => {
      if (
        typeof window !== "undefined" &&
        !window.location.hash.includes("/settings")
      ) {
        lastActiveSettingsCategory = "profile";
      }
    };
  }, []);

  const [activeProfile, setActiveProfile] = useState<UserProfile>(() =>
    profileService.getActiveProfile(),
  );
  const [preferences, setPreferences] = useState<SitePreferences>(() =>
    preferencesService.getPreferences(),
  );
  const isDebug = nativeBridge.isDebug();
  const [downloads, setDownloads] = useState<DownloadItem[]>(() =>
    nativeBridge.getDownloads(),
  );
  const [serverStreamTimes, setServerStreamTimes] = useState<
    Record<string, number>
  >(() => getServerStreamTimes());
  const [favPeople, setFavPeople] = useState<FavoritePersonItem[]>(() =>
    favoritePeopleService.getAllFavoritePeople(),
  );
  const [cacheSizeStr, setCacheSizeStr] = useState<string>("0 B");
  const [message, setMessage] = useState<string | null>(null);
  const messageTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const getCategorySummary = (cat: SettingsCategory): string => {
    switch (cat) {
      case "profile":
        return `${activeProfile.name} • ${activeProfile.password ? "Protected with PIN" : "No PIN Set"}`;
      case "content": {
        const country =
          AVAILABLE_COUNTRIES.find((c) => c.code === (preferences.selectedCountry || "ALL"))?.label ||
          "All Regions";
        const favCount = favPeople.length;
        return `${country} • ${favCount} Favorite${favCount === 1 ? "" : "s"}`;
      }
      case "playback": {
        const lang =
          AVAILABLE_SUBTITLE_LANGUAGES.find(
            (l) => l.code === (preferences.subtitleLanguages?.[0] || "en"),
          )?.label || "English";
        return `Autoplay ${preferences.autoPlayNext ? "ON" : "OFF"} • Subtitles: ${lang}`;
      }
      case "extraction": {
        const workers = preferences.maxConcurrentIframes ?? 2;
        return `${preferences.extractionTimeoutSeconds ?? 60}s Timeout • ${workers} Parallel Worker${workers === 1 ? "" : "s"}`;
      }
      case "system":
        return `${cacheSizeStr} App Cache • Local Storage`;
      case "downloads":
        return `${downloads.length} Item${downloads.length === 1 ? "" : "s"} • Downloads/Civet`;
    }
  };

  const getCategoryTitle = (cat: SettingsCategory, sub?: string): string => {
    if (cat === "content" && sub === "favorites") {
      return "CONTENT & DISCOVERY > FAVOURITE CAST & CREW";
    }
    switch (cat) {
      case "profile":
        return "PROFILE SETTINGS";
      case "content":
        return "CONTENT & DISCOVERY";
      case "playback":
        return "PLAYBACK PREFERENCES";
      case "extraction":
        return "EXTRACTION & SERVERS";
      case "system":
        return "SYSTEM & STORAGE";
      case "downloads":
        return "DOWNLOADS";
    }
  };

  const getCategoryIcon = (cat: SettingsCategory, sub?: string) => {
    if (cat === "content" && sub === "favorites") {
      return <Users className="settings-icon-header" />;
    }
    return (
      SETTINGS_CATEGORIES.find((c) => c.id === cat)?.icon || (
        <Settings className="settings-icon-header" />
      )
    );
  };

  const showToast = useCallback((msg: string) => {
    setMessage(msg);
    if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    messageTimerRef.current = setTimeout(() => {
      if (typeof window !== "undefined") {
        setMessage(null);
      }
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (messageTimerRef.current) clearTimeout(messageTimerRef.current);
    };
  }, []);

  const updateCacheSize = useCallback(async () => {
    try {
      if (nativeBridge.raw) {
        const bytes = nativeBridge.getCacheSizeBytes();
        setCacheSizeStr(formatBytes(bytes));
        return;
      }
      if (typeof navigator !== "undefined" && navigator.storage?.estimate) {
        const estimate = await navigator.storage.estimate();
        setCacheSizeStr(formatBytes(estimate.usage || 0));
        return;
      }
    } catch (err) {
      console.warn("Failed to get cache size:", err);
    }
    setCacheSizeStr("0 B");
  }, []);

  useEffect(() => {
    updateCacheSize();
  }, [updateCacheSize]);

  const refreshDownloads = useCallback(() => {
    const list = nativeBridge.getDownloads();
    setDownloads(list);
  }, []);

  useEffect(() => {
    refreshDownloads();
    const handleProgress = () => {
      refreshDownloads();
    };
    const handleComplete = (e: any) => {
      refreshDownloads();
      const title = e?.detail?.title || "Video";
      showToast(`${title} download complete`);
    };
    const handleError = (e: any) => {
      refreshDownloads();
      const err = e?.detail?.error || "Download failed";
      showToast(err);
    };

    window.addEventListener("civettv:downloadProgress", handleProgress);
    window.addEventListener("civettv:downloadComplete", handleComplete);
    window.addEventListener("civettv:downloadError", handleError);

    return () => {
      window.removeEventListener("civettv:downloadProgress", handleProgress);
      window.removeEventListener("civettv:downloadComplete", handleComplete);
      window.removeEventListener("civettv:downloadError", handleError);
    };
  }, [refreshDownloads, showToast]);

  const getPreferredTarget = useCallback(() => {
    return isDrillDown
      ? getFirstControlForCategory(activeCategory)
      : `SETTING_TAB_${lastActiveSettingsCategory.toUpperCase()}`;
  }, [isDrillDown, activeCategory]);

  const {
    ref: containerRef,
    focusKey: currentFocusKey,
    focusSelf,
  } = useFocusable({
    focusKey: "SETTINGS_VIEW",
    preferredChildFocusKey: getPreferredTarget(),
    onFocus: () => {
      const target = getPreferredTarget();
      if (doesFocusableExist(target)) {
        setFocus(target);
      }
    },
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  const { ref: sectionRef, focusKey: sectionFocusKey } = useFocusable({
    focusKey: isDrillDown ? "SETTINGS_CONTENT" : "SETTINGS_SIDEBAR",
    preferredChildFocusKey: getPreferredTarget(),
    onFocus: () => {
      const target = getPreferredTarget();
      if (doesFocusableExist(target)) {
        setFocus(target);
      }
    },
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  const refreshData = useCallback(() => {
    setActiveProfile(profileService.getActiveProfile());
    setFavPeople(favoritePeopleService.getAllFavoritePeople());
  }, []);

  useEffect(() => {
    const handleProfileChange = () => {
      setActiveProfile(profileService.getActiveProfile());
      setPreferences(preferencesService.getPreferences());
    };
    const handleFavPeopleUpdate = () => refreshData();
    const handlePreferencesUpdate = (e: any) => {
      if (e.detail) setPreferences(e.detail);
    };
    const handleStreamTimeUpdate = (e: CustomEvent<Record<string, number>>) =>
      setServerStreamTimes(e.detail || getServerStreamTimes());

    window.addEventListener("civettv:profileChanged", handleProfileChange);
    window.addEventListener("civettv:favoritePeopleUpdated", handleFavPeopleUpdate);
    window.addEventListener(
      "civettv:preferencesUpdated",
      handlePreferencesUpdate,
    );
    window.addEventListener(
      "civettv:serverStreamTimeUpdated",
      handleStreamTimeUpdate as EventListener,
    );
    return () => {
      window.removeEventListener(
        "civettv:profileChanged",
        handleProfileChange,
      );
      window.removeEventListener(
        "civettv:favoritePeopleUpdated",
        handleFavPeopleUpdate,
      );
      window.removeEventListener(
        "civettv:preferencesUpdated",
        handlePreferencesUpdate,
      );
      window.removeEventListener(
        "civettv:serverStreamTimeUpdated",
        handleStreamTimeUpdate as EventListener,
      );
    };
  }, [refreshData]);

  // Backfill missing profile photos for favorite cast & crew
  useEffect(() => {
    let cancelled = false;
    const missing = favPeople.filter((p) => !p.profile_path && p.id);
    if (missing.length === 0) return;

    Promise.all(
      missing.map((p) =>
        tmdb
          .personDetails(p.id)
          .then((details) => {
            if (details?.profile_path) {
              return { id: p.id, profile_path: details.profile_path };
            }
            return null;
          })
          .catch(() => null),
      ),
    ).then((results) => {
      if (cancelled) return;
      const updates = results.filter(
        (r): r is { id: number; profile_path: string } => r !== null,
      );
      if (updates.length > 0) {
        let changed = false;
        const lists = favoritePeopleService.getLists();
        for (const list of lists) {
          for (const item of list.items) {
            const upd = updates.find((u) => u.id === item.id);
            if (upd && !item.profile_path) {
              item.profile_path = upd.profile_path;
              changed = true;
            }
          }
        }
        if (changed) {
          favoritePeopleService.saveLists(lists);
          setFavPeople(favoritePeopleService.getAllFavoritePeople());
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [favPeople]);

  const handleRemovePin = useCallback(() => {
    profileService.updatePin(activeProfile.id, undefined);
    setActiveProfile(profileService.getActiveProfile());
    showToast("PIN removed");
  }, [activeProfile.id, showToast]);

  // Initial focus management
  useEffect(() => {
    const activeEl = document.activeElement;
    const currentKey =
      typeof window !== "undefined" && (window as any).getCurrentFocusKey
        ? (window as any).getCurrentFocusKey()
        : null;
    if (currentKey?.startsWith("NAV_") || activeEl?.closest(".navbar-header")) {
      return;
    }

    const timer = setTimeout(() => {
      const curActive = document.activeElement;
      if (curActive?.closest(".navbar-header")) return;

      if (!isDrillDown) {
        const targetTab = `SETTING_TAB_${lastActiveSettingsCategory.toUpperCase()}`;
        if (doesFocusableExist(targetTab)) {
          setFocus(targetTab);
        } else {
          setFocus("SETTING_TAB_PROFILE");
        }
      } else {
        const firstKey = getFirstControlForCategory(activeCategory, activeSubpage);
        if (doesFocusableExist(firstKey)) {
          setFocus(firstKey);
        } else {
          focusSelf();
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [isDrillDown, activeCategory, activeSubpage, focusSelf]);

  const handleNavUp = () => {
    if (doesFocusableExist("NAV_PROFILE")) {
      setFocus("NAV_PROFILE");
      return false;
    }
    return true;
  };

  const handlePaneLeft = () => {
    if (activeSubpage) {
      navigate(`/settings/${activeCategory}`);
      return false;
    }
    const tabKey = `SETTING_TAB_${activeCategory.toUpperCase()}`;
    if (doesFocusableExist(tabKey)) {
      setFocus(tabKey);
      return false;
    }
    return true;
  };

  const handleToggleAutoplay = () => {
    const nextVal = !preferences.autoPlayNext;
    const updated = preferencesService.updatePreferences({
      autoPlayNext: nextVal,
    });
    setPreferences(updated);
  };

  const handleToggleGenreSort = () => {
    const cur = preferences.genreSortOrder || "new_to_old";
    const nextVal = cur === "new_to_old" ? "top_to_low" : "new_to_old";
    const updated = preferencesService.updatePreferences({
      genreSortOrder: nextVal,
    });
    setPreferences(updated);
  };

  const handleToggleAdultSearch = () => {
    const nextVal = !preferences.includeAdultSearch;
    const updated = preferencesService.setIncludeAdultSearch(nextVal);
    setPreferences(updated);
  };

  const handleToggleManualServerSelection = () => {
    const nextVal = !preferences.enableManualServerSelection;
    const updated = preferencesService.setEnableManualServerSelection(nextVal);
    setPreferences(updated);
  };

  const handleResetPreferences = () => {
    const reset = preferencesService.resetPreferences();
    setPreferences(reset);
    showToast("Preferences reset to defaults");
  };

  const handleClearHistory = () => {
    historyService.clearHistory();
    showToast("Watch history cleared");
  };

  const handleClearCache = async () => {
    try {
      nativeBridge.clearAppCache();
      if (typeof window !== "undefined" && "caches" in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
      subdlService.clearCache();
      if (typeof window !== "undefined" && window.sessionStorage) {
        sessionStorage.clear();
      }
    } catch (err) {
      console.error("Failed to clear cache:", err);
    }
    setCacheSizeStr("0 B");
    showToast("Temporary cache cleared successfully");
    setTimeout(() => updateCacheSize(), 500);
  };

  const handleDeleteProfile = () => {
    if (activeProfile.id === "default") return;
    const deletedName = activeProfile.name;
    const ok = profileService.deleteProfile(activeProfile.id);
    if (ok) {
      setActiveProfile(profileService.getActiveProfile());
      showToast(`Deleted profile "${deletedName}"`);
    }
  };


  const serversByStreamTime = sortServersByStreamTime(allServerConfigs);

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div ref={containerRef} className="settings-page overflow-y-auto">
        <SafeZone>
          <div className="settings-container">
            {/* Page Header (Single Unified Header) */}
            <div className="settings-header">
              <div className="settings-title-group">
                {isDrillDown ? (
                  <>
                    <span className="settings-icon-header-box">
                      {getCategoryIcon(activeCategory, activeSubpage)}
                    </span>
                    <h1 className="settings-title-text">
                      {getCategoryTitle(activeCategory, activeSubpage)}
                    </h1>
                  </>
                ) : (
                  <>
                    <Settings className="settings-icon-header" />
                    <h1 className="settings-title-text">SETTINGS</h1>
                  </>
                )}
              </div>
              {message && <div className="settings-banner-msg">{message}</div>}
            </div>

            {/* Level 1: Category Menu (Main Settings Screen) */}
            {!isDrillDown ? (
              <FocusContext.Provider value={sectionFocusKey}>
                <div ref={sectionRef} className="settings-menu-container">
                  <div className="settings-menu-list" role="menu">
                    {SETTINGS_CATEGORIES.map((cat, idx) => {
                      const isFirst = idx === 0;
                      return (
                        <FocusableButton
                          key={cat.id}
                          variant="option"
                          focusKey={`SETTING_TAB_${cat.id.toUpperCase()}`}
                          onPress={() => {
                            lastActiveSettingsCategory = cat.id;
                            navigate(`/settings/${cat.id}`);
                          }}
                          onArrowPress={(dir) => {
                            if (dir === "up" && isFirst) return handleNavUp();
                            return true;
                          }}
                          className="settings-menu-card"
                        >
                          <div className="settings-menu-card-left">
                            <div className="settings-menu-icon-box">{cat.icon}</div>
                            <div className="settings-menu-text-group">
                              <span className="settings-menu-title">{cat.label.toUpperCase()}</span>
                              <span className="settings-menu-sub">{getCategorySummary(cat.id)}</span>
                            </div>
                          </div>
                          <ChevronRight className="settings-menu-chevron icon-sm" />
                        </FocusableButton>
                      );
                    })}
                  </div>
                </div>
              </FocusContext.Provider>
            ) : (
              /* Level 2: Category Detail (Single Column, No Sidebar) */
              <FocusContext.Provider value={sectionFocusKey}>
                <main ref={sectionRef} key={activeCategory} className="settings-detail-view">
                  <div className="settings-detail-body">
                    {/* Category 1: Profile */}
                    {activeCategory === "profile" && (
                    <div className="settings-category-section">
                      <div className="profile-card-settings">
                        <div
                          className="profile-avatar-circle"
                          style={{ backgroundColor: activeProfile.avatarColor }}
                        >
                          <User className="profile-avatar-icon" />
                        </div>
                        <div className="profile-details-group">
                          <span className="profile-card-label">Current Profile</span>
                          <h3 className="profile-name-text">{activeProfile.name}</h3>
                          <span className="profile-meta-text">
                            {activeProfile.createdAt === 0
                              ? "Default System Profile"
                              : `Created ${new Date(activeProfile.createdAt).toLocaleDateString()}`}
                          </span>
                          <span className={`profile-pin-badge ${activeProfile.password ? "protected" : ""}`}>
                            {activeProfile.password
                              ? "Protected with PIN"
                              : "No PIN Set"}
                          </span>
                        </div>
                      </div>

                      <div className="settings-options-list">
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_SWITCH_PROFILE"
                          onPress={() => navigate("/profiles")}
                          onArrowPress={(dir) => {
                            if (dir === "up") return handleNavUp();
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Switch Profile
                            </span>
                            <span className="settings-option-desc">
                              Switch to another profile or create a new user profile.
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <span>Switch</span>
                            <ChevronRight className="icon-sm" />
                          </div>
                        </FocusableButton>

                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_CHANGE_PIN"
                          onPress={() => {
                            navigate("/pin/change", { state: { profileId: activeProfile.id } });
                          }}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Change PIN
                            </span>
                            <span className="settings-option-desc">
                              {activeProfile.password
                                ? "Update the 4-digit security PIN for this profile."
                                : "Set up a 4-digit security PIN to restrict profile access."}
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <span>{activeProfile.password ? "Change" : "Set PIN"}</span>
                            <ChevronRight className="icon-sm" />
                          </div>
                        </FocusableButton>

                        {activeProfile.password && (
                          <FocusableButton
                            variant="option"
                            focusKey="SETTING_REMOVE_PIN"
                            onPress={handleRemovePin}
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            className="settings-option-row-btn"
                          >
                            <div className="settings-option-info">
                              <span className="settings-option-label">
                                Remove PIN
                              </span>
                              <span className="settings-option-desc">
                                Remove the security PIN and allow immediate access to this profile.
                              </span>
                            </div>
                            <div className="settings-toggle-badge">
                              <Trash2 className="icon-sm" />
                              <span>Remove</span>
                            </div>
                          </FocusableButton>
                        )}

                        {activeProfile.id !== "default" && (
                          <FocusableButton
                            variant="option"
                            focusKey="SETTING_DELETE_PROFILE"
                            onPress={handleDeleteProfile}
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            className="settings-option-row-btn settings-danger-row-btn"
                          >
                            <div className="settings-option-info">
                              <span className="settings-option-label">
                                Delete Profile
                              </span>
                              <span className="settings-option-desc">
                                Permanently delete this profile, watch history, and saved data.
                              </span>
                            </div>
                            <div className="settings-toggle-badge danger">
                              <Trash2 className="icon-sm" />
                              <span>Delete</span>
                            </div>
                          </FocusableButton>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Category 2: Content */}
                  {activeCategory === "content" && !activeSubpage && (
                    <div className="settings-category-section">
                      <div className="settings-options-list">
                        {/* Region / Country Filter */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Region / Country Filter
                            </span>
                            <span className="settings-option-desc">
                              Preferred country catalog discovery filter.
                            </span>
                          </div>
                          <FocusableSelect
                            label=""
                            value={preferences.selectedCountry || "ALL"}
                            focusKey="SETTING_COUNTRY_SELECT"
                            onArrowPress={(dir) => {
                              if (dir === "up") return handleNavUp();
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            onChange={(val) => {
                              const updated = preferencesService.setSelectedCountry(val);
                              setPreferences(updated);
                            }}
                            options={AVAILABLE_COUNTRIES.map((c) => ({
                              value: c.code,
                              label: c.label,
                            }))}
                          />
                        </div>

                        {/* Genre Row Sort Order */}
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_GENRE_SORT_TOGGLE"
                          onPress={handleToggleGenreSort}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Genre Row Sort Order
                            </span>
                            <span className="settings-option-desc">
                              Sort titles in genre row by release date or user ratings.
                            </span>
                          </div>
                          <div className="settings-toggle-badge active">
                            {(preferences.genreSortOrder || "new_to_old") === "top_to_low"
                              ? "TOP TO LOW RATING"
                              : "NEW TO OLD"}
                          </div>
                        </FocusableButton>

                        {/* Adult Content in Search */}
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_ADULT_FILTER_TOGGLE"
                          onPress={handleToggleAdultSearch}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Adult Content in Search
                            </span>
                            <span className="settings-option-desc">
                              Include 18+ adult titles in search results.
                            </span>
                          </div>
                          <div
                            className={`settings-toggle-badge ${preferences.includeAdultSearch ? "active" : ""}`}
                          >
                            {preferences.includeAdultSearch ? "ON" : "OFF"}
                          </div>
                        </FocusableButton>

                        {/* Favourite Cast & Crew Menu Row */}
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_FAV_PEOPLE_NAV"
                          onPress={() => navigate("/settings/content/favorites")}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Favourite Cast &amp; Crew
                            </span>
                            <span className="settings-option-desc">
                              Manage your saved actors, directors, and crew members.
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <span>
                              {favPeople.length} Person{favPeople.length === 1 ? "" : "s"}
                            </span>
                            <ChevronRight className="icon-sm" />
                          </div>
                        </FocusableButton>
                      </div>

                      {/* Genre Sections Selection */}
                      <div className="settings-section-header" style={{ marginTop: "var(--space-6)" }}>
                        <h3 className="settings-section-title" style={{ fontSize: "var(--font-xs)" }}>
                          CATALOG GENRE SECTIONS
                        </h3>
                      </div>

                      <div className="settings-options-list">
                        {AVAILABLE_GENRE_SECTIONS.map((genre) => {
                          const isEnabled = (preferences.selectedGenres || []).includes(genre.id);
                          return (
                            <FocusableButton
                              key={genre.id}
                              variant="option"
                              focusKey={`SETTING_GENRE_TOGGLE_${genre.id}`}
                              onPress={() => {
                                const updated = preferencesService.toggleGenre(genre.id);
                                setPreferences(updated);
                              }}
                              onArrowPress={(dir) => {
                                if (dir === "left") return handlePaneLeft();
                                return true;
                              }}
                              className="settings-option-row-btn"
                            >
                              <div className="settings-option-info">
                                <span className="settings-option-label">{genre.label}</span>
                              </div>
                              <div className={`settings-toggle-badge ${isEnabled ? "active" : ""}`}>
                                {isEnabled ? "ON" : "OFF"}
                              </div>
                            </FocusableButton>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Category 2 Subpage: Favourite Cast & Crew */}
                  {activeCategory === "content" && activeSubpage === "favorites" && (
                    <div className="settings-category-section settings-fav-crew-section">
                      <div className="settings-section-header">
                        <div>
                          <h3 className="settings-section-title">
                            FAVOURITE CAST &amp; CREW
                          </h3>
                          <p className="settings-section-subtitle">
                            {favPeople.length} saved person{favPeople.length === 1 ? "" : "s"} across movies and TV shows
                          </p>
                        </div>
                      </div>

                      {favPeople.length === 0 ? (
                        <div className="settings-empty-state">
                          <p className="settings-empty-text">No favorite cast or directors in this list yet.</p>
                          <p className="settings-empty-sub">
                            Add actors, directors, and crew from any title details page or person page to see them here.
                          </p>
                        </div>
                      ) : (
                        <div className="settings-items-grid">
                          {favPeople.map((person) => (
                            <div key={person.id} className="settings-item-card-wrapper">
                              <FocusableCard
                                id={person.id}
                                title={person.name}
                                subtitle={person.role || (person.isDirector ? "Director" : "Cast")}
                                badge={person.isDirector ? "DIRECTOR" : undefined}
                                imageUrl={
                                  person.profile_path
                                    ? tmdb.profileUrl(person.profile_path, "w185")
                                    : null
                                }
                                variant="poster"
                                onSelect={() => navigate(`/person/${person.id}`)}
                                focusKey={`SETTING_FAV_CARD_${person.id}`}
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Category 3: Playback */}
                  {activeCategory === "playback" && (
                    <div className="settings-category-section">
                      <div className="settings-options-list">
                        {/* Auto Play Next */}
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_AUTOPLAY_TOGGLE"
                          onPress={handleToggleAutoplay}
                          onArrowPress={(dir) => {
                            if (dir === "up") return handleNavUp();
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Autoplay Next Episode
                            </span>
                            <span className="settings-option-desc">
                              Automatically advance to the next episode when watching TV shows.
                            </span>
                          </div>
                          <div
                            className={`settings-toggle-badge ${preferences.autoPlayNext ? "active" : ""}`}
                          >
                            {preferences.autoPlayNext ? "ON" : "OFF"}
                          </div>
                        </FocusableButton>

                        {/* Default Subtitle Language */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Default Subtitle Language
                            </span>
                            <span className="settings-option-desc">
                              Preferred language when subtitles are loaded into the player.
                            </span>
                          </div>
                          <FocusableSelect
                            label=""
                            value={preferences.subtitleLanguages?.[0] || "en"}
                            focusKey="SETTING_SUBTITLE_LANG_SELECT"
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            onChange={(val) => {
                              const remaining = (preferences.subtitleLanguages || []).filter(
                                (l) => l !== val,
                              );
                              const updated = preferencesService.updatePreferences({
                                subtitleLanguages: [val, ...remaining],
                              });
                              setPreferences(updated);
                            }}
                            options={AVAILABLE_SUBTITLE_LANGUAGES.map((l) => ({
                              value: l.code,
                              label: l.label,
                            }))}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Category 4: Extraction */}
                  {activeCategory === "extraction" && (
                    <div className="settings-category-section">
                      <div className="settings-options-list">
                        {/* Extraction Timeout Range */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Extraction Timeout
                            </span>
                            <span className="settings-option-desc">
                              Maximum probe duration before trying next server (6s – 300s).
                            </span>
                          </div>
                          <FocusableRange
                            min={6}
                            max={300}
                            step={6}
                            value={preferences.extractionTimeoutSeconds ?? 60}
                            focusKey="SETTING_TIMEOUT_RANGE"
                            onArrowPress={(dir) => {
                              if (dir === "up") return handleNavUp();
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            formatValue={(sec) =>
                              `${sec}s (${(sec / 60).toFixed(1)}m)${sec === 60 ? " (Default)" : ""}`
                            }
                            onChange={(sec) => {
                              const updated = preferencesService.setExtractionTimeoutSeconds(sec);
                              setPreferences(updated);
                            }}
                          />
                        </div>

                        {/* Parallel Extractors Range */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Parallel Extractors
                            </span>
                            <span className="settings-option-desc">
                              Concurrent background workers for stream discovery (1 – {TOTAL_AVAILABLE_SERVERS}).
                            </span>
                          </div>
                          <FocusableRange
                            min={1}
                            max={TOTAL_AVAILABLE_SERVERS}
                            step={1}
                            value={preferences.maxConcurrentIframes ?? 2}
                            focusKey="SETTING_CONCURRENT_RANGE"
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            formatValue={(count) =>
                              `${count} Worker${count > 1 ? "s" : ""}${count === 2 ? " (Default)" : ""}`
                            }
                            onChange={(count) => {
                              const updated = preferencesService.setParallelExtractors(count);
                              setPreferences(updated);
                            }}
                          />
                        </div>

                        {/* Region / Country Filter */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Region / Country Filter
                            </span>
                            <span className="settings-option-desc">
                              Preferred country catalog discovery filter.
                            </span>
                          </div>
                          <FocusableSelect
                            label=""
                            value={preferences.selectedCountry || "ALL"}
                            focusKey="SETTING_COUNTRY_SELECT_EXT"
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            onChange={(val) => {
                              const updated = preferencesService.setSelectedCountry(val);
                              setPreferences(updated);
                            }}
                            options={AVAILABLE_COUNTRIES.map((c) => ({
                              value: c.code,
                              label: c.label,
                            }))}
                          />
                        </div>

                        {/* Manual Server Selection Toggle (Debug build only) */}
                        {isDebug && (
                          <FocusableButton
                            focusKey="SETTING_MANUAL_SERVER_SELECTION_TOGGLE"
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            onPress={handleToggleManualServerSelection}
                            className="settings-option-row-btn"
                          >
                            <div className="settings-option-info">
                              <span className="settings-option-label">
                                Manual Server Selection
                              </span>
                              <span className="settings-option-desc">
                                Show manual server selection button on movie and TV show details pages.
                              </span>
                            </div>
                            <div
                              className={`settings-toggle-badge ${preferences.enableManualServerSelection ? "active" : ""}`}
                            >
                              {preferences.enableManualServerSelection ? "ON" : "OFF"}
                            </div>
                          </FocusableButton>
                        )}
                      </div>

                      {/* Server Stream Time (Debug build only) */}
                      {isDebug && (
                        <>
                          <div
                            className="settings-section-header"
                            style={{ marginTop: "var(--space-6)" }}
                          >
                            <h3
                              className="settings-section-title"
                              style={{ fontSize: "var(--font-xs)" }}
                            >
                              SERVER STREAM TIME
                            </h3>
                          </div>

                          <div className="settings-server-list">
                            {serversByStreamTime.map((srv, index) => {
                              const seconds = serverStreamTimes[srv.name] || 0;
                              return (
                                <div key={srv.name} className="settings-server-row">
                                  <div className="settings-server-info">
                                    <span className="settings-server-rank">
                                      #{index + 1}
                                    </span>
                                    <div className="settings-server-name-group">
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "8px",
                                        }}
                                      >
                                        <span className="settings-server-name">
                                          {srv.name}
                                        </span>
                                        <span
                                          className={`settings-server-badge ${srv.extractable ? "streamable" : "embed"}`}
                                        >
                                          {srv.extractable ? "Streamable" : "Embed"}
                                        </span>
                                      </div>
                                      <div className="settings-server-stats">
                                        <span>
                                          {Math.floor(seconds / 60)}m{" "}
                                          {Math.floor(seconds % 60)}s streamed
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {/* Category 5: System */}
                  {activeCategory === "system" && (
                    <div className="settings-category-section">
                      <div className="settings-options-list">
                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_RESET_PREFS"
                          onPress={handleResetPreferences}
                          onArrowPress={(dir) => {
                            if (dir === "up") return handleNavUp();
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">Reset Preferences</span>
                            <span className="settings-option-desc">
                              Restore playback preferences to default settings.
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <RefreshCw className="icon-sm" />
                            <span>Reset</span>
                          </div>
                        </FocusableButton>

                        {/* Watch History Limit */}
                        <div className="settings-select-row">
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Watch History Limit
                            </span>
                            <span className="settings-option-desc">
                              Maximum titles preserved in watch history (10 – 200).
                            </span>
                          </div>
                          <FocusableRange
                            min={10}
                            max={200}
                            step={10}
                            value={preferences.maxHistoryItems ?? 50}
                            focusKey="SETTING_HISTORY_LIMIT_RANGE"
                            onArrowPress={(dir) => {
                              if (dir === "left") return handlePaneLeft();
                              return true;
                            }}
                            formatValue={(limit) =>
                              `${limit} Titles${limit === 50 ? " (Default)" : ""}`
                            }
                            onChange={(limit) => {
                              const updated = preferencesService.setMaxHistoryItems(limit);
                              setPreferences(updated);
                            }}
                          />
                        </div>

                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_CLEAR_HISTORY"
                          onPress={handleClearHistory}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">Clear Watch History</span>
                            <span className="settings-option-desc">
                              Remove all previously played titles from your watch history.
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <Trash2 className="icon-sm" />
                            <span>Clear</span>
                          </div>
                        </FocusableButton>

                        <FocusableButton
                          variant="option"
                          focusKey="SETTING_CLEAR_CACHE"
                          onPress={handleClearCache}
                          onArrowPress={(dir) => {
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-option-row-btn"
                        >
                          <div className="settings-option-info">
                            <span className="settings-option-label">
                              Clear Temporary Cache ({cacheSizeStr})
                            </span>
                            <span className="settings-option-desc">
                              Purge temporary media and network caches. User preferences, watch
                              history, and watchlists are strictly preserved.
                            </span>
                          </div>
                          <div className="settings-toggle-badge">
                            <Trash2 className="icon-sm" />
                            <span>Clear</span>
                          </div>
                        </FocusableButton>
                      </div>
                    </div>
                  )}

                  {/* Category 6: Downloads */}
                  {activeCategory === "downloads" && (
                    <div className="settings-category-section">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.5rem" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <span style={{ fontSize: "0.85rem", color: "var(--text-dim)" }}>Storage Location:</span>
                          <span style={{ fontSize: "0.85rem", color: "#ffffff", background: "rgba(255,255,255,0.08)", padding: "0.2rem 0.6rem", borderRadius: "4px" }}>
                            Downloads/Civet
                          </span>
                        </div>
                        <FocusableButton
                          variant="secondary"
                          focusKey="SETTING_DOWNLOADS_REFRESH"
                          onPress={refreshDownloads}
                          onArrowPress={(dir) => {
                            if (dir === "up") return handleNavUp();
                            if (dir === "left") return handlePaneLeft();
                            return true;
                          }}
                          className="settings-refresh-btn"
                        >
                          <RefreshCw className="icon-xs" />
                          <span>Refresh</span>
                        </FocusableButton>
                      </div>

                      <div className="settings-options-list">
                        {/* Active downloading items */}
                        {downloads.filter(d => d.status === "downloading").map((item, idx) => (
                          <div key={item.fileName || idx} className="download-item-bar">
                            <div className="download-item-main">
                              <span className="download-item-title">{item.title}</span>
                              <span className="download-item-meta">
                                Downloading: {item.progress}% ({formatBytes(item.sizeBytes)}{item.totalBytes ? ` / ${formatBytes(item.totalBytes)}` : ""})
                              </span>
                              <div className="download-progress-bar">
                                <div className="download-progress-fill" style={{ width: `${Math.max(2, item.progress)}%` }} />
                              </div>
                            </div>
                            <div className="download-item-actions">
                              <FocusableButton
                                variant="ghost"
                                focusKey={`SETTING_DOWNLOAD_CANCEL_${idx}`}
                                className="download-action-btn btn-cancel"
                                icon={<X className="icon-xs" />}
                                label={<span>Cancel</span>}
                                onPress={() => {
                                  nativeBridge.cancelDownload(item.fileName);
                                  setTimeout(refreshDownloads, 400);
                                }}
                                onArrowPress={(dir) => {
                                  if (dir === "left") return handlePaneLeft();
                                  return true;
                                }}
                              />
                            </div>
                          </div>
                        ))}

                        {/* Completed downloads */}
                        {downloads.filter(d => d.status !== "downloading").map((item, idx) => (
                          <div key={item.fileName || idx} className="download-item-bar">
                            <div className="download-item-main">
                              <span className="download-item-title">{item.title}</span>
                              <span className="download-item-meta">
                                {formatBytes(item.sizeBytes)} • {item.fileName}
                              </span>
                            </div>
                            <div className="download-item-actions">
                              <FocusableButton
                                variant="ghost"
                                focusKey={`SETTING_DOWNLOAD_PLAY_${idx}`}
                                className="download-action-btn btn-play"
                                icon={<Play className="icon-xs" />}
                                label={<span>Play</span>}
                                onPress={() => nativeBridge.playDownloadedFile(item.fileName)}
                                onArrowPress={(dir) => {
                                  if (dir === "left") return handlePaneLeft();
                                  return true;
                                }}
                              />
                              <FocusableButton
                                variant="ghost"
                                focusKey={`SETTING_DOWNLOAD_DELETE_${idx}`}
                                className="download-action-btn btn-delete"
                                icon={<Trash2 className="icon-xs" />}
                                label={<span>Delete</span>}
                                onPress={() => {
                                  nativeBridge.deleteDownloadedFile(item.fileName);
                                  refreshDownloads();
                                  showToast(`Deleted ${item.title}`);
                                }}
                                onArrowPress={(dir) => {
                                  if (dir === "left") return true;
                                  return true;
                                }}
                              />
                            </div>
                          </div>
                        ))}

                        {downloads.length === 0 && (
                          <div style={{ padding: "2.5rem 1rem", textAlign: "center", color: "var(--text-dim)", display: "flex", flexDirection: "column", alignItems: "center", gap: "0.75rem" }}>
                            <Download style={{ width: "36px", height: "36px", opacity: 0.4 }} />
                            <span style={{ fontSize: "1rem", color: "#e4e4e7" }}>No Downloaded Media</span>
                            <span style={{ fontSize: "0.8rem", maxWidth: "400px", lineHeight: "1.4" }}>
                              Media downloaded via the video player menu will appear here and can be played offline or in external video players.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                  </div>
                </main>
              </FocusContext.Provider>
            )}
          </div>
        </SafeZone>
      </div>
    </FocusContext.Provider>
  );
};

export default SettingsView;
