import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useFocusable, FocusContext, setFocus, doesFocusableExist } from "@noriginmedia/norigin-spatial-navigation";
import { Loader2 } from "lucide-react";
import type { Movie, CatalogData, DynamicGenreItem } from "../api/tmdb";
import { tmdb, mediaTitle, mediaType, mediaYear } from "../api/tmdb";
import { watchlistService, type Watchlist } from "../services/watchlistService";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { historyService, type HistoryItem } from "../services/historyService";
import { preferencesService } from "../services/preferencesService";
import { HeroBanner } from "../components/HeroBanner";
import { MediaRow } from "../components/MediaRow";
import { FocusableRow } from "../components/primitives/FocusableRow";
import { FocusableCard } from "../components/primitives/FocusableCard";
import { OfflineView } from "../components/OfflineView";
import { ResilientImage } from "../components/primitives/ResilientImage";

export const catalogMemory = new Map<string, CatalogData>();

interface HomeViewProps {
  category?: "all" | "movie" | "tv";
  onSelectMovie?: (movie: Movie) => void;
  targetAnchor?: string | null;
}

export const HomeView: React.FC<HomeViewProps> = ({
  category: propCategory,
  onSelectMovie: propOnSelectMovie,
  targetAnchor: propTargetAnchor,
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Determine active category: "all" (Home), "movie", or "tv"
  const activeCategory: "all" | "movie" | "tv" =
    propCategory ??
    (location.pathname.startsWith("/movie") || location.pathname.startsWith("#/movie")
      ? "movie"
      : location.pathname.startsWith("/tv") || location.pathname.startsWith("#/tv")
      ? "tv"
      : "all");

  const targetAnchor = propTargetAnchor ?? (location.state as any)?.anchor ?? null;

  const handleSelectMovie = useCallback(
    (movie: Movie | HistoryItem, explicitKey?: string) => {
      if (propOnSelectMovie) {
        propOnSelectMovie(movie as Movie);
        return;
      }
      const currentKey =
        explicitKey ||
        document.querySelector(".focused")?.getAttribute("data-focus-key") ||
        ((typeof window !== "undefined" && (window as any).getCurrentFocusKey) ? (window as any).getCurrentFocusKey() : null);
      if (currentKey && typeof window !== "undefined") {
        window.history.replaceState({ ...window.history.state, focusKey: currentKey }, "");
      }
      const type = (movie as any).media_type || mediaType(movie as Movie);
      if (type === "tv") {
        const hist = historyService.getHistoryItem(movie.id, "tv");
        const s = (movie as any).season || hist?.season || 1;
        const e = (movie as any).episode || hist?.episode || 1;
        navigate(`/tv/${movie.id}/s${s}/e${e}`);
      } else {
        navigate(`/${type}/${movie.id}`);
      }
    },
    [navigate, propOnSelectMovie]
  );

  const [catalog, setCatalog] = useState<CatalogData | null>(() => catalogMemory.get(activeCategory) || null);
  const [loading, setLoading] = useState(!catalogMemory.has(activeCategory));
  const cameraYRef = useRef(0);
  const [recentWatchlist, setRecentWatchlist] = useState<Watchlist | null>(() => watchlistService.getMostRecentWatchlist());
  const [favoriteTitles, setFavoriteTitles] = useState<Movie[]>([]);
  const [history, setHistory] = useState<HistoryItem[]>(() => historyService.getHistory());
  const viewportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let isCancelled = false;
    const fetchFavoriteTitles = async () => {
      const allFavs = favoritePeopleService.getAllFavoritePeople();
      if (allFavs.length === 0) {
        if (!isCancelled) setFavoriteTitles([]);
        return;
      }
      const ids = allFavs.map((p) => p.id);
      try {
        const titles = await tmdb.getFavoritePeopleTitles(ids, activeCategory, 24);
        if (!isCancelled) {
          setFavoriteTitles(titles);
        }
      } catch (err) {
        console.error("Failed to load favorite people titles:", err);
        if (!isCancelled) setFavoriteTitles([]);
      }
    };

    fetchFavoriteTitles();

    const handleFavoriteUpdate = () => {
      fetchFavoriteTitles();
    };
    window.addEventListener("civettv:favoritePeopleUpdated", handleFavoriteUpdate);
    return () => {
      isCancelled = true;
      window.removeEventListener("civettv:favoritePeopleUpdated", handleFavoriteUpdate);
    };
  }, [activeCategory]);

  const visibleWatchlist = useMemo(() => {
    if (!recentWatchlist) return null;
    if (activeCategory === "all") return recentWatchlist;
    const filteredItems = recentWatchlist.items.filter(
      (item) => (item.media_type || "movie") === activeCategory
    );
    return {
      ...recentWatchlist,
      items: filteredItems,
    };
  }, [recentWatchlist, activeCategory]);

  const visibleHistory = useMemo(() => {
    if (activeCategory === "all") return history;
    return history.filter(
      (item) => (item.media_type || "movie") === activeCategory
    );
  }, [history, activeCategory]);

  const hasWatchlist = !!(visibleWatchlist && visibleWatchlist.items.length > 0);
  const hasHistory = visibleHistory.length > 0;
  const hasFavorites = favoriteTitles.length > 0;

  const { ref: containerRef, focusKey: currentFocusKey, focusSelf } = useFocusable({
    focusKey: `HOME_VIEW_${activeCategory.toUpperCase()}`,
    preferredChildFocusKey: "HERO_DETAILS",
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
    isFocusBoundary: false,
  });

  useEffect(() => {
    const handleWatchlistUpdate = () => {
      setRecentWatchlist(watchlistService.getMostRecentWatchlist());
    };
    const handleHistoryUpdate = () => {
      setHistory(historyService.getHistory());
    };
    window.addEventListener("civettv:watchlistUpdated", handleWatchlistUpdate);
    window.addEventListener("civettv:historyUpdated", handleHistoryUpdate);
    return () => {
      window.removeEventListener("civettv:watchlistUpdated", handleWatchlistUpdate);
      window.removeEventListener("civettv:historyUpdated", handleHistoryUpdate);
    };
  }, []);

  useEffect(() => {
    const handleHeaderFocused = () => {
      cameraYRef.current = 0;
      if (viewportRef.current) {
        viewportRef.current.style.transform = "translate3d(0, 0, 0)";
      }
    };
    window.addEventListener("civettv:headerFocused", handleHeaderFocused);
    return () => window.removeEventListener("civettv:headerFocused", handleHeaderFocused);
  }, []);

  const [selectedCountry, setSelectedCountry] = useState<string>(() =>
    preferencesService.getSelectedCountry(),
  );

  const [genreSortOrder, setGenreSortOrder] = useState<"new_to_old" | "top_to_low">(() =>
    preferencesService.getGenreSortOrder(),
  );

  useEffect(() => {
    const handleSortChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.genreSortOrder) {
        setGenreSortOrder(detail.genreSortOrder);
      } else {
        setGenreSortOrder(preferencesService.getGenreSortOrder());
      }
    };
    window.addEventListener("civettv:genreSortOrderChanged", handleSortChanged);
    return () => {
      window.removeEventListener("civettv:genreSortOrderChanged", handleSortChanged);
    };
  }, []);

  useEffect(() => {
    const handleCountryChanged = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && typeof detail.country === "string") {
        setSelectedCountry(detail.country);
      } else {
        setSelectedCountry(preferencesService.getSelectedCountry());
      }
    };
    window.addEventListener("civettv:countryChanged", handleCountryChanged);
    return () => {
      window.removeEventListener("civettv:countryChanged", handleCountryChanged);
    };
  }, []);

  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const cacheKey = `${activeCategory}_${selectedCountry}`;
    const cached = catalogMemory.get(cacheKey);
    if (cached) {
      setCatalog(cached);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const newCatalog = await tmdb.getCatalog(
          activeCategory,
          selectedCountry,
          preferencesService.getSelectedGenres(),
        );
        if (cancelled) return;

        catalogMemory.set(cacheKey, newCatalog);
        setCatalog(newCatalog);
        setLoading(false);
      } catch (err) {
        if (cancelled) return;
        console.error("Failed to load catalog rows:", err);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeCategory, selectedCountry, retryCount]);

  const [genres, setGenres] = useState<DynamicGenreItem[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<DynamicGenreItem | null>(null);
  const [genreTitles, setGenreTitles] = useState<Movie[]>([]);
  const genreTitlesCache = useRef<Map<string, Movie[]>>(new Map());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const dynGenres = await tmdb.getDynamicGenres(activeCategory);
        if (cancelled || dynGenres.length === 0) return;
        setGenres(dynGenres);

        // Restore persistently saved genre if available
        const savedGenreId = preferencesService.getLastSelectedGenre(activeCategory);
        const matched = savedGenreId
          ? dynGenres.find(
              (g) =>
                g.id === savedGenreId ||
                g.name.toLowerCase() === savedGenreId.toLowerCase() ||
                String(g.movieGenreId) === savedGenreId ||
                String(g.tvGenreId) === savedGenreId,
            )
          : null;

        const initial = matched || dynGenres[0];
        const targetGenre =
          selectedGenre && dynGenres.some((g) => g.id === selectedGenre.id)
            ? selectedGenre
            : initial;
        setSelectedGenre(targetGenre);

        const sortBy =
          genreSortOrder === "top_to_low"
            ? "vote_average.desc"
            : "primary_release_date.desc";
        const cacheKey = `${activeCategory}_${selectedCountry}_${targetGenre.id}_${genreSortOrder}`;
        if (genreTitlesCache.current.has(cacheKey)) {
          setGenreTitles(genreTitlesCache.current.get(cacheKey)!);
        } else {
          const res = await tmdb.getGenreTitles(
            targetGenre.id,
            activeCategory,
            selectedCountry,
            1,
            sortBy,
          );
          if (cancelled) return;
          genreTitlesCache.current.set(cacheKey, res.results);
          setGenreTitles(res.results);
        }
      } catch (err) {
        if (!cancelled) console.error("Failed to load dynamic genres:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeCategory, selectedCountry, genreSortOrder]);

  const handleSelectGenre = async (g: DynamicGenreItem) => {
    preferencesService.setLastSelectedGenre(g.id, activeCategory);
    const sortBy =
      genreSortOrder === "top_to_low"
        ? "vote_average.desc"
        : "primary_release_date.desc";
    const cacheKey = `${activeCategory}_${selectedCountry}_${g.id}_${genreSortOrder}`;
    if (genreTitlesCache.current.has(cacheKey)) {
      setSelectedGenre(g);
      setGenreTitles(genreTitlesCache.current.get(cacheKey)!);
      return;
    }
    try {
      const res = await tmdb.getGenreTitles(
        g.id,
        activeCategory,
        selectedCountry,
        1,
        sortBy,
      );
      genreTitlesCache.current.set(cacheKey, res.results);
      setSelectedGenre(g);
      setGenreTitles(res.results);
    } catch (err) {
      console.error("Failed to load titles for genre:", g.name, err);
      setSelectedGenre(g);
    }
  };

  const samplePosters = useMemo(() => {
    const list = [
      ...(catalog?.newReleases || []),
      ...(catalog?.trending || []),
      ...(catalog?.upcoming || []),
    ].filter((m) => m && (m.poster_path || m.backdrop_path));
    return list.length > 0 ? list : [];
  }, [catalog]);

  const handleRowActive = useCallback((el: HTMLElement) => {
    if (!viewportRef.current) return;
    const viewportRect = viewportRef.current.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const relativeTop = elRect.top - viewportRect.top;
    const targetY = Math.max(0, relativeTop - window.innerHeight * 0.38);
    cameraYRef.current = targetY;
    viewportRef.current.style.transform = `translate3d(0, -${targetY}px, 0)`;
  }, []);

  useEffect(() => {
    if (!loading && catalog) {
      const activeEl = document.activeElement;
      const focusedEl = document.querySelector(".focused");
      const currentKey =
        focusedEl?.getAttribute("data-focus-key") ||
        activeEl?.getAttribute("data-focus-key") ||
        (typeof window !== "undefined" && (window as any).getCurrentFocusKey ? (window as any).getCurrentFocusKey() : null);

      // Only keep focus in header if currentKey is an active, mounted navbar tab in DOM (e.g. NAV_HOME, NAV_MOVIES, NAV_TV, NAV_SEARCH).
      // If currentKey is NAV_BACK or any key not mounted in DOM, it is dead and must NOT prevent focus!
      const isHeaderActive =
        currentKey &&
        currentKey.startsWith("NAV_") &&
        currentKey !== "NAV_BACK" &&
        doesFocusableExist(currentKey) &&
        !!document.querySelector(`[data-focus-key="${currentKey}"]`);

      if (isHeaderActive) {
        return;
      }

      const savedFocusKey = typeof window !== "undefined" ? window.history.state?.focusKey : null;
      if (savedFocusKey && doesFocusableExist(savedFocusKey)) {
        try {
          setFocus(savedFocusKey);
          requestAnimationFrame(() => {
            const el = document.querySelector(`[data-focus-key="${savedFocusKey}"]`) as HTMLElement;
            if (el && viewportRef.current) {
              const rowEl = (el.closest(".virtual-row") as HTMLElement) || el;
              handleRowActive(rowEl);
            }
          });
          return;
        } catch {}
      }

      if (doesFocusableExist("HERO_DETAILS")) {
        setFocus("HERO_DETAILS");
      } else {
        focusSelf();
      }
    }
  }, [loading, catalog, focusSelf, handleRowActive]);

  useEffect(() => {
    if (!targetAnchor || !viewportRef.current) return;
    const el = document.getElementById(targetAnchor);
    if (el) {
      handleRowActive(el);
    }
  }, [targetAnchor, handleRowActive]);

  const handleHeroFocus = () => {
    cameraYRef.current = 0;
    if (viewportRef.current) {
      viewportRef.current.style.transform = "translate3d(0, 0, 0)";
    }
  };

  const touchStartY = useRef<number | null>(null);
  const touchStartCameraY = useRef<number>(0);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = e.touches[0].clientY;
    touchStartCameraY.current = cameraYRef.current;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const deltaY = touchStartY.current - e.touches[0].clientY;
    const maxScroll = Math.max(0, (viewportRef.current?.scrollHeight || 1000) - window.innerHeight);
    const nextY = Math.max(0, Math.min(touchStartCameraY.current + deltaY, maxScroll));
    cameraYRef.current = nextY;
    if (viewportRef.current) {
      viewportRef.current.style.transform = `translate3d(0, -${nextY}px, 0)`;
    }
  };

  const handleTouchEnd = () => {
    touchStartY.current = null;
  };

  const handleWheel = (e: React.WheelEvent) => {
    const maxScroll = Math.max(0, (viewportRef.current?.scrollHeight || 1000) - window.innerHeight);
    const nextY = Math.max(0, Math.min(cameraYRef.current + e.deltaY, maxScroll));
    cameraYRef.current = nextY;
    if (viewportRef.current) {
      viewportRef.current.style.transform = `translate3d(0, -${nextY}px, 0)`;
    }
  };

  const handleExploreNew = useCallback(() => {
    navigate(`/explore?section=new&category=${activeCategory}`);
  }, [navigate, activeCategory]);

  const handleExploreWatchlist = useCallback(() => {
    navigate(`/explore?section=watchlist&category=${activeCategory}`);
  }, [navigate, activeCategory]);

  const handleExploreHistory = useCallback(() => {
    navigate(`/explore?section=history&category=${activeCategory}`);
  }, [navigate, activeCategory]);

  const handleExploreFavorites = useCallback(() => {
    navigate(`/explore?section=favorites&category=${activeCategory}`);
  }, [navigate, activeCategory]);

  const handleExploreGenre = useCallback(() => {
    if (selectedGenre) {
      navigate(`/explore?section=genre&genreId=${selectedGenre.id}&category=${activeCategory}`);
    }
  }, [navigate, selectedGenre, activeCategory]);

  const handleExploreUpcoming = useCallback(() => {
    navigate(`/explore?section=upcoming&category=${activeCategory}`);
  }, [navigate, activeCategory]);

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div
        ref={containerRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onWheel={handleWheel}
        className="home-viewport"
      >
        {loading ? (
          <div className="center-loading">
            <Loader2 className="loading-spinner spinner" />
            <p className="loading-text">Loading Civet...</p>
          </div>
        ) : !catalog ? (
          <OfflineView
            onRetry={() => {
              catalogMemory.delete(`${activeCategory}_${selectedCountry}`);
              setRetryCount((c) => c + 1);
            }}
          />
        ) : (
          <>
        {/* Fixed Hero Poster/Backdrop Background */}
        <div className="home-backdrop-fixed">
          {catalog.heroMovie?.backdrop_path ? (
            <ResilientImage
              src={tmdb.backdropUrl(catalog.heroMovie.backdrop_path, "w1280")}
              alt={mediaTitle(catalog.heroMovie)}
              loading="eager"
              className="home-backdrop-img"
            />
          ) : (
            <div className="hero-backdrop-empty" />
          )}
          <div className="home-backdrop-vignette" />
        </div>

        <div
          ref={viewportRef}
          className="home-camera"
          style={{ transform: `translate3d(0, -${cameraYRef.current}px, 0)` }}
        >
          {/* Spotlight Hero Banner */}
          <div onFocus={handleHeroFocus}>
            <HeroBanner
              movie={catalog.heroMovie}
              onDetails={handleSelectMovie}
            />
          </div>

          {/* Section 1: New Releases (Strictly Released) */}
          <MediaRow
            id="row-trending"
            title={catalog.newReleasesTitle || catalog.trendingTitle || "New Releases"}
            items={catalog.newReleases || catalog.trending}
            focusKey="RAIL_TRENDING"
            onSelect={handleSelectMovie}
            keyPrefix="CARD_TREND"
            onActive={handleRowActive}
            onExplore={handleExploreNew}
          />

          {/* Section: Most Recent Watchlist (Strictly when items exist) */}
          {hasWatchlist && visibleWatchlist && (
            <MediaRow
              id="row-watchlist"
              title={visibleWatchlist.name}
              items={visibleWatchlist.items}
              focusKey="RAIL_WATCHLIST"
              onSelect={handleSelectMovie}
              keyPrefix="CARD_WL"
              onActive={handleRowActive}
              onExplore={handleExploreWatchlist}
            />
          )}

          {/* Section: From Favorite Cast & Directors (Titles from favorited creators, strictly when titles exist) */}
          {hasFavorites && (
            <MediaRow
              id="row-favorites"
              title="From Favorite Cast & Directors"
              items={favoriteTitles.map((t) => ({
                ...t,
                subtitle: mediaYear(t),
                character: undefined,
                job: undefined,
              }))}
              focusKey="RAIL_FAVORITES"
              onSelect={handleSelectMovie}
              keyPrefix="CARD_FAV"
              onActive={handleRowActive}
              onExplore={handleExploreFavorites}
            />
          )}

          {/* Section: Watch History (Below watchlist section, strictly when items exist) */}
          {hasHistory && (
            <MediaRow
              id="row-history"
              title="Watch History"
              items={visibleHistory}
              focusKey="RAIL_HISTORY"
              onSelect={handleSelectMovie}
              keyPrefix="CARD_HIST"
              onActive={handleRowActive}
              onExplore={handleExploreHistory}
            />
          )}

          {/* Section: Genres Selector Rail (Blurred poster cards, active indicator) */}
          {genres.length > 0 && (
            <FocusableRow
              id="row-genres-selector"
              title="Browse by Genre"
              focusKey="RAIL_GENRES_SELECTOR"
              safeGutter={true}
              onActive={handleRowActive}
            >
              {genres.map((genre, idx) => {
                const sampleMovie =
                  samplePosters.length > 0
                    ? samplePosters[idx % samplePosters.length]
                    : null;
                const img = sampleMovie?.poster_path
                  ? tmdb.posterUrl(sampleMovie.poster_path, "w342")
                  : sampleMovie?.backdrop_path
                    ? tmdb.backdropUrl(sampleMovie.backdrop_path, "w780")
                    : null;
                const isSelected = selectedGenre?.id === genre.id;
                const genreFocusKey = `CARD_GENRE_${String(genre.id).toUpperCase()}`;
                return (
                  <FocusableCard
                    key={genre.id}
                    id={genre.id}
                    title={genre.name}
                    imageUrl={img}
                    isGenreCard={true}
                    active={isSelected}
                    focusKey={genreFocusKey}
                    onSelect={() => handleSelectGenre(genre)}
                    onArrowPress={(dir) => {
                      if (dir === "down") {
                        if (doesFocusableExist("RAIL_ACTIVE_GENRE")) {
                          try {
                            setFocus("RAIL_ACTIVE_GENRE");
                            return false;
                          } catch {}
                        }
                      }
                      return true;
                    }}
                  />
                );
              })}
            </FocusableRow>
          )}

          {/* Section: Active Genre Titles Rail (Responsive row with Explore All button) */}
          {selectedGenre && genreTitles.length > 0 && (
            <MediaRow
              key={`active-genre-${selectedGenre.id}`}
              id="row-active-genre-titles"
              title={selectedGenre.name}
              items={genreTitles}
              focusKey="RAIL_ACTIVE_GENRE"
              onSelect={handleSelectMovie}
              keyPrefix="CARD_ACTIVE_GENRE"
              onActive={handleRowActive}
              onCardArrowPress={(dir) => {
                if (dir === "up") {
                  const targetGenreKey = `CARD_GENRE_${String(selectedGenre.id).toUpperCase()}`;
                  if (doesFocusableExist(targetGenreKey)) {
                    try {
                      setFocus(targetGenreKey);
                      return false;
                    } catch {}
                  }
                } else if (dir === "down") {
                  if (doesFocusableExist("RAIL_UPCOMING")) {
                    try {
                      setFocus("RAIL_UPCOMING");
                      return false;
                    } catch {}
                  }
                }
                return true;
              }}
              onExplore={handleExploreGenre}
            />
          )}

          {/* Section: Upcoming (Strictly Unreleased Future, placed at the bottom) */}
          <MediaRow
            id="row-upcoming"
            title={catalog.upcomingTitle}
            items={catalog.upcoming}
            focusKey="RAIL_UPCOMING"
            onSelect={handleSelectMovie}
            keyPrefix="CARD_UP"
            onActive={handleRowActive}
            onExplore={handleExploreUpcoming}
          />
        </div>
          </>
        )}
      </div>
    </FocusContext.Provider>
  );
};
