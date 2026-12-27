import React, { useCallback } from "react";
import {
  useFocusable,
  FocusContext,
} from "@noriginmedia/norigin-spatial-navigation";
import { FocusableCard } from "./FocusableCard";
import type { Movie } from "../../api/tmdb";
import { tmdb, mediaTitle, mediaYear } from "../../api/tmdb";

export interface CatalogGridProps {
  id?: string;
  focusKey?: string;
  items: Movie[];
  onSelectMovie: (movie: Movie, explicitKey: string) => void;
  keyPrefix?: string;
  className?: string;
  emptyMessage?: string;
  loading?: boolean;
  loadingMore?: boolean;
  hasMore?: boolean;
  onLoadMore?: () => void;
  subtitleFormatter?: (item: Movie) => string | null | undefined;
}

export const CatalogGrid: React.FC<CatalogGridProps> = ({
  id,
  focusKey = "CATALOG_GRID",
  items,
  onSelectMovie,
  keyPrefix = "GRID_ITEM",
  className = "",
  emptyMessage = "No titles available",
  loading = false,
  loadingMore = false,
  hasMore = false,
  onLoadMore,
  subtitleFormatter,
}) => {
  const getColumns = useCallback((): number => {
    if (!ref.current) return 1;
    const width: number =
      ref.current.clientWidth ||
      (typeof window !== "undefined" ? window.innerWidth : 0);
    if (!width || width <= 0) return 4;

    try {
      const computedStyle = window.getComputedStyle(ref.current);
      const varVal = computedStyle.getPropertyValue("--card-poster-w").trim();
      if (varVal) {
        const cardW = parseFloat(varVal);
        if (cardW > 0) {
          const gapVal = parseFloat(computedStyle.getPropertyValue("gap")) || 12;
          const cols = Math.floor((width + gapVal) / (cardW + gapVal));
          if (cols > 0) return cols;
        }
      }
    } catch {}

    if (width <= 480) return 3;
    if (width <= 768) return 4;
    if (width <= 1024) return 5;
    if (width <= 1400) return 6;
    return Math.max(1, Math.floor(width / 180));
  }, []);

  const { ref, focusKey: currentFocusKey } = useFocusable({
    focusKey,
    isFocusBoundary: false,
    autoRestoreFocus: true,
    trackChildren: true,
    nextFocusResolver: (direction, currentChildFocusKey, siblings) => {
      const idx = siblings.findIndex((s) => s.focusKey === currentChildFocusKey);
      if (idx === -1) return null;
      const cols = getColumns();
      const N = siblings.length;

      if (direction === "left") {
        if (idx > 0) return siblings[idx - 1];
        return null;
      }
      if (direction === "right") {
        if (idx < N - 1) return siblings[idx + 1];
        return null;
      }
      if (direction === "down") {
        if (idx + cols < N) {
          if (idx + cols >= N - cols * 2 && onLoadMore && hasMore && !loadingMore) {
            onLoadMore();
          }
          return siblings[idx + cols];
        }
        const currentRow = Math.floor(idx / cols);
        const lastRow = Math.floor((N - 1) / cols);
        if (currentRow < lastRow) {
          if (onLoadMore && hasMore && !loadingMore) {
            onLoadMore();
          }
          return siblings[N - 1];
        }
        if (onLoadMore && hasMore && !loadingMore) {
          onLoadMore();
        }
        return null;
      }
      if (direction === "up") {
        if (idx >= cols) {
          return siblings[idx - cols];
        }
        return null; // Return null so Norigin naturally exits UP to the controls above
      }
      return null;
    },
  });

  const handleCardFocus = useCallback(
    (cardEl: HTMLElement, cardIndex: number) => {
      const scrollPane =
        (cardEl.closest(
          ".search-results-pane, .overflow-y-auto",
        ) as HTMLElement | null) ||
        (document.querySelector(".search-results-pane") as HTMLElement | null);
      if (!scrollPane || !cardEl) return;

      const cols = getColumns();
      const paneRect = scrollPane.getBoundingClientRect();
      const cardRect = cardEl.getBoundingClientRect();
      const padTop = 32;
      const padBottom = 48;

      if (cardIndex >= items.length - cols * 2 && onLoadMore && hasMore && !loadingMore) {
        onLoadMore();
      }

      if (cardIndex < cols) {
        scrollPane.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const isAbove = cardRect.top < paneRect.top + padTop;
      const isBelow = cardRect.bottom > paneRect.bottom - padBottom;

      if (isAbove || isBelow) {
        const targetRelTop = (paneRect.height - cardRect.height) / 2;
        const currentRelTop = cardRect.top - paneRect.top;
        const deltaY = currentRelTop - targetRelTop;
        scrollPane.scrollTo({
          top: Math.max(0, scrollPane.scrollTop + deltaY),
          behavior: "smooth",
        });
      }
    },
    [getColumns, items.length, onLoadMore, hasMore, loadingMore],
  );

  if (loading) {
    return (
      <FocusContext.Provider value={currentFocusKey}>
        <div ref={ref} id={id} className="catalog-grid-loading">
          <div className="spinner" />
          <p>Loading titles...</p>
        </div>
      </FocusContext.Provider>
    );
  }

  if (!items || items.length === 0) {
    return (
      <FocusContext.Provider value={currentFocusKey}>
        <div ref={ref} id={id} className="catalog-grid-empty">
          <p>{emptyMessage}</p>
        </div>
      </FocusContext.Provider>
    );
  }

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div
        id={id}
        ref={ref}
        className={`catalog-grid-primitive ${className}`}
      >
        {items.map((item, index) => {
          const itemTitle = mediaTitle(item);
          const itemSubtitle = subtitleFormatter
            ? subtitleFormatter(item)
            : mediaYear(item);
          const itemFocusKey = `${keyPrefix}_${item.id}_${index}`;
          const imageUrl = item.poster_path
            ? tmdb.posterUrl(item.poster_path, "w342")
            : null;

          return (
            <FocusableCard
              key={itemFocusKey}
              id={item.id}
              title={itemTitle}
              subtitle={itemSubtitle}
              rating={item.vote_average}
              imageUrl={imageUrl}
              variant="poster"
              focusKey={itemFocusKey}
              onSelect={() => onSelectMovie(item, itemFocusKey)}
              onFocus={() => {
                const el = document.querySelector(
                  `[data-focus-key="${itemFocusKey}"]`,
                ) as HTMLElement;
                if (el) {
                  handleCardFocus(el, index);
                }
              }}
            />
          );
        })}
        {loadingMore && (
          <div className="catalog-grid-loading-more" role="status">
            <div className="spinner" />
            <span>Loading more titles...</span>
          </div>
        )}
      </div>
    </FocusContext.Provider>
  );
};
