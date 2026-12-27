import React, { useEffect, useRef } from "react";
import { init, setKeyMap, SpatialNavigation, getCurrentFocusKey, setFocus, doesFocusableExist } from "@noriginmedia/norigin-spatial-navigation";
import { soundService } from "../services/soundService";
import { nativeBridge, initDeviceClasses } from "../services/nativeBridge";
import {
  isArrowUp,
  isArrowDown,
  isArrowLeft,
  isArrowRight,
  isEnterKey,
  isBackKey,
  isDpadKey,
  isNavKey,
} from "../utils/tvKeys";

// Initialize synchronously on module load so adapter is available before child hooks register
init({
  debug: false,
  visualDebug: false,
  throttle: 250,
  throttleKeypresses: false,
});

if (typeof window !== "undefined") {
  (window as any).SpatialNavigation = SpatialNavigation;
  (window as any).getCurrentFocusKey = getCurrentFocusKey;
  (window as any).setFocus = setFocus;
  (window as any).doesFocusableExist = doesFocusableExist;
  (window as any).soundService = soundService;
}

// Comprehensive keymap for desktop browser keyboard, smart TV, and Android TV D-Pad
setKeyMap({
  left: [37, 21, "ArrowLeft"],
  up: [38, 19, "ArrowUp"],
  right: [39, 22, "ArrowRight"],
  down: [40, 20, "ArrowDown"],
  enter: [13, 23, "Enter"],
});

interface SpatialProviderProps {
  children: React.ReactNode;
}

