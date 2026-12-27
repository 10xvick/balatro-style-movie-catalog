import React, { useRef, useEffect, useCallback } from "react";
import { useFocusable, FocusContext } from "@noriginmedia/norigin-spatial-navigation";
import { nativeBridge } from "../../services/nativeBridge";

export interface FocusableRowProps {
  id?: string;
  title?: string;
  focusKey?: string;
  children: React.ReactNode;
  className?: string;
  onActive?: (el: HTMLElement) => void;
  gap?: string;
  safeGutter?: boolean;
}

export const FocusableRow: React.FC<FocusableRowProps> = ({
  id,
  title,
  focusKey,
  children,
  className = "",
  onActive,
  gap,
  safeGutter = true,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);

  const { ref, focusKey: currentFocusKey, hasFocusedChild } = useFocusable({
    focusKey,
    isFocusBoundary: false,
    autoRestoreFocus: true,
    trackChildren: true,
    measureChildrenLayout: false,
    nextFocusResolver: (direction, currentChildFocusKey, siblings) => {
      if (direction === "left" || direction === "right") {
        if (trackRef.current) {
          const domCards = Array.from(
            trackRef.current.querySelectorAll<HTMLElement>("[data-focus-key]")
          );
          const currentDomIdx = domCards.findIndex(
            (el) => el.getAttribute("data-focus-key") === currentChildFocusKey
          );
          if (currentDomIdx !== -1) {
            const nextDomIdx =
              direction === "right" ? currentDomIdx + 1 : currentDomIdx - 1;
            if (nextDomIdx >= 0 && nextDomIdx < domCards.length) {
              const nextKey = domCards[nextDomIdx].getAttribute("data-focus-key");
              const nextSibling = siblings.find((s) => s.focusKey === nextKey);
              if (nextSibling) return nextSibling;
            }
          }
        }
        const idx = siblings.findIndex((s) => s.focusKey === currentChildFocusKey);
        if (idx === -1) return null;
        if (direction === "right" && idx < siblings.length - 1) {
          return siblings[idx + 1];
        }
        if (direction === "left" && idx > 0) {
          return siblings[idx - 1];
        }
      }
      return null;
    },
  });

  const scrollToCard = useCallback((activeEl: HTMLElement) => {
    if (!trackRef.current) return;
    const track = trackRef.current;
    const cards = Array.from(track.children) as HTMLElement[];
    const index = cards.indexOf(activeEl);
    if (index === -1) return;

    const rowEl = ref.current || track.parentElement;
    if (rowEl && onActive) {
      onActive(rowEl);
    }

    const isTouchDevice = typeof document !== "undefined" && (
      document.documentElement.classList.contains("device-touch") ||
      !nativeBridge.isTV() ||
      nativeBridge.hasTouchSupport()
    );

    const cardWidth = activeEl.offsetWidth || 180;
    const cardLeft = activeEl.offsetLeft;
    const viewportWidth = ref.current?.clientWidth || window.innerWidth;
    const targetX = Math.max(0, cardLeft - viewportWidth / 2 + cardWidth / 2);

    if (isTouchDevice) {
      if (track.style.transform) {
        track.style.transform = "";
      }
      track.scrollTo({ left: targetX, behavior: "smooth" });
      return;
    }

    if (index === 0) {
      track.style.transform = "translate3d(0, 0, 0)";
      return;
    }

    track.style.transform = `translate3d(-${targetX}px, 0, 0)`;
  }, [ref, onActive]);

  const handleFocus = useCallback((e: React.FocusEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const activeEl = (target.closest(".card, .tv-focus-target") as HTMLElement) || target;
    if (activeEl) {
      scrollToCard(activeEl);
    }
  }, [scrollToCard]);

  useEffect(() => {
    if (!hasFocusedChild || !trackRef.current) return;
    const activeEl = trackRef.current.querySelector(".focused") as HTMLElement;
    if (activeEl) {
      scrollToCard(activeEl);
    }
  }, [hasFocusedChild, scrollToCard]);

  const trackStyle: React.CSSProperties = {
    ...(gap ? { gap } : {}),
  };

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <section
        id={id}
        ref={ref}
        className={`virtual-row row-primitive ${safeGutter ? "row-safe-gutter" : "row-compact-gutter"} ${hasFocusedChild ? "has-focused-child" : ""} ${className}`}
      >
        {title && (
          <div className="rail-header">
            <h3 className="rail-title">{title}</h3>
          </div>
        )}

        <div
          ref={trackRef}
          onFocus={handleFocus}
          style={trackStyle}
          className="row-track"
        >
          {children}
        </div>
      </section>
    </FocusContext.Provider>
  );
};

