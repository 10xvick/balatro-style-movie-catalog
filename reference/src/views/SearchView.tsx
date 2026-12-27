import React, { useState, useEffect, useRef } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Search as SearchIcon, X as ClearIcon, Star } from "lucide-react";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import type { Movie } from "../api/tmdb";
import { tmdb, mediaType } from "../api/tmdb";
import { SafeZone } from "../components/SafeZone";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { CatalogGrid } from "../components/primitives/CatalogGrid";
import { historyService } from "../services/historyService";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { isEnterKey, isArrowDown, isArrowUp } from "../utils/tvKeys";
import { nativeBridge } from "../services/nativeBridge";

interface SearchViewProps {
  initialQuery?: string;
  onBack?: () => void;
  onSelectMovie?: (movie: Movie) => void;
}

interface SearchBarProps {
  query: string;
  onChange: (val: string) => void;
  onClear: () => void;
}

const SearchBar: React.FC<SearchBarProps> = ({ query, onChange, onClear }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const { ref: inputFocusRef, focused: inputFocused } = useFocusable({
    focusKey: "SEARCH_INPUT",
    onFocus: () => {
      inputRef.current?.focus();
    },
    onEnterPress: () => {
      inputRef.current?.focus();
    },
    onArrowPress: (direction) => {
      if (direction === "up") {
        inputRef.current?.blur();
        nativeBridge.hideKeyboard();
        setFocus("NAV_SEARCH");
        return false;
      }
      return true;
    },
  });

  useEffect(() => {
    if (inputFocused) {
      inputRef.current?.focus();
    } else {
      inputRef.current?.blur();
    }
  }, [inputFocused]);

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
      try {
        setFocus("SEARCH_INPUT");
      } catch {}
      inputRef.current?.focus();
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (isEnterKey(e)) {
      e.preventDefault();
      inputRef.current?.blur();
      nativeBridge.hideKeyboard();
    } else if (isArrowDown(e)) {
      e.preventDefault();
      inputRef.current?.blur();
      nativeBridge.hideKeyboard();
    } else if (isArrowUp(e)) {
      e.preventDefault();
      inputRef.current?.blur();
      nativeBridge.hideKeyboard();
      setFocus("NAV_SEARCH");
    }
  };

  return (
    <div
      ref={inputFocusRef}
      data-focus-key="SEARCH_INPUT"
      onClick={() => inputRef.current?.focus()}
      className={`search-input-wrapper tv-focus-target ${inputFocused ? "focused" : ""}`}
    >
      <SearchIcon className="search-icon-pos" />
      <input
        ref={inputRef}
        data-focus-key="SEARCH_INPUT"
        type="search"
        enterKeyHint="search"
        value={query}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder="Search movies, TV shows, actors..."
        className="search-input-field"
      />
      {query ? (
        <FocusableButton
          focusKey="SEARCH_CLEAR"
          variant="ghost"
          onPress={onClear}
          icon={<ClearIcon className="icon-xs" />}
        />
      ) : null}
    </div>
  );
};