export const SpatialProvider: React.FC<SpatialProviderProps> = ({ children }) => {
  const lastFocusKeyRef = useRef<string>("");

  useEffect(() => {
    initDeviceClasses();

    // Universal TV Focus-Recovery Guardian (Anti-Oblivion):
    // If a directional or navigation key is pressed and current focus is lost, unmounted, or null,
    // immediately rescue focus to the most relevant interactive element on screen.
    const rescueFocusIfLost = () => {
      let currentKey: string | null = null;
      try {
        currentKey = getCurrentFocusKey();
      } catch {}

      if (currentKey && doesFocusableExist(currentKey)) {
        if (
          document.activeElement &&
          document.activeElement.getAttribute("data-focus-key") === currentKey
        ) {
          return true;
        }
        const domEl = document.querySelector(`[data-focus-key="${currentKey}"]`);
        if (domEl && domEl.isConnected) {
          return true;
        }
      }

      // Priority 1: Servers or Watchlist subpage / dialog
      // Priority 2: Primary action in active view
      // Priority 3: First focusable target in active view
      // Priority 4: Active navbar tab or navbar buttons
      // Priority 5: Any mounted focusable element
      const candidate =
        document.querySelector<HTMLElement>(".servers-view-page [data-focus-key], .watchlist-view-page [data-focus-key], [role='dialog'] [data-focus-key]") ||
        document.querySelector<HTMLElement>(".home-viewport [data-focus-key='HERO_DETAILS'], .details-page [data-focus-key='DETAILS_PLAY_BTN'], .details-page [data-focus-key='DETAILS_SERVERS_BTN'], .details-page [data-focus-key='DETAILS_WATCHLIST_BTN'], .search-container [data-focus-key='SEARCH_INPUT']") ||
        document.querySelector<HTMLElement>(".details-page [data-focus-key]:not([disabled]), .home-viewport [data-focus-key]:not([disabled]), .search-container [data-focus-key]:not([disabled]), .settings-page [data-focus-key]:not([disabled])") ||
        document.querySelector<HTMLElement>(".navbar-header .btn.active, .navbar-header [data-focus-key='NAV_HOME'], .navbar-header [data-focus-key]:not([disabled])") ||
        document.querySelector<HTMLElement>("[data-focus-key]:not([disabled])");

      if (candidate) {
        const key = candidate.getAttribute("data-focus-key");
        if (key && doesFocusableExist(key)) {
          try {
            setFocus(key);
            if (typeof candidate.focus === "function") {
              candidate.focus({ preventScroll: true });
            }
            return true;
          } catch {}
        }
      }
      return false;
    };

    // Toggle TV input mode based on user interaction (remote vs touch/mouse)
    const handleKeyDown = (e: KeyboardEvent) => {
      const isArrow = isDpadKey(e);

      if (isNavKey(e)) {
        document.body.classList.add("tv-input-active");
        rescueFocusIfLost();
      }

      // Prevent native WebView spatial navigation from conflicting with Norigin outside text fields
      if (
        isArrow &&
        !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
      }

      // Input identification acoustic clicks (macOS / tvOS style)
      if (isArrowUp(e)) {
        soundService.playInput("up");
      } else if (isArrowDown(e)) {
        soundService.playInput("down");
      } else if (isArrowLeft(e)) {
        soundService.playInput("left");
      } else if (isArrowRight(e)) {
        soundService.playInput("right");
      } else if (isEnterKey(e)) {
        soundService.playInput("select");
      }

      // Android KEYCODE_BACK (4) or Escape (27)
      if (isBackKey(e)) {
        soundService.playInput("back");
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (typeof (window as any).navigateBack === "function") {
          (window as any).navigateBack();
        }
      }
    };

    const handlePointerDown = () => {
      document.body.classList.remove("tv-input-active");
      if (!document.documentElement.classList.contains("device-touch")) {
        document.documentElement.classList.add("device-touch");
      }
    };

    const handleClick = () => {
      soundService.playInput("select");
    };

    // Universal TV Focus-In-View Guardian:
    // Ensures any element receiving spatial focus is smoothly/instantly kept inside scrollable viewports
    // without clashing with hardware-accelerated camera transforms (translate3d)
    const focusObserver = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "attributes" && m.attributeName === "class") {
          const target = m.target as HTMLElement;
          if (target && target.classList && target.classList.contains("focused")) {
            const currentKey = target.getAttribute("data-focus-key") || "";
            if (currentKey) {
              if (currentKey === lastFocusKeyRef.current) {
                continue;
              }
              lastFocusKeyRef.current = currentKey;
            }

            // 0. Header focus guardian (ensure page is fully scrolled to the top when header buttons are focused):
            if (target.closest(".navbar-header")) {
              window.dispatchEvent(new CustomEvent("civettv:headerFocused"));
              window.scrollTo({ top: 0, behavior: "auto" });
              const scrollablePage = document.querySelector(".details-page, .search-container, .overflow-y-auto");
              if (scrollablePage) {
                scrollablePage.scrollTo({ top: 0, behavior: "auto" });
              }
            }

            // 1. DOM focus synchronization (ensures active input is blurred when spatial navigation moves):
            if (target !== document.activeElement) {
              if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) {
                document.activeElement.blur();
                nativeBridge.hideKeyboard();
              }
              if (typeof target.focus === "function") {
                target.focus({ preventScroll: true });
              }
            }


            // 3. Vertical scroll views (pages / vertical scroll panes / dialogs):
            const verticalContainer = target.closest<HTMLElement>(
              ".overflow-y-auto, .servers-dialog-groups",
            );
            if (verticalContainer) {
              if (typeof target.scrollIntoView === "function") {
                const isDialog = Boolean(
                  target.closest(".servers-dialog-groups"),
                );
                target.scrollIntoView({
                  behavior: isDialog ? "auto" : "smooth",
                  block: isDialog ? "nearest" : "center",
                  inline: "nearest",
                });
              }
            }
          }
        }
      }
    });

    focusObserver.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["class"],
    });

    window.addEventListener("keydown", handleKeyDown, { capture: true });
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("click", handleClick, true);

    return () => {
      focusObserver.disconnect();
      window.removeEventListener("keydown", handleKeyDown, { capture: true });
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("click", handleClick, true);
    };
  }, []);

  return <>{children}</>;
};
