import React, { useState, useEffect, useMemo, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import {
  Star,
  Calendar,
  MapPin,
  Film,
  Loader2,
} from "lucide-react";
import type { Movie, PersonDetail, PersonCredits } from "../api/tmdb";
import { tmdb, mediaType, mediaCreditSubtitle } from "../api/tmdb";
import { SafeZone } from "../components/SafeZone";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { MediaRow } from "../components/MediaRow";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { OfflineView } from "../components/OfflineView";
import { ResilientImage } from "../components/primitives/ResilientImage";
import { isBackKey } from "../utils/tvKeys";

export const PersonView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const personId = Number(id);

  const [person, setPerson] = useState<PersonDetail | null>(null);
  const [credits, setCredits] = useState<PersonCredits | null>(null);
  const [loading, setLoading] = useState(true);
  const [retryCount, setRetryCount] = useState(0);
  const [isFavorited, setIsFavorited] = useState<boolean>(() =>
    personId ? favoritePeopleService.isPersonInAnyList(personId) : false,
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const handleBack = useCallback(() => {
    if (typeof (window as any).navigateBack === "function") {
      (window as any).navigateBack();
    } else {
      navigate(-1);
    }
  }, [navigate]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isBackKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        handleBack();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleBack]);

  useEffect(() => {
    if (!personId) return;
    setIsFavorited(favoritePeopleService.isPersonInAnyList(personId));
    const handleFavUpdated = () => {
      setIsFavorited(favoritePeopleService.isPersonInAnyList(personId));
    };
    window.addEventListener("civettv:favoritePeopleUpdated", handleFavUpdated);
    return () =>
      window.removeEventListener("civettv:favoritePeopleUpdated", handleFavUpdated);
  }, [personId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    Promise.all([
      tmdb.personDetails(personId),
      tmdb.personCredits(personId),
    ])
      .then(([pDetails, pCredits]) => {
        if (cancelled) return;
        setPerson(pDetails);
        setCredits(pCredits);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to load person data:", err);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [personId, retryCount]);

  const {
    ref: containerRef,
    focusKey: currentFocusKey,
    focusSelf,
  } = useFocusable({
    focusKey: `PERSON_VIEW_${personId}`,
    preferredChildFocusKey: "PERSON_FAV_BTN",
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  useEffect(() => {
    if (!loading && person) {
      const activeEl = document.activeElement;
      const focusedEl = document.querySelector(".focused");
      const currentKey =
        focusedEl?.getAttribute("data-focus-key") ||
        activeEl?.getAttribute("data-focus-key");

      if (currentKey && currentKey.startsWith("NAV_")) {
        return;
      }

      if (doesFocusableExist("PERSON_FAV_BTN")) {
        setFocus("PERSON_FAV_BTN");
      } else {
        focusSelf();
      }
    }
  }, [loading, person, focusSelf]);

  const handleToggleFavorite = () => {
    if (!person) return;
    const isFav = favoritePeopleService.isPersonInAnyList(person.id);
    if (isFav) {
      const lists = favoritePeopleService.getListsContainingPerson(person.id);
      for (const lid of lists) {
        favoritePeopleService.removePersonFromList(lid, person.id);
      }
      setIsFavorited(false);
      setToastMessage(`Removed ${person.name} from Favorites`);
    } else {
      favoritePeopleService.addPersonToList("default", {
        id: person.id,
        name: person.name,
        profile_path: person.profile_path,
        isDirector: person.known_for_department === "Directing",
        known_for_department: person.known_for_department,
      });
      setIsFavorited(true);
      setToastMessage(`Added ${person.name} to Favorites`);
    }
    setTimeout(() => setToastMessage(null), 2500);
  };

  const knownForItems = useMemo(() => {
    if (!credits) return [];
    const isDirector = person?.known_for_department === "Directing";
    const directed = (credits.crew || []).filter(
      (c) => c.job === "Director" || c.department === "Directing",
    );
    const keyCrew = (credits.crew || []).filter(
      (c) =>
        c.job === "Director" ||
        c.department === "Directing" ||
        c.department === "Writing" ||
        c.job === "Creator" ||
        c.job === "Producer",
    );
    const all = isDirector
      ? [...directed, ...(credits.cast || []), ...keyCrew]
      : [...(credits.cast || []), ...directed, ...keyCrew];

    const seen = new Set<number>();
    const deduplicated: Movie[] = [];
    for (const item of all) {
      if (!item.id || !item.poster_path || seen.has(item.id)) continue;
      seen.add(item.id);
      deduplicated.push(item);
    }

    // Sort by vote count / popularity to show best known titles first
    return deduplicated.sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0)).slice(0, 18);
  }, [credits, person]);

  if (loading) {
    return (
      <div ref={containerRef} className="center-loading">
        <Loader2 className="loading-spinner spinner" />
        <p className="loading-text">Loading Person Details...</p>
      </div>
    );
  }

  if (!person) {
    return <OfflineView onRetry={() => setRetryCount((c) => c + 1)} onBack={handleBack} />;
  }

  const profileImg = person.profile_path
    ? tmdb.profileUrl(person.profile_path, "h632")
    : null;

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div ref={containerRef} className="details-page overflow-y-auto">
        {/* Fixed Backdrop Profile Background with blur & vignette */}
        <div className="details-backdrop-fixed">
          {profileImg ? (
            <ResilientImage
              src={profileImg}
              alt={person.name}
              className="details-backdrop-img person-backdrop-img"
            />
          ) : (
            <div className="hero-backdrop-empty" />
          )}
          <div className="details-backdrop-vignette" />
        </div>

        {/* Content Info Block */}
        <div className="details-header-section">
          <SafeZone>
            <div className="details-header-flex">
              {/* Profile Poster/Image */}
              {profileImg && (
                <div className="details-poster-box">
                  <ResilientImage
                    src={profileImg}
                    alt={person.name}
                    className="details-poster-img"
                  />
                </div>
              )}

              {/* Person Metadata & Bio */}
              <div className="details-meta-column">
                <div className="details-badges-row">
                  {person.known_for_department && (
                    <span className="hero-rating-pill">
                      <Film className="icon-star-sm" />
                      {person.known_for_department}
                    </span>
                  )}
                  {person.birthday && (
                    <span className="details-meta-item">
                      <Calendar className="details-meta-icon" />
                      {person.birthday}
                      {person.deathday ? ` — ${person.deathday}` : ""}
                    </span>
                  )}
                  {person.place_of_birth && (
                    <span className="details-meta-item">
                      <MapPin className="details-meta-icon" />
                      {person.place_of_birth}
                    </span>
                  )}
                </div>

                <h1 className="details-title-text">{person.name}</h1>

                <p className="details-overview-text">
                  {person.biography || "No biography available for this creator."}
                </p>

                {/* Actions Row: Exclusively Add to Favorites button */}
                <div className="details-actions-row">
                  <FocusableButton
                    variant={isFavorited ? "primary" : "secondary"}
                    focusKey="PERSON_FAV_BTN"
                    onPress={handleToggleFavorite}
                    icon={<Star className={`icon-sm ${isFavorited ? "fill-current" : ""}`} />}
                    className="details-play-btn"
                    onArrowPress={(dir) => {
                      if (dir === "down") {
                        if (knownForItems.length > 0) {
                          try {
                            setFocus(`PERSON_CREDIT_CARD_${knownForItems[0].id}`);
                            return false;
                          } catch {}
                        }
                      }
                      if (dir === "up") {
                        try {
                          setFocus("NAV_BACK");
                          return false;
                        } catch {}
                      }
                      return true;
                    }}
                  >
                    {isFavorited ? "Remove from Favorites" : "Add to Favorites"}
                  </FocusableButton>

                  {toastMessage && (
                    <span className="details-watchlist-feedback">
                      {toastMessage}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </SafeZone>
        </div>

        {/* Rails Section: Known For Titles with "+" Explore All Button */}
        <div className="details-rails-container">
          {knownForItems.length > 0 && (
            <MediaRow
              id="rail-person-known-for"
              title="Known For"
              items={knownForItems.map((item) => ({
                ...item,
                subtitle: mediaCreditSubtitle(item),
              }))}
              focusKey="RAIL_PERSON_KNOWN_FOR"
              keyPrefix="PERSON_CREDIT_CARD"
              onSelect={(item) =>
                navigate(`/${mediaType(item)}/${item.id}`)
              }
              onExplore={() =>
                navigate(
                  `/explore?section=person&personId=${person.id}&personName=${encodeURIComponent(person.name)}`,
                )
              }
              onCardArrowPress={(dir) => {
                if (dir === "up") {
                  try {
                    setFocus("PERSON_FAV_BTN");
                    return false;
                  } catch {}
                }
                return true;
              }}
            />
          )}
        </div>
      </div>
    </FocusContext.Provider>
  );
};
