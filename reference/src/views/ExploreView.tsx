import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import type { Movie, DynamicGenreItem } from "../api/tmdb";
import { tmdb, mediaType, mediaExactDate, mediaYear, mediaCreditSubtitle } from "../api/tmdb";
import { SafeZone } from "../components/SafeZone";
import { FocusableSelect } from "../components/primitives/FocusableSelect";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { CatalogGrid } from "../components/primitives/CatalogGrid";
import {
  preferencesService,
  AVAILABLE_GENRE_SECTIONS,
} from "../services/preferencesService";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { watchlistService } from "../services/watchlistService";
import { historyService } from "../services/historyService";

const CURRENT_YEAR = 2026;
const OLDEST_TMDB_YEAR = 1874;

const YEAR_OPTIONS = Array.from(
  { length: CURRENT_YEAR - OLDEST_TMDB_YEAR + 1 },
  (_, idx) => {
    const yr = String(CURRENT_YEAR - idx);
    return { value: yr, label: yr };
  },
);

const MONTH_OPTIONS = [
  { value: "all", label: "All Months" },
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

const SORT_OPTIONS = [
  { value: "primary_release_date.desc", label: "New to Old" },
  { value: "vote_average.desc", label: "Top to Low Rating" },
];

const PERSON_YEAR_OPTIONS = [
  { value: "all", label: "All Years" },
  ...YEAR_OPTIONS,
];

const PERSON_TYPE_OPTIONS = [
  { value: "all", label: "All Titles" },
  { value: "movie", label: "Movies" },
  { value: "tv", label: "TV Shows" },
];

export function computeExploreGridCapacity(
  containerWidth: number,
  containerHeight: number,
): { cols: number; rows: number; pageSize: number } {
  const w = Math.max(300, containerWidth);
  const h = Math.max(200, containerHeight);
  let cols: number;
  let gap = 12;

  if (w <= 480) {
    cols = 3;
    gap = 8;
  } else if (w <= 768) {
    cols = 4;
    gap = 8;
  } else if (w <= 1024) {
    cols = 5;
    gap = 12;
  } else if (w <= 1400) {
    cols = 6;
    gap = 12;
  } else {
    cols = Math.max(6, Math.floor((w + gap) / (160 + gap)));
  }

  const colWidth = (w - (cols - 1) * gap) / cols;
  // Card poster aspect-ratio 2:3 + caption height (~40px)
  const cardHeight = colWidth * 1.5 + 40;
  const rows = Math.max(1, Math.floor((h + gap) / (cardHeight + gap)));
  const pageSize = Math.max(1, cols * rows);

  return { cols, rows, pageSize };
}

export const ExploreView: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const section = searchParams.get("section") || "new";
  const personIdParam = searchParams.get("personId");
  const personNameParam = searchParams.get("personName") || "Creator";
  const categoryParam = (searchParams.get("category") || "all") as
    | "all"
    | "movie"
    | "tv";
  const savedGenre = preferencesService.getLastSelectedGenre(categoryParam);
  const genreIdParam = searchParams.get("genreId") || savedGenre || "action";
  const yearParam = searchParams.get("year") || String(CURRENT_YEAR);
  const monthParam = searchParams.get("month") || "all";
  const sortByParam = searchParams.get("sort") || "primary_release_date.desc";

  const [category] = useState<"all" | "movie" | "tv">(categoryParam);
  const [selectedPersonCategory, setSelectedPersonCategory] = useState<"all" | "movie" | "tv">(
    categoryParam || "all",
  );
  const watchlistIdParam = searchParams.get("watchlistId");
  const [selectedWatchlistId, setSelectedWatchlistId] = useState<string>(
    watchlistIdParam || "all",
  );
  const [watchlistsVersion, setWatchlistsVersion] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);

  const [selectedGenreId, setSelectedGenreId] = useState<string>(genreIdParam);
  const [selectedYear, setSelectedYear] = useState<string>(
    section === "person" || section === "favorites" || section === "watchlist" || section === "history"
      ? (searchParams.get("year") || "all")
      : yearParam,
  );
  const [selectedMonth, setSelectedMonth] = useState<string>(monthParam);
  const [selectedSort, setSelectedSort] = useState<string>(sortByParam);

  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const [currentPage, setCurrentPage] = useState<number>(
    isNaN(pageParam) || pageParam < 1 ? 1 : pageParam,
  );
  const [items, setItems] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPages, setTotalPages] = useState(1);
  const scrollPaneRef = useRef<HTMLDivElement | null>(null);
  const [dynamicGenres, setDynamicGenres] = useState<DynamicGenreItem[]>([]);

  const [gridCapacity, setGridCapacity] = useState(() => {
    const initialW = typeof window !== "undefined" ? window.innerWidth - 96 : 1824;
    const initialH = typeof window !== "undefined" ? window.innerHeight - 170 : 910;
    return computeExploreGridCapacity(initialW, initialH);
  });

  const updateCapacity = useCallback(() => {
    if (scrollPaneRef.current) {
      const rect = scrollPaneRef.current.getBoundingClientRect();
      const w = rect.width || (window.innerWidth - 96);
      const h = rect.height || (window.innerHeight - 170);
      const cap = computeExploreGridCapacity(w, h);
      setGridCapacity((prev) => {
        if (prev.cols === cap.cols && prev.rows === cap.rows && prev.pageSize === cap.pageSize) {
          return prev;
        }
        return cap;
      });
    }
  }, []);

  useEffect(() => {
    updateCapacity();
    window.addEventListener("resize", updateCapacity);
    return () => window.removeEventListener("resize", updateCapacity);
  }, [updateCapacity]);

  const pageOptions = useMemo(() => {
    const maxP = Math.max(1, Math.min(totalPages, 500));
    const opts: { value: string; label: string }[] = [];
    for (let p = 1; p <= maxP; p++) {
      opts.push({
        value: String(p),
        label: `${p} of ${maxP}`,
      });
    }
    return opts;
  }, [totalPages]);

  const updateUrlParams = useCallback(
    (updates: Record<string, string | null | undefined>, resetPage = true) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, val] of Object.entries(updates)) {
            if (val === null || val === undefined || (key === "page" && val === "1")) {
              next.delete(key);
            } else {
              next.set(key, val);
            }
          }
          if (resetPage) {
            next.delete("page");
          }
          return next;
        },
        { replace: true },
      );
      if (resetPage) {
        setCurrentPage(1);
      }
    },
    [setSearchParams],
  );

  const handlePageChange = useCallback(
    (newPage: number) => {
      const clamped = Math.max(1, Math.min(newPage, Math.max(1, totalPages)));
      if (clamped === currentPage && items.length > 0) return;
      setCurrentPage(clamped);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (clamped <= 1) {
            next.delete("page");
          } else {
            next.set("page", String(clamped));
          }
          return next;
        },
        { replace: true },
      );
      if (scrollPaneRef.current) {
        try {
          if (typeof scrollPaneRef.current.scrollTo === "function") {
            scrollPaneRef.current.scrollTo({ top: 0, behavior: "smooth" });
          } else {
            scrollPaneRef.current.scrollTop = 0;
          }
        } catch {}
      }
    },
    [currentPage, totalPages, items.length, setSearchParams],
  );

  // Sync currentPage with URL searchParams (e.g. Back/Forward browser navigation)
  useEffect(() => {
    const rawP = parseInt(searchParams.get("page") || "1", 10);
    const validP = isNaN(rawP) || rawP < 1 ? 1 : rawP;
    if (validP !== currentPage) {
      setCurrentPage(validP);
    }
  }, [searchParams]);

  // Only reset page when category or section actually changes value
  const prevSectionRef = useRef(section);
  const prevCategoryRef = useRef(category);
  useEffect(() => {
    if (prevSectionRef.current === section && prevCategoryRef.current === category) {
      return;
    }
    prevSectionRef.current = section;
    prevCategoryRef.current = category;
    setCurrentPage(1);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }, [category, section, setSearchParams]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const dyn = await tmdb.getDynamicGenres(category);
        if (cancelled || dyn.length === 0) return;
        setDynamicGenres(dyn);
        if (!searchParams.get("genreId")) {
          setSelectedGenreId(dyn[0].id);
        }
      } catch (err) {
        if (!cancelled) console.error("Failed to load dynamic genres for explorer:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [category, searchParams]);

  const genreOptions = useMemo(() => {
    if (dynamicGenres.length > 0) {
      return dynamicGenres.map((g) => ({ value: g.id, label: g.name }));
    }
    return AVAILABLE_GENRE_SECTIONS.map((g) => ({ value: g.id, label: g.label }));
  }, [dynamicGenres]);

  useEffect(() => {
    const handleWatchlistUpdate = () => setWatchlistsVersion((v) => v + 1);
    window.addEventListener("civettv:watchlistUpdated", handleWatchlistUpdate);
    return () =>
      window.removeEventListener("civettv:watchlistUpdated", handleWatchlistUpdate);
  }, []);

  useEffect(() => {
    const handleHistoryUpdate = () => setHistoryVersion((v) => v + 1);
    window.addEventListener("civettv:historyUpdated", handleHistoryUpdate);
    return () =>
      window.removeEventListener("civettv:historyUpdated", handleHistoryUpdate);
  }, []);

  const selectedCountry = preferencesService.getSelectedCountry();

  const handleSelectMovie = (m: Movie, explicitKey?: string) => {
    const currentKey =
      explicitKey ||
      document.querySelector(".focused")?.getAttribute("data-focus-key") ||
      (typeof window !== "undefined" && (window as any).getCurrentFocusKey
        ? (window as any).getCurrentFocusKey()
        : null);
    if (currentKey && typeof window !== "undefined") {
      window.history.replaceState(
        { ...window.history.state, focusKey: currentKey },
        "",
      );
    }
    const mType = mediaType(m);
    if (mType === "tv") {
      const hist = historyService.getHistoryItem(m.id, "tv");
      const s = hist?.season || 1;
      const e = hist?.episode || 1;
      navigate(`/tv/${m.id}/s${s}/e${e}`);
    } else {
      navigate(`/${mType}/${m.id}`);
    }
  };

  const userWatchlists = useMemo(() => {
    if (section !== "watchlist") return [];
    return watchlistService.getWatchlists();
  }, [section, watchlistsVersion]);

  const watchlistSelectOptions = useMemo(() => {
    return [
      { value: "all", label: "All Watchlists" },
      ...userWatchlists.map((wl) => ({ value: wl.id, label: wl.name })),
    ];
  }, [userWatchlists]);

  const initialFilterKey =
    section === "new"
      ? "EXPLORE_SELECT_YEAR"
      : section === "genre"
        ? "EXPLORE_SELECT_GENRE"
        : section === "watchlist" && userWatchlists.length > 1
          ? "EXPLORE_SELECT_WATCHLIST"
          : section === "person" || section === "favorites" || section === "watchlist" || section === "history"
            ? "EXPLORE_SELECT_PERSON_TYPE"
            : "EXPLORE_RESULTS_GRID";

  const {
    ref: containerRef,
    focusKey: currentFocusKey,
    focusSelf,
  } = useFocusable({
    focusKey: "EXPLORE_VIEW",
    preferredChildFocusKey: initialFilterKey,
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  useEffect(() => {
    const activeEl = document.activeElement;
    const focusedEl = document.querySelector(".focused");
    const currentKey =
      focusedEl?.getAttribute("data-focus-key") ||
      activeEl?.getAttribute("data-focus-key");

    if (currentKey && currentKey.startsWith("NAV_")) {
      return;
    }

    const savedFocusKey =
      typeof window !== "undefined" ? window.history.state?.focusKey : null;
    if (savedFocusKey && doesFocusableExist(savedFocusKey)) {
      try {
        setFocus(savedFocusKey);
        return;
      } catch {}
    }
    try {
      setFocus(initialFilterKey);
    } catch {
      focusSelf();
    }
  }, [focusSelf, initialFilterKey]);

  // Restore focus to card after paginated items finish loading on Back navigation
  useEffect(() => {
    if (!loading && items.length > 0) {
      const savedFocusKey =
        typeof window !== "undefined" ? window.history.state?.focusKey : null;
      if (savedFocusKey && doesFocusableExist(savedFocusKey)) {
        try {
          setFocus(savedFocusKey);
          return;
        } catch {}
      }
    }
  }, [loading, items]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setItems([]);
    if (scrollPaneRef.current) {
      try {
        if (typeof scrollPaneRef.current.scrollTo === "function") {
          scrollPaneRef.current.scrollTo({ top: 0, behavior: "auto" });
        } else {
          scrollPaneRef.current.scrollTop = 0;
        }
      } catch {}
    }

    (async () => {
      try {
        let res: { results: Movie[]; totalPages: number };
        if (section === "new") {
          res = await tmdb.getNewReleasesExplorer(
            category,
            selectedCountry,
            currentPage,
            selectedYear,
            selectedMonth,
            gridCapacity.pageSize,
            selectedSort,
          );
        } else if (section === "genre") {
          res = await tmdb.getGenreExplorer(
            selectedGenreId,
            category,
            selectedCountry,
            currentPage,
            selectedSort,
            gridCapacity.pageSize,
          );
        } else if (section === "person") {
          res = await tmdb.getPersonExplorer(
            Number(personIdParam || 0),
            selectedPersonCategory,
            currentPage,
            gridCapacity.pageSize,
            selectedSort,
            selectedYear,
          );
        } else if (section === "favorites") {
          const allFavs = favoritePeopleService.getAllFavoritePeople();
          const ids = allFavs.map((p) => p.id);
          res = await tmdb.getFavoritePeopleExplorer(
            ids,
            selectedPersonCategory,
            currentPage,
            gridCapacity.pageSize,
            selectedSort,
            selectedYear,
          );
        } else if (section === "watchlist") {
          const lists = watchlistService.getWatchlists();
          let watchlistItems: Movie[] = [];
          if (selectedWatchlistId && selectedWatchlistId !== "all") {
            const found = lists.find((l) => l.id === selectedWatchlistId);
            watchlistItems = found ? (found.items as unknown as Movie[]) : [];
          } else {
            const seen = new Set<number>();
            for (const l of lists) {
              for (const item of l.items) {
                if (!seen.has(item.id)) {
                  seen.add(item.id);
                  watchlistItems.push(item as unknown as Movie);
                }
              }
            }
          }
          res = await tmdb.getWatchlistExplorer(
            watchlistItems,
            selectedPersonCategory,
            currentPage,
            gridCapacity.pageSize,
            selectedSort,
            selectedYear,
          );
        } else if (section === "history") {
          const historyItems = historyService.getHistory();
          res = await tmdb.getWatchlistExplorer(
            historyItems as unknown as Movie[],
            selectedPersonCategory,
            currentPage,
            gridCapacity.pageSize,
            selectedSort,
            selectedYear,
          );
        } else {
          res = await tmdb.getUpcomingExplorer(
            category,
            selectedCountry,
            currentPage,
            gridCapacity.pageSize,
          );
        }

        if (!cancelled) {
          const maxP = Math.max(1, res.totalPages || 1);
          setTotalPages(maxP);
          setItems(res.results || []);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to load explore items:", err);
          setItems([]);
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    section,
    category,
    selectedPersonCategory,
    personIdParam,
    selectedCountry,
    selectedGenreId,
    selectedYear,
    selectedMonth,
    selectedSort,
    currentPage,
    gridCapacity.pageSize,
    selectedWatchlistId,
    watchlistsVersion,
    historyVersion,
  ]);

  const activeGenreName = useMemo(() => {
    const found = dynamicGenres.find(
      (g) =>
        g.id === selectedGenreId ||
        String(g.movieGenreId) === selectedGenreId ||
        String(g.tvGenreId) === selectedGenreId ||
        g.name.toLowerCase() === selectedGenreId.toLowerCase(),
    );
    if (found) return found.name;
    const legacy = AVAILABLE_GENRE_SECTIONS.find((g) => g.id === selectedGenreId);
    return legacy ? legacy.label : "GENRE";
  }, [dynamicGenres, selectedGenreId]);

  const pageTitle =
    section === "new"
      ? ""
      : section === "genre"
        ? activeGenreName.toUpperCase()
        : section === "person"
          ? `${personNameParam.toUpperCase()}'S COMPLETE FILMOGRAPHY`
          : section === "favorites"
            ? "FROM FAVORITE CAST & DIRECTORS"
            : section === "watchlist"
              ? selectedWatchlistId !== "all"
                ? (userWatchlists.find((w) => w.id === selectedWatchlistId)?.name.toUpperCase() || "WATCHLIST")
                : "WATCHLIST"
              : section === "history"
                ? "WATCH HISTORY"
                : "UPCOMING RELEASES";

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div ref={containerRef} className="search-container">
        <SafeZone>
          <div className="explore-controls-wrapper">
            {pageTitle ? (
              <div className="explore-top-bar">
                <h1 className="explore-title-text">{pageTitle}</h1>
              </div>
            ) : null}

            {/* Dedicated Native Select Controls for New Releases */}
            {section === "new" && (
              <div className="explore-filters-row">
                <FocusableSelect
                  label="Year"
                  value={selectedYear}
                  onChange={(val) => {
                    setSelectedYear(val);
                    updateUrlParams({ year: val });
                  }}
                  options={YEAR_OPTIONS}
                  focusKey="EXPLORE_SELECT_YEAR"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_MONTH");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <FocusableSelect
                  label="Month"
                  value={selectedMonth}
                  onChange={(val) => {
                    setSelectedMonth(val);
                    updateUrlParams({ month: val });
                  }}
                  options={MONTH_OPTIONS}
                  focusKey="EXPLORE_SELECT_MONTH"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "left") {
                      try {
                        setFocus("EXPLORE_SELECT_YEAR");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_SORT");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <FocusableSelect
                  label="Sort"
                  value={selectedSort}
                  onChange={(val) => {
                    setSelectedSort(val);
                    updateUrlParams({ sort: val });
                  }}
                  options={SORT_OPTIONS}
                  focusKey="EXPLORE_SELECT_SORT"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "left") {
                      try {
                        setFocus("EXPLORE_SELECT_MONTH");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_PAGE");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <div className="explore-page-control-group">
                  <FocusableSelect
                    label="Page"
                    value={String(currentPage)}
                    onChange={(val) => handlePageChange(Number(val))}
                    options={pageOptions}
                    focusKey="EXPLORE_SELECT_PAGE"
                    onArrowPress={(dir) => {
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      } else if (dir === "left") {
                        try {
                          setFocus("EXPLORE_SELECT_SORT");
                          return false;
                        } catch {}
                      } else if (dir === "right") {
                        if (totalPages > 1 && currentPage > 1) {
                          try {
                            setFocus("EXPLORE_BTN_PREV_MINI");
                            return false;
                          } catch {}
                        } else if (totalPages > 1 && currentPage < totalPages) {
                          try {
                            setFocus("EXPLORE_BTN_NEXT_MINI");
                            return false;
                          } catch {}
                        }
                      } else if (dir === "down") {
                        try {
                          setFocus("EXPLORE_RESULTS_GRID");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  />

                  {totalPages > 1 && (
                    <div className="explore-page-mini-buttons">
                      {currentPage > 1 && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_PREV_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage - 1)}
                          title="Previous Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              try {
                                setFocus("EXPLORE_SELECT_PAGE");
                                return false;
                              } catch {}
                            } else if (dir === "right") {
                              if (currentPage < totalPages) {
                                try {
                                  setFocus("EXPLORE_BTN_NEXT_MINI");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronLeft className="icon-sm" />
                        </FocusableButton>
                      )}

                      {currentPage < totalPages && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_NEXT_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage + 1)}
                          title="Next Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              if (currentPage > 1) {
                                try {
                                  setFocus("EXPLORE_BTN_PREV_MINI");
                                  return false;
                                } catch {}
                              } else {
                                try {
                                  setFocus("EXPLORE_SELECT_PAGE");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronRight className="icon-sm" />
                        </FocusableButton>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Dedicated Native Select Controls for Genres */}
            {section === "genre" && (
              <div className="explore-filters-row">
                <FocusableSelect
                  label="Genre"
                  value={selectedGenreId}
                  onChange={(val) => {
                    setSelectedGenreId(val);
                    preferencesService.setLastSelectedGenre(val, category);
                    updateUrlParams({ genreId: val });
                  }}
                  options={genreOptions}
                  focusKey="EXPLORE_SELECT_GENRE"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_SORT");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <FocusableSelect
                  label="Sort"
                  value={selectedSort}
                  onChange={(val) => {
                    setSelectedSort(val);
                    updateUrlParams({ sort: val });
                  }}
                  options={SORT_OPTIONS}
                  focusKey="EXPLORE_SELECT_SORT"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "left") {
                      try {
                        setFocus("EXPLORE_SELECT_GENRE");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_PAGE");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <div className="explore-page-control-group">
                  <FocusableSelect
                    label="Page"
                    value={String(currentPage)}
                    onChange={(val) => handlePageChange(Number(val))}
                    options={pageOptions}
                    focusKey="EXPLORE_SELECT_PAGE"
                    onArrowPress={(dir) => {
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      } else if (dir === "left") {
                        try {
                          setFocus("EXPLORE_SELECT_SORT");
                          return false;
                        } catch {}
                      } else if (dir === "right") {
                        if (totalPages > 1 && currentPage > 1) {
                          try {
                            setFocus("EXPLORE_BTN_PREV_MINI");
                            return false;
                          } catch {}
                        } else if (totalPages > 1 && currentPage < totalPages) {
                          try {
                            setFocus("EXPLORE_BTN_NEXT_MINI");
                            return false;
                          } catch {}
                        }
                      } else if (dir === "down") {
                        try {
                          setFocus("EXPLORE_RESULTS_GRID");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  />

                  {totalPages > 1 && (
                    <div className="explore-page-mini-buttons">
                      {currentPage > 1 && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_PREV_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage - 1)}
                          title="Previous Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              try {
                                setFocus("EXPLORE_SELECT_PAGE");
                                return false;
                              } catch {}
                            } else if (dir === "right") {
                              if (currentPage < totalPages) {
                                try {
                                  setFocus("EXPLORE_BTN_NEXT_MINI");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronLeft className="icon-sm" />
                        </FocusableButton>
                      )}

                      {currentPage < totalPages && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_NEXT_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage + 1)}
                          title="Next Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              if (currentPage > 1) {
                                try {
                                  setFocus("EXPLORE_BTN_PREV_MINI");
                                  return false;
                                } catch {}
                              } else {
                                try {
                                  setFocus("EXPLORE_SELECT_PAGE");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronRight className="icon-sm" />
                        </FocusableButton>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Dedicated Native Select Controls for Upcoming */}
            {section === "upcoming" && (
              <div className="explore-filters-row">
                <div className="explore-page-control-group">
                  <FocusableSelect
                    label="Page"
                    value={String(currentPage)}
                    onChange={(val) => handlePageChange(Number(val))}
                    options={pageOptions}
                    focusKey="EXPLORE_SELECT_PAGE"
                    onArrowPress={(dir) => {
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      } else if (dir === "right") {
                        if (totalPages > 1 && currentPage > 1) {
                          try {
                            setFocus("EXPLORE_BTN_PREV_MINI");
                            return false;
                          } catch {}
                        } else if (totalPages > 1 && currentPage < totalPages) {
                          try {
                            setFocus("EXPLORE_BTN_NEXT_MINI");
                            return false;
                          } catch {}
                        }
                      } else if (dir === "down") {
                        try {
                          setFocus("EXPLORE_RESULTS_GRID");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  />

                  {totalPages > 1 && (
                    <div className="explore-page-mini-buttons">
                      {currentPage > 1 && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_PREV_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage - 1)}
                          title="Previous Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              try {
                                setFocus("EXPLORE_SELECT_PAGE");
                                return false;
                              } catch {}
                            } else if (dir === "right") {
                              if (currentPage < totalPages) {
                                try {
                                  setFocus("EXPLORE_BTN_NEXT_MINI");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronLeft className="icon-sm" />
                        </FocusableButton>
                      )}

                      {currentPage < totalPages && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_NEXT_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage + 1)}
                          title="Next Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              if (currentPage > 1) {
                                try {
                                  setFocus("EXPLORE_BTN_PREV_MINI");
                                  return false;
                                } catch {}
                              } else {
                                try {
                                  setFocus("EXPLORE_SELECT_PAGE");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronRight className="icon-sm" />
                        </FocusableButton>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Dedicated Native Select Controls for Person Filmography, Favorites, Watchlist & History */}
            {(section === "person" || section === "favorites" || section === "watchlist" || section === "history") && (
              <div className="explore-filters-row">
                {section === "watchlist" && userWatchlists.length > 1 && (
                  <FocusableSelect
                    label="Watchlist"
                    value={selectedWatchlistId}
                    onChange={(val) => {
                      setSelectedWatchlistId(val);
                      updateUrlParams({ watchlistId: val });
                    }}
                    options={watchlistSelectOptions}
                    focusKey="EXPLORE_SELECT_WATCHLIST"
                    onArrowPress={(dir) => {
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      } else if (dir === "right") {
                        try {
                          setFocus("EXPLORE_SELECT_PERSON_TYPE");
                          return false;
                        } catch {}
                      } else if (dir === "down") {
                        try {
                          setFocus("EXPLORE_RESULTS_GRID");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  />
                )}

                <FocusableSelect
                  label="Type"
                  value={selectedPersonCategory}
                  onChange={(val) => {
                    setSelectedPersonCategory(val as any);
                    updateUrlParams({ category: val });
                  }}
                  options={PERSON_TYPE_OPTIONS}
                  focusKey="EXPLORE_SELECT_PERSON_TYPE"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (
                      dir === "left" &&
                      section === "watchlist" &&
                      userWatchlists.length > 1
                    ) {
                      try {
                        setFocus("EXPLORE_SELECT_WATCHLIST");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_YEAR");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <FocusableSelect
                  label="Year"
                  value={selectedYear}
                  onChange={(val) => {
                    setSelectedYear(val);
                    updateUrlParams({ year: val });
                  }}
                  options={PERSON_YEAR_OPTIONS}
                  focusKey="EXPLORE_SELECT_YEAR"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "left") {
                      try {
                        setFocus("EXPLORE_SELECT_PERSON_TYPE");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_SORT");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <FocusableSelect
                  label="Sort"
                  value={selectedSort}
                  onChange={(val) => {
                    setSelectedSort(val);
                    updateUrlParams({ sort: val });
                  }}
                  options={SORT_OPTIONS}
                  focusKey="EXPLORE_SELECT_SORT"
                  onArrowPress={(dir) => {
                    if (dir === "up") {
                      try {
                        setFocus("NAV_BACK");
                        return false;
                      } catch {}
                    } else if (dir === "left") {
                      try {
                        setFocus("EXPLORE_SELECT_YEAR");
                        return false;
                      } catch {}
                    } else if (dir === "right") {
                      try {
                        setFocus("EXPLORE_SELECT_PAGE");
                        return false;
                      } catch {}
                    } else if (dir === "down") {
                      try {
                        setFocus("EXPLORE_RESULTS_GRID");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                />

                <div className="explore-page-control-group">
                  <FocusableSelect
                    label="Page"
                    value={String(currentPage)}
                    onChange={(val) => handlePageChange(Number(val))}
                    options={pageOptions}
                    focusKey="EXPLORE_SELECT_PAGE"
                    onArrowPress={(dir) => {
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      } else if (dir === "left") {
                        try {
                          setFocus("EXPLORE_SELECT_SORT");
                          return false;
                        } catch {}
                      } else if (dir === "right") {
                        if (totalPages > 1 && currentPage > 1) {
                          try {
                            setFocus("EXPLORE_BTN_PREV_MINI");
                            return false;
                          } catch {}
                        } else if (totalPages > 1 && currentPage < totalPages) {
                          try {
                            setFocus("EXPLORE_BTN_NEXT_MINI");
                            return false;
                          } catch {}
                        }
                      } else if (dir === "down") {
                        try {
                          setFocus("EXPLORE_RESULTS_GRID");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  />

                  {totalPages > 1 && (
                    <div className="explore-page-mini-buttons">
                      {currentPage > 1 && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_PREV_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage - 1)}
                          title="Previous Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              try {
                                setFocus("EXPLORE_SELECT_PAGE");
                                return false;
                              } catch {}
                            } else if (dir === "right") {
                              if (currentPage < totalPages) {
                                try {
                                  setFocus("EXPLORE_BTN_NEXT_MINI");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronLeft className="icon-sm" />
                        </FocusableButton>
                      )}

                      {currentPage < totalPages && (
                        <FocusableButton
                          focusKey="EXPLORE_BTN_NEXT_MINI"
                          variant="ghost"
                          className="explore-mini-page-btn"
                          onPress={() => handlePageChange(currentPage + 1)}
                          title="Next Page"
                          onArrowPress={(dir) => {
                            if (dir === "up") {
                              try {
                                setFocus("NAV_BACK");
                                return false;
                              } catch {}
                            } else if (dir === "left") {
                              if (currentPage > 1) {
                                try {
                                  setFocus("EXPLORE_BTN_PREV_MINI");
                                  return false;
                                } catch {}
                              } else {
                                try {
                                  setFocus("EXPLORE_SELECT_PAGE");
                                  return false;
                                } catch {}
                              }
                            } else if (dir === "down") {
                              try {
                                setFocus("EXPLORE_RESULTS_GRID");
                                return false;
                              } catch {}
                            }
                            return true;
                          }}
                        >
                          <ChevronRight className="icon-sm" />
                        </FocusableButton>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="explore-summary-text">
              {loading ? (
                <span>Loading catalog titles...</span>
              ) : (
                <span>
                  Found {items.length} titles (Page {currentPage} of {totalPages})
                  {section === "new"
                    ? ` for ${selectedYear}${selectedMonth !== "all" ? ` / ${MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label}` : ""}`
                    : section === "genre"
                      ? ` in ${activeGenreName}`
                      : section === "person"
                        ? ` by ${personNameParam}`
                        : section === "favorites"
                          ? " from favorited cast & directors"
                          : section === "watchlist"
                            ? " in watchlist"
                            : section === "history"
                              ? " in watch history"
                              : ""}
                </span>
              )}
            </div>
          </div>
        </SafeZone>

        {/* Responsive Catalog Grid */}
        <div
          ref={scrollPaneRef}
          className="search-results-pane explore-results-pane overflow-hidden"
        >
          <SafeZone>
            <CatalogGrid
              items={items}
              loading={loading}
              subtitleFormatter={(item) =>
                section === "person" || section === "favorites"
                  ? mediaCreditSubtitle(item)
                  : mediaExactDate(item) || mediaYear(item)
              }
              keyPrefix="EXPLORE_ITEM"
              focusKey="EXPLORE_RESULTS_GRID"
              onSelectMovie={handleSelectMovie}
              emptyMessage="No titles found matching the selected filters."
            />
          </SafeZone>
        </div>
      </div>
    </FocusContext.Provider>
  );
};