export const SearchView: React.FC<SearchViewProps> = ({
  initialQuery: propInitialQuery,
  onSelectMovie: propOnSelectMovie,
}) => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const queryFromParams = searchParams.get("q") || "";
  const personIdFromParams = searchParams.get("person_id")
    ? Number(searchParams.get("person_id"))
    : null;

  const [query, setQuery] = useState(propInitialQuery ?? queryFromParams);
  const [personId, setPersonId] = useState<number | null>(personIdFromParams);
  const [results, setResults] = useState<Movie[]>([]);
  const [loading, setLoading] = useState(false);
  const [isFavorited, setIsFavorited] = useState<boolean>(() =>
    personIdFromParams ? favoritePeopleService.isPersonInAnyList(personIdFromParams) : false,
  );

  useEffect(() => {
    if (personId) {
      setIsFavorited(favoritePeopleService.isPersonInAnyList(personId));
    } else {
      setIsFavorited(false);
    }
  }, [personId]);

  useEffect(() => {
    const handleFavUpdate = () => {
      if (personId) {
        setIsFavorited(favoritePeopleService.isPersonInAnyList(personId));
      }
    };
    window.addEventListener("civettv:favoritePeopleUpdated", handleFavUpdate);
    return () =>
      window.removeEventListener("civettv:favoritePeopleUpdated", handleFavUpdate);
  }, [personId]);

  const handleTogglePersonFavorite = () => {
    if (!personId) return;
    const currentlyFav = favoritePeopleService.isPersonInAnyList(personId);
    if (currentlyFav) {
      const lists = favoritePeopleService.getListsContainingPerson(personId);
      for (const lid of lists) {
        favoritePeopleService.removePersonFromList(lid, personId);
      }
      setIsFavorited(false);
    } else {
      favoritePeopleService.addPersonToList("default", {
        id: personId,
        name: query,
        profile_path: searchParams.get("profile_path") || null,
        role: searchParams.get("role") || undefined,
        isDirector: searchParams.get("is_director") === "1",
      });
      setIsFavorited(true);
    }
  };

  useEffect(() => {
    if (propInitialQuery === undefined) {
      const q = searchParams.get("q");
      if (q !== null && q !== undefined) {
        setQuery(q);
      }
      const pid = searchParams.get("person_id");
      setPersonId(pid ? Number(pid) : null);
    }
  }, [searchParams, propInitialQuery]);

  const handleQueryChange = (newQuery: string) => {
    setQuery(newQuery);
    if (personId !== null) {
      setPersonId(null);
    }
  };

  const handleClear = () => {
    setQuery("");
    setPersonId(null);
    setResults([]);
    try {
      setFocus("SEARCH_INPUT");
    } catch {}
  };

  const handleSelectMovie = (m: Movie, explicitKey?: string) => {
    if (propOnSelectMovie) {
      propOnSelectMovie(m);
      return;
    }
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

  const {
    ref: containerRef,
    focusKey: currentFocusKey,
    focusSelf,
  } = useFocusable({
    focusKey: "SEARCH_VIEW",
    preferredChildFocusKey: "SEARCH_INPUT",
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  useEffect(() => {
    const activeEl = document.activeElement;
    const focusedEl = document.querySelector(".focused");
    const currentKey =
      focusedEl?.getAttribute("data-focus-key") ||
      activeEl?.getAttribute("data-focus-key") ||
      (typeof window !== "undefined" && (window as any).getCurrentFocusKey
        ? (window as any).getCurrentFocusKey()
        : null);

    const isHeaderActive =
      currentKey &&
      currentKey.startsWith("NAV_") &&
      currentKey !== "NAV_BACK" &&
      doesFocusableExist(currentKey) &&
      !!document.querySelector(`[data-focus-key="${currentKey}"]`);

    if (isHeaderActive) {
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
      setFocus("SEARCH_INPUT");
    } catch {
      focusSelf();
    }
  }, [focusSelf]);

  useEffect(() => {
    if (!query.trim() && !personId) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    let cancelled = false;

    // Big debounce (850ms) on typing to avoid excessive network requests on TV virtual keyboards.
    // Instant (0ms) when navigating with a direct personId parameter.
    const delay = personId ? 0 : 850;

    const timer = setTimeout(async () => {
      try {
        const list = await tmdb.searchUnified(query.trim(), personId);
        if (!cancelled) {
          setResults(list);
        }
      } catch (err) {
        if (!cancelled) console.error("Search failed:", err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, delay);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, personId]);

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div ref={containerRef} className="search-container">
        <SafeZone>
          <div className="search-controls">
            <div className="search-bar-row">
              <SearchBar
                query={query}
                onChange={handleQueryChange}
                onClear={handleClear}
              />
            </div>

            <div className="search-summary-row">
              {loading ? (
                <span>Searching catalog...</span>
              ) : results.length > 0 ? (
                <span>
                  Found {results.length} title{results.length === 1 ? "" : "s"}{" "}
                  for "{query}"
                </span>
              ) : query ? (
                <span>No titles found for "{query}"</span>
              ) : (
                <span>
                  Type to explore movies, TV series, actors, and directors
                </span>
              )}

              {personId && query && (
                <FocusableButton
                  variant={isFavorited ? "primary" : "secondary"}
                  focusKey="SEARCH_PERSON_FAV"
                  onPress={handleTogglePersonFavorite}
                  icon={<Star className={`icon-sm ${isFavorited ? "fill-current" : ""}`} />}
                  className="settings-small-btn"
                  onArrowPress={(dir) => {
                    if (dir === "down") {
                      if (results.length > 0) {
                        try {
                          setFocus(`SEARCH_ITEM_${results[0].id}`);
                          return false;
                        } catch {}
                      }
                    }
                    if (dir === "up") {
                      try {
                        setFocus("SEARCH_INPUT");
                        return false;
                      } catch {}
                    }
                    return true;
                  }}
                >
                  {isFavorited ? "Remove from Favorites" : "Add to Favorites"}
                </FocusableButton>
              )}
            </div>
          </div>
        </SafeZone>

        {/* Dynamic Responsive Results Grid */}
        <div className="search-results-pane overflow-y-auto">
          <SafeZone>
            <CatalogGrid
              items={results}
              loading={loading}
              focusKey="SEARCH_RESULTS_GRID"
              keyPrefix="SEARCH_ITEM"
              onSelectMovie={handleSelectMovie}
              emptyMessage={query ? `No titles found for "${query}"` : ""}
            />
          </SafeZone>
        </div>
      </div>
    </FocusContext.Provider>
  );
};
