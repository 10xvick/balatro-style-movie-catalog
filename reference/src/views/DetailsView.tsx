import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  Star,
  Clock,
  Calendar,
  Loader2,
  BookmarkPlus,
  BookmarkCheck,
  Check,
  Plus,
  X,
  Play,
  Server as ServerIcon,
  Trash2,
} from "lucide-react";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import type { MovieDetail, Episode, Movie } from "../api/tmdb";
import {
  tmdb,
  mediaTitle,
  mediaYear,
  mediaExactDate,
  mediaType,
  isUnreleasedContent,
} from "../api/tmdb";
import { watchlistService, type Watchlist } from "../services/watchlistService";
import { favoritePeopleService } from "../services/favoritePeopleService";
import { historyService } from "../services/historyService";
import { nativeBridge } from "../services/nativeBridge";
import { OfflineView } from "../components/OfflineView";
import {
  preferencesService,
  type SitePreferences,
} from "../services/preferencesService";
import {
  backgroundExtractor,
  isSubtitleUrl,
  isAudioUrl,
  type ExtractedStream,
} from "../services/backgroundExtractor";
import type { Server } from "../api/servers";
import { getServers } from "../api/servers";
import {
  getServerStreamTimes,
  sortServersByStreamTime,
} from "../api/serverMemory";
import { SafeZone } from "../components/SafeZone";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { FocusableGrid } from "../components/primitives/FocusableGrid";
import { ResilientImage } from "../components/primitives/ResilientImage";
import { MediaRow } from "../components/MediaRow";

interface DetailsViewProps {
  id?: number;
  type?: "movie" | "tv";
  viewMode?: "details" | "servers" | "watchlist";
  initialSeason?: number;
  initialEpisode?: number;
  onBack?: () => void;
  onPlayServer?: (
    serverName: string,
    season?: number,
    episode?: number,
  ) => void;
  onSelectMovie?: (movie: Movie) => void;
}

export const DetailsView: React.FC<DetailsViewProps> = ({
  id: propId,
  type: propType,
  viewMode: propViewMode,
  initialSeason: propSeason,
  initialEpisode: propEpisode,
  onBack: propOnBack,
  onPlayServer: propOnPlayServer,
  onSelectMovie: propOnSelectMovie,
}) => {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const id = propId ?? parseInt(params.id || "0", 10);
  const detectedType = location.pathname.startsWith("/tv") ? "tv" : "movie";
  const type = (propType ?? params.mediaType ?? detectedType) as "movie" | "tv";
  const rawSeason =
    propSeason !== undefined ? String(propSeason) : params.season;
  const rawEpisode =
    propEpisode !== undefined ? String(propEpisode) : params.episode;
  const lastHistory =
    type === "tv" && !rawSeason
      ? historyService.getHistoryItem(id, "tv")
      : undefined;
  const initialSeason = rawSeason
    ? parseInt(rawSeason.replace(/^s/i, ""), 10) || 1
    : lastHistory?.season || 1;
  const initialEpisode = rawEpisode
    ? parseInt(rawEpisode.replace(/^e/i, ""), 10) || 1
    : lastHistory?.episode || 1;

  const handleBack = useCallback(() => {
    if (propOnBack) {
      propOnBack();
    } else if (typeof (window as any).navigateBack === "function") {
      (window as any).navigateBack();
    } else {
      navigate(-1);
    }
  }, [propOnBack, navigate]);

  const handlePlayServer = (srvName: string, s = 1, e = 1) => {
    const bridge = (window as any).CivetBridge;
    const videoSources = backgroundExtractor.getVideoSources();
    const foundStream = videoSources.find(
      (source) => source.serverName?.toLowerCase() === srvName.toLowerCase(),
    );

    if (foundStream && typeof bridge?.playStreamWithTracks === "function") {
      historyService.addHistory({
        id,
        media_type: type,
        title: detail ? mediaTitle(detail) : title,
        poster_path: detail?.poster_path ?? null,
        backdrop_path: detail?.backdrop_path ?? null,
        vote_average: detail?.vote_average ?? 0,
        release_date: (detail as any)?.release_date,
        first_air_date: (detail as any)?.first_air_date,
        season: type === "tv" ? s : undefined,
        episode: type === "tv" ? e : undefined,
        serverName: foundStream.serverName,
      });

      const fallbackList = videoSources.filter(
        (source) =>
          source.url !== foundStream.url &&
          !isSubtitleUrl(source.url) &&
          !isAudioUrl(source.url),
      );
      const subtitlesList = backgroundExtractor.getSubtitles();
      const audioTracksList = backgroundExtractor.getAudioTracks();
      const resumeTime = historyService.getResumeTime(id, type, s, e);
      if (typeof bridge?.setPlaybackStartPosition === "function") {
        bridge.setPlaybackStartPosition(resumeTime);
      }
      const streamTitle =
        type === "tv"
          ? `${detail ? mediaTitle(detail) : title} - S${s}E${e}`
          : detail
            ? mediaTitle(detail)
            : title;

      if (audioTracksList.length > 0) {
        bridge.playStreamWithTracks(
          foundStream.url,
          streamTitle,
          JSON.stringify(foundStream.headers || {}),
          JSON.stringify(fallbackList),
          foundStream.serverName,
          JSON.stringify(subtitlesList),
          resumeTime,
          JSON.stringify(audioTracksList),
        );
      } else if (resumeTime > 0) {
        bridge.playStreamWithTracks(
          foundStream.url,
          streamTitle,
          JSON.stringify(foundStream.headers || {}),
          JSON.stringify(fallbackList),
          foundStream.serverName,
          JSON.stringify(subtitlesList),
          resumeTime,
        );
      } else {
        bridge.playStreamWithTracks(
          foundStream.url,
          streamTitle,
          JSON.stringify(foundStream.headers || {}),
          JSON.stringify(fallbackList),
          foundStream.serverName,
          JSON.stringify(subtitlesList),
        );
      }
      return;
    }

    backgroundExtractor.stop();
    historyService.addHistory({
      id,
      media_type: type,
      title: detail ? mediaTitle(detail) : title,
      poster_path: detail?.poster_path ?? null,
      backdrop_path: detail?.backdrop_path ?? null,
      vote_average: detail?.vote_average ?? 0,
      release_date: (detail as any)?.release_date,
      first_air_date: (detail as any)?.first_air_date,
      season: type === "tv" ? s : undefined,
      episode: type === "tv" ? e : undefined,
      serverName: srvName,
    });
    if (propOnPlayServer) {
      setShowServersDialog(false);
      if (location.pathname.endsWith("/servers")) {
        navigate(-1);
      }
      propOnPlayServer(srvName, s, e);
      return;
    }
    const enc = encodeURIComponent(srvName);
    const isSubRoute = location.pathname.endsWith("/servers");
    setShowServersDialog(false);
    if (type === "tv") {
      navigate(`/tv/${id}/s${s}/e${e}/player/${enc}`, { replace: isSubRoute });
    } else {
      navigate(`/movie/${id}/player/${enc}`, { replace: isSubRoute });
    }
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
      navigate(`/movie/${m.id}`);
    }
  };

  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [similar, setSimilar] = useState<Movie[]>([]);
  const servers = useMemo<Server[]>(
    () => getServers(id, type, season, episode),
    [id, type, season, episode],
  );
  const [loading, setLoading] = useState(true);

  const [healthVersion, setHealthVersion] = useState(0);
  const [serverStreamTimes, setServerStreamTimes] = useState<
    Record<string, number>
  >(() => getServerStreamTimes());
  const [watchlists, setWatchlists] = useState<Watchlist[]>(() =>
    watchlistService.getWatchlists(),
  );
  const [showWatchlistModal, setShowWatchlistModal] = useState(false);
  const [showServersDialog, setShowServersDialog] = useState(false);
  const isServersRoute = propViewMode === "servers" || location.pathname.endsWith("/servers");
  const isWatchlistRoute = propViewMode === "watchlist" || location.pathname.endsWith("/watchlist");
  const showServersView = showServersDialog || isServersRoute;
  const showWatchlistView = showWatchlistModal || isWatchlistRoute;
  const [watchlistFeedback, setWatchlistFeedback] = useState<string | null>(
    null,
  );

  const [extractionStatus, setExtractionStatus] = useState<
    "loading" | "ready" | "exhausted"
  >("loading");
  const [extractedStream, setExtractedStream] =
    useState<ExtractedStream | null>(null);
  const [videoStreamsCount, setVideoStreamsCount] = useState<number>(() => {
    return backgroundExtractor.getVideoSources().length;
  });

  const isUnreleased = useMemo(() => {
    if (!detail) return false;
    let epAirDate: string | null = null;
    let seasonAirDate: string | null = null;
    if (type === "tv") {
      if (episodes.length > 0) {
        const currentEp = episodes.find((e) => e.episode_number === episode);
        epAirDate = currentEp?.air_date || null;
      }
      const currentSeasonMeta = detail.seasons?.find(
        (s) => s.season_number === season,
      );
      seasonAirDate = currentSeasonMeta?.air_date || null;
    }
    return isUnreleasedContent(detail, type, epAirDate, seasonAirDate);
  }, [detail, type, episodes, episode, season]);

  const isReleased = !isUnreleased;

  const isReleaseDataFetched = useMemo(() => {
    if (!detail || detail.id !== id) return false;
    if (type === "tv") {
      const currentSeasonMeta = detail.seasons?.find(
        (s) => s.season_number === season,
      );
      // If the show or season is already identified as unreleased, release data is fetched
      if (
        isUnreleasedContent(detail, "tv", null, currentSeasonMeta?.air_date)
      ) {
        return true;
      }
      // If episodes for this season are loaded, release data is fetched
      if (episodes.length > 0) {
        return true;
      }
      // While episodes are loading for TV, release data for the episode is pending
      return !episodesLoading;
    }
    return true;
  }, [detail, id, type, episodes, episodesLoading, season]);

  useEffect(() => {
    const handleStreamUpdate = () => {
      setVideoStreamsCount(backgroundExtractor.getVideoSources().length);
    };
    window.addEventListener("civettv:streamReady", handleStreamUpdate);
    window.addEventListener("civettv:trackOptionsUpdated", handleStreamUpdate);
    return () => {
      window.removeEventListener("civettv:streamReady", handleStreamUpdate);
      window.removeEventListener(
        "civettv:trackOptionsUpdated",
        handleStreamUpdate,
      );
    };
  }, []);

  const isDebug = nativeBridge.isDebug();
  const [enableManualServerSelection, setEnableManualServerSelection] =
    useState<boolean>(() =>
      preferencesService.getEnableManualServerSelection(),
    );

  useEffect(() => {
    const onPrefsUpdated = (e: Event) => {
      const prefs = (e as CustomEvent<SitePreferences>).detail;
      if (prefs && prefs.enableManualServerSelection !== undefined) {
        setEnableManualServerSelection(
          Boolean(prefs.enableManualServerSelection),
        );
      }
    };
    window.addEventListener("civettv:preferencesUpdated", onPrefsUpdated);
    return () => {
      window.removeEventListener("civettv:preferencesUpdated", onPrefsUpdated);
    };
  }, []);

  const autoPlayNextRef = useRef(false);
  const targetServerRef = useRef<string | null>(null);
  const autoPlayFallbackTimerRef = useRef<any>(null);
  const detailRef = useRef(detail);
  detailRef.current = detail;
  const seasonRef = useRef(season);
  seasonRef.current = season;
  const episodeRef = useRef(episode);
  episodeRef.current = episode;
  const episodesRef = useRef(episodes);
  episodesRef.current = episodes;

  useEffect(() => {
    setSeason(initialSeason);
    setEpisode(initialEpisode);
  }, [id, initialSeason, initialEpisode]);

  useEffect(() => {
    if (type === "tv" && (!rawSeason || !rawEpisode)) {
      navigate(`/tv/${id}/s${initialSeason}/e${initialEpisode}`, {
        replace: true,
      });
    }
  }, [
    id,
    type,
    rawSeason,
    rawEpisode,
    initialSeason,
    initialEpisode,
    navigate,
  ]);

  const title = detail ? mediaTitle(detail) : "";

  useEffect(() => {
    const handlePlaybackEnded = (e: Event) => {
      if (type !== "tv") return;
      const currentDetail = detailRef.current;
      if (!currentDetail) return;

      const currentSeason = seasonRef.current;
      const currentEpisode = episodeRef.current;
      const currentEpisodes = episodesRef.current;

      const currentSeasonMeta = currentDetail.seasons?.find(
        (s) => s.season_number === currentSeason,
      );
      const totalEpisodes =
        currentSeasonMeta?.episode_count || currentEpisodes.length;

      let nextSeason = currentSeason;
      let nextEpisode = currentEpisode + 1;

      if (totalEpisodes > 0 && currentEpisode >= totalEpisodes) {
        const nextSeasonMeta = currentDetail.seasons?.find(
          (s) => s.season_number === currentSeason + 1 && s.episode_count > 0,
        );
        if (nextSeasonMeta) {
          nextSeason = currentSeason + 1;
          nextEpisode = 1;
        } else {
          return;
        }
      }

      const customEvent = e as CustomEvent<{ serverName?: string }>;
      const endingServer =
        customEvent?.detail?.serverName ||
        historyService.getHistoryItem(id, "tv")?.serverName ||
        null;

      if (autoPlayFallbackTimerRef.current) {
        clearTimeout(autoPlayFallbackTimerRef.current);
        autoPlayFallbackTimerRef.current = null;
      }
      autoPlayNextRef.current = true;
      targetServerRef.current = endingServer;
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      navigate(`/tv/${id}/s${nextSeason}/e${nextEpisode}`, { replace: true });
    };

    window.addEventListener("civettv:playbackEnded", handlePlaybackEnded);
    return () => {
      window.removeEventListener("civettv:playbackEnded", handlePlaybackEnded);
    };
  }, [type, id, navigate]);

  const handleCloseModal = useCallback(() => {
    setShowWatchlistModal(false);
    if (location.pathname.endsWith("/watchlist")) {
      navigate(-1);
    }
    setTimeout(() => {
      try {
        if (doesFocusableExist("DETAILS_WATCHLIST_BTN")) {
          setFocus("DETAILS_WATCHLIST_BTN");
        }
      } catch {}
    }, 50);
  }, [location.pathname, navigate]);

  useEffect(() => {
    const handleWatchlistUpdate = () => {
      setWatchlists(watchlistService.getWatchlists());
    };
    window.addEventListener("civettv:watchlistUpdated", handleWatchlistUpdate);
    return () =>
      window.removeEventListener(
        "civettv:watchlistUpdated",
        handleWatchlistUpdate,
      );
  }, []);

  useEffect(() => {
    const handleStreamTimeUpdate = (event: Event) => {
      setServerStreamTimes(
        (event as CustomEvent<Record<string, number>>).detail ||
          getServerStreamTimes(),
      );
    };
    window.addEventListener(
      "civettv:serverStreamTimeUpdated",
      handleStreamTimeUpdate,
    );
    return () =>
      window.removeEventListener(
        "civettv:serverStreamTimeUpdated",
        handleStreamTimeUpdate,
      );
  }, []);

  const [favPeopleVersion, setFavPeopleVersion] = useState(0);

  useEffect(() => {
    const handleFavUpdated = () => setFavPeopleVersion((v) => v + 1);
    window.addEventListener("civettv:favoritePeopleUpdated", handleFavUpdated);
    return () =>
      window.removeEventListener("civettv:favoritePeopleUpdated", handleFavUpdated);
  }, []);

  const isInAnyWatchlist = watchlistService.isItemInAnyWatchlist(id);

  const [hasHistoryItem, setHasHistoryItem] = useState<boolean>(() => {
    return !!(
      historyService.getHistoryItem(id, type) ||
      historyService.getHistory().some((h) => h.id === id)
    );
  });

  useEffect(() => {
    const checkHistory = () => {
      setHasHistoryItem(
        !!(
          historyService.getHistoryItem(id, type) ||
          historyService.getHistory().some((h) => h.id === id)
        ),
      );
    };
    checkHistory();
    window.addEventListener("civettv:historyUpdated", checkHistory);
    return () => {
      window.removeEventListener("civettv:historyUpdated", checkHistory);
    };
  }, [id, type]);

  const handleRemoveFromHistory = useCallback(() => {
    try {
      if (doesFocusableExist("DETAILS_WATCHLIST_BTN")) {
        setFocus("DETAILS_WATCHLIST_BTN");
      }
    } catch {}
    historyService.removeHistoryItem(id);
    setHasHistoryItem(false);
    setWatchlistFeedback("Removed from watch history");
    setTimeout(() => setWatchlistFeedback(null), 2500);
  }, [id]);

  const handleWatchlistAction = () => {
    const lists = watchlistService.getWatchlists();
    if (lists.length <= 1) {
      const targetId = lists[0]?.id || "default";
      if (watchlistService.isItemInWatchlist(targetId, id)) {
        watchlistService.removeItemFromWatchlist(targetId, id);
        setWatchlistFeedback("Removed from Watchlist");
      } else if (detail) {
        watchlistService.addItemToWatchlist(targetId, detail);
        setWatchlistFeedback("Added to Watchlist");
      }
      setTimeout(() => setWatchlistFeedback(null), 2500);
    } else {
      setShowWatchlistModal(true);
      const basePath = location.pathname.replace(/\/+(servers|watchlist)?\/?$/, "");
      navigate(`${basePath}/watchlist`);
    }
  };

  const handleOpenServersDialog = useCallback(() => {
    setShowServersDialog(true);
    const basePath = location.pathname.replace(/\/+(servers|watchlist)?\/?$/, "");
    navigate(`${basePath}/servers`);
  }, [location.pathname, navigate]);

  useEffect(() => {
    const onHealthUpdated = () => setHealthVersion((v) => v + 1);
    window.addEventListener("civettv:serverHealthUpdated", onHealthUpdated);
    return () => {
      window.removeEventListener("civettv:serverHealthUpdated", onHealthUpdated);
    };
  }, []);

  const directServers = useMemo(() => {
    return sortServersByStreamTime(
      servers.filter((srv) => srv.extractable),
    );
  }, [servers, serverStreamTimes, healthVersion]);

  const embedServers = useMemo(() => {
    return sortServersByStreamTime(
      servers.filter((srv) => !srv.extractable),
    );
  }, [servers, serverStreamTimes, healthVersion]);

  const handleCloseServersDialog = useCallback(() => {
    setShowServersDialog(false);
    if (location.pathname.endsWith("/servers")) {
      navigate(-1);
    }
    setTimeout(() => {
      try {
        if (doesFocusableExist("DETAILS_SERVERS_BTN"))
          setFocus("DETAILS_SERVERS_BTN");
      } catch {}
    }, 50);
  }, [location.pathname, navigate]);

  useEffect(() => {
    if (showServersView) {
      const timer = setTimeout(() => {
        try {
          const firstTarget =
            directServers.length > 0
              ? "SERVER_DIALOG_DIRECT_0"
              : embedServers.length > 0
                ? "SERVER_DIALOG_ALTERNATIVE_0"
                : "SERVER_DIALOG_CLOSE";
          if (doesFocusableExist(firstTarget)) setFocus(firstTarget);
          else if (doesFocusableExist("SERVER_DIALOG_CLOSE"))
            setFocus("SERVER_DIALOG_CLOSE");
        } catch {}
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showServersView, directServers.length, embedServers.length]);

  useEffect(() => {
    if (showWatchlistView) {
      const timer = setTimeout(() => {
        try {
          const firstTarget =
            watchlists.length > 0
              ? `WL_MODAL_TOGGLE_${watchlists[0].id}`
              : "WL_MODAL_CLOSE";
          if (doesFocusableExist(firstTarget)) setFocus(firstTarget);
          else if (doesFocusableExist("WL_MODAL_CLOSE"))
            setFocus("WL_MODAL_CLOSE");
        } catch {}
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [showWatchlistView, watchlists]);

  const directors = useMemo(() => {
    if (!detail) return [];
    if (type === "tv" && detail.created_by && detail.created_by.length > 0) {
      return detail.created_by.map((c) => ({
        id: c.id,
        name: c.name,
        profile_path: (c as any).profile_path || null,
        role: "Creator",
      }));
    }
    const crew = detail.credits?.crew || [];
    const directCrew = crew.filter(
      (c) =>
        c.job === "Director" || (type === "tv" && c.department === "Directing"),
    );
    const seen = new Set<string>();
    return directCrew
      .filter((c) => {
        if (seen.has(c.name)) return false;
        seen.add(c.name);
        return true;
      })
      .map((c) => ({
        id: c.id,
        name: c.name,
        profile_path: c.profile_path || null,
        role: type === "tv" ? "Director" : "Director",
      }));
  }, [detail, type]);

  const castAndCrew = useMemo(() => {
    const list: Array<{
      id: number;
      name: string;
      character?: string;
      role?: string;
      profile_path?: string | null;
      isDirector: boolean;
      badge?: string;
    }> = [];

    // Director / Creator first!
    for (const dir of directors) {
      const isFav = favoritePeopleService.isPersonInAnyList(dir.id);
      list.push({
        id: dir.id,
        name: dir.name,
        role: dir.role,
        profile_path: dir.profile_path,
        isDirector: true,
        badge: isFav ? "★ DIRECTOR" : undefined,
      });
    }

    // Followed by actors
    const seenNames = new Set(directors.map((d) => d.name));
    for (const c of (detail?.credits?.cast || [])
      .filter((c) => c.name && c.profile_path)
      .slice(0, 16)) {
      if (!seenNames.has(c.name)) {
        seenNames.add(c.name);
        const isFav = favoritePeopleService.isPersonInAnyList(c.id);
        list.push({
          id: c.id,
          name: c.name,
          character: c.character || undefined,
          role: c.character || undefined,
          profile_path: c.profile_path,
          isDirector: false,
          badge: isFav ? "★ FAVORITE" : undefined,
        });
      }
    }

    return list;
  }, [detail, directors, favPeopleVersion]);

  const seasonItems = useMemo(() => {
    if (!detail?.seasons) return [];
    return detail.seasons.map((s) => ({
      id: s.id,
      name: s.name || `Season ${s.season_number}`,
      season_number: s.season_number,
      poster_path: s.poster_path || detail.poster_path,
      subtitle: s.episode_count ? `${s.episode_count} Episodes` : undefined,
      badge: season === s.season_number ? "ACTIVE" : undefined,
    }));
  }, [detail?.seasons, detail?.poster_path, season]);

  const {
    ref: containerRef,
    focusKey: currentFocusKey,
    focusSelf,
  } = useFocusable({
    focusKey: "DETAILS_VIEW",
    preferredChildFocusKey: isReleased
      ? "DETAILS_PLAY_BTN"
      : "DETAILS_WATCHLIST_BTN",
    autoRestoreFocus: false,
    saveLastFocusedChild: true,
    trackChildren: true,
  });

  const playExtractedStream = useCallback(
    (stream: ExtractedStream, s = season, e = episode) => {
      if (!stream || isSubtitleUrl(stream.url) || isAudioUrl(stream.url)) {
        return;
      }

      if (type === "tv") {
        navigate(`/tv/${id}/s${s}/e${e}`, { replace: true });
      }

      historyService.addHistory({
        id,
        media_type: type,
        title: detail ? mediaTitle(detail) : title,
        poster_path: detail?.poster_path ?? null,
        backdrop_path: detail?.backdrop_path ?? null,
        vote_average: detail?.vote_average ?? 0,
        release_date: (detail as any)?.release_date,
        first_air_date: (detail as any)?.first_air_date,
        season: type === "tv" ? s : undefined,
        episode: type === "tv" ? e : undefined,
        serverName: stream.serverName,
      });

      const videoSources = backgroundExtractor.getVideoSources();
      const seenServers = new Set<string>();
      if (stream.serverName) {
        seenServers.add(stream.serverName.toLowerCase());
      }

      const fallbackList = videoSources.filter((source) => {
        if (source.url === stream.url) return false;
        if (isSubtitleUrl(source.url) || isAudioUrl(source.url)) return false;
        if (source.serverName) {
          const lower = source.serverName.toLowerCase();
          if (seenServers.has(lower)) return false;
          seenServers.add(lower);
        }
        return true;
      });

      const subtitlesList = backgroundExtractor.getSubtitles();
      const audioTracksList = backgroundExtractor.getAudioTracks();
      const resumeTime = historyService.getResumeTime(id, type, s, e);

      const bridge = (window as any).CivetBridge;
      if (typeof bridge?.setPlaybackStartPosition === "function") {
        bridge.setPlaybackStartPosition(resumeTime);
      }

      const playTitle =
        type === "tv"
          ? `${detail ? mediaTitle(detail) : title} - S${s}E${e}`
          : detail
            ? mediaTitle(detail)
            : title;

      if (typeof bridge?.playStreamWithTracks === "function") {
        if (audioTracksList.length > 0) {
          bridge.playStreamWithTracks(
            stream.url,
            playTitle,
            JSON.stringify(stream.headers || {}),
            JSON.stringify(fallbackList),
            stream.serverName,
            JSON.stringify(subtitlesList),
            resumeTime,
            JSON.stringify(audioTracksList),
          );
        } else if (resumeTime > 0) {
          bridge.playStreamWithTracks(
            stream.url,
            playTitle,
            JSON.stringify(stream.headers || {}),
            JSON.stringify(fallbackList),
            stream.serverName,
            JSON.stringify(subtitlesList),
            resumeTime,
          );
        } else {
          bridge.playStreamWithTracks(
            stream.url,
            playTitle,
            JSON.stringify(stream.headers || {}),
            JSON.stringify(fallbackList),
            stream.serverName,
            JSON.stringify(subtitlesList),
          );
        }
      } else if (typeof bridge?.playStream === "function") {
        if (resumeTime > 0) {
          bridge.playStream(
            stream.url,
            playTitle,
            JSON.stringify(stream.headers || {}),
            JSON.stringify(fallbackList),
            resumeTime,
          );
        } else {
          bridge.playStream(
            stream.url,
            playTitle,
            JSON.stringify(stream.headers || {}),
            JSON.stringify(fallbackList),
          );
        }
      } else {
        const bestServerName =
          stream.serverName ||
          directServers[0]?.name ||
          servers[0]?.name ||
          "Auto";
        handlePlayServer(bestServerName, s, e);
      }
    },
    [
      detail,
      directServers,
      episode,
      handlePlayServer,
      id,
      navigate,
      season,
      servers,
      title,
      type,
    ],
  );

  const handleStreamReady = useCallback(
    (stream: ExtractedStream) => {
      if (
        stream.trackType !== "subtitle" &&
        stream.trackType !== "audio" &&
        !isSubtitleUrl(stream.url)
      ) {
        setExtractedStream((prev) => prev || stream);
        setExtractionStatus("ready");
        setVideoStreamsCount(
          Math.max(1, backgroundExtractor.getVideoSources().length),
        );

        if (autoPlayNextRef.current) {
          const targetServer = targetServerRef.current;
          const streamServer = stream.serverName || stream.sourceServer || "";

          const isTargetMatch =
            !targetServer ||
            (streamServer &&
              (streamServer.trim().toLowerCase() ===
                targetServer.trim().toLowerCase() ||
                streamServer
                  .toLowerCase()
                  .includes(targetServer.toLowerCase()) ||
                targetServer
                  .toLowerCase()
                  .includes(streamServer.toLowerCase())));

          if (isTargetMatch) {
            autoPlayNextRef.current = false;
            targetServerRef.current = null;
            if (autoPlayFallbackTimerRef.current) {
              clearTimeout(autoPlayFallbackTimerRef.current);
              autoPlayFallbackTimerRef.current = null;
            }
            playExtractedStream(stream, seasonRef.current, episodeRef.current);
          } else {
            // A different server finished first. Wait for the target server,
            // using the assigned extraction timeout in settings as fallback.
            if (!autoPlayFallbackTimerRef.current) {
              const assignedTimeoutMs =
                (preferencesService.getPreferences()
                  ?.extractionTimeoutSeconds ?? 60) * 1000;
              autoPlayFallbackTimerRef.current = setTimeout(() => {
                autoPlayFallbackTimerRef.current = null;
                if (autoPlayNextRef.current) {
                  const sources = backgroundExtractor.getVideoSources();
                  const best =
                    sources.find(
                      (s) => !isSubtitleUrl(s.url) && !isAudioUrl(s.url),
                    ) || stream;
                  autoPlayNextRef.current = false;
                  targetServerRef.current = null;
                  playExtractedStream(
                    best,
                    seasonRef.current,
                    episodeRef.current,
                  );
                }
              }, assignedTimeoutMs);
            }
          }
        }
      }
    },
    [playExtractedStream],
  );

  const handlePlayClick = () => {
    let streamToPlay = extractedStream;
    if (
      !streamToPlay ||
      isSubtitleUrl(streamToPlay.url) ||
      isAudioUrl(streamToPlay.url)
    ) {
      const sources = backgroundExtractor.getVideoSources();
      streamToPlay =
        sources.find((s) => !isSubtitleUrl(s.url) && !isAudioUrl(s.url)) ||
        null;
    }
    if (!streamToPlay) return;

    playExtractedStream(streamToPlay, season, episode);
  };

  const handleStreamReadyRef = useRef(handleStreamReady);
  handleStreamReadyRef.current = handleStreamReady;

  useEffect(() => {
    if (!id || id <= 0) return;

    // Strict Gate: Only start extraction once release metadata has been fetched and identified as released
    if (!isReleaseDataFetched) {
      return;
    }

    if (!isReleased) {
      autoPlayNextRef.current = false;
      targetServerRef.current = null;
      if (autoPlayFallbackTimerRef.current) {
        clearTimeout(autoPlayFallbackTimerRef.current);
        autoPlayFallbackTimerRef.current = null;
      }
      backgroundExtractor.stop();
      setExtractionStatus("exhausted");
      setVideoStreamsCount(0);
      return;
    }

    setExtractionStatus("loading");
    setExtractedStream(null);
    setVideoStreamsCount(backgroundExtractor.getVideoSources().length);

    const onExhausted = () => {
      setExtractionStatus((prev) => (prev === "ready" ? "ready" : "exhausted"));
      if (autoPlayNextRef.current) {
        const sources = backgroundExtractor.getVideoSources();
        const best = sources.find(
          (s) => !isSubtitleUrl(s.url) && !isAudioUrl(s.url),
        );
        if (best) {
          autoPlayNextRef.current = false;
          targetServerRef.current = null;
          if (autoPlayFallbackTimerRef.current) {
            clearTimeout(autoPlayFallbackTimerRef.current);
            autoPlayFallbackTimerRef.current = null;
          }
          playExtractedStream(best, seasonRef.current, episodeRef.current);
        }
      }
    };

    if (targetServerRef.current) {
      backgroundExtractor.start(
        id,
        type,
        season,
        episode,
        (stream: ExtractedStream) => {
          handleStreamReadyRef.current(stream);
        },
        onExhausted,
        {
          preferredServer: targetServerRef.current,
        },
      );
    } else {
      backgroundExtractor.start(
        id,
        type,
        season,
        episode,
        (stream: ExtractedStream) => {
          handleStreamReadyRef.current(stream);
        },
        onExhausted,
      );
    }

    return () => {
      if (autoPlayFallbackTimerRef.current) {
        clearTimeout(autoPlayFallbackTimerRef.current);
        autoPlayFallbackTimerRef.current = null;
      }
      backgroundExtractor.stop();
    };
  }, [id, type, season, episode, isReleaseDataFetched, isReleased]);

  const [selectedCountry, setSelectedCountry] = useState<string>(() =>
    preferencesService.getSelectedCountry(),
  );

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
    return () =>
      window.removeEventListener("civettv:countryChanged", handleCountryChanged);
  }, []);

  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setDetail(null);
    setSimilar([]);
    setEpisodes([]);
    setExtractedStream(null);
    setExtractionStatus("loading");

    (async () => {
      try {
        const data =
          type === "tv"
            ? await tmdb.tvDetails(id)
            : await tmdb.movieDetails(id);

        if (cancelled) return;
        setDetail(data);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        console.error("Failed to load details:", e);
        setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, type, retryCount]);

  useEffect(() => {
    if (!detail || detail.id !== id) {
      setSimilar([]);
      return;
    }

    let cancelled = false;
    const genreIds = detail.genres
      ?.map((g) => g.id)
      .filter((gid) => typeof gid === "number");

    (async () => {
      try {
        const sim = await (detail.belongs_to_collection?.id
          ? tmdb.getSimilarMovies(
              id,
              type,
              selectedCountry,
              genreIds,
              detail.belongs_to_collection.id,
            )
          : tmdb.getSimilarMovies(
              id,
              type,
              selectedCountry,
              genreIds,
            ));
        if (!cancelled) {
          setSimilar(sim.results || []);
        }
      } catch (e) {
        if (!cancelled) {
          console.error("Failed to load similar titles:", e);
          setSimilar([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [id, type, selectedCountry, detail]);

  useEffect(() => {
    if (detail) {
      const fullTitle = mediaTitle(detail);
      document.title = fullTitle;
      (window as any).__currentMediaTitle = fullTitle;
    }
  }, [detail]);

  useEffect(() => {
    const handleHeaderFocused = () => {
      if (containerRef.current) {
        containerRef.current.scrollTo({ top: 0, behavior: "smooth" });
      }
    };
    window.addEventListener("civettv:headerFocused", handleHeaderFocused);
    return () =>
      window.removeEventListener("civettv:headerFocused", handleHeaderFocused);
  }, []);

  useEffect(() => {
    if (!loading && detail && servers.length > 0) {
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

      // Check if user has navigated to other elements
      // (like Watchlist, Trailer, or Season episodes, rails, modals)
      const isNavigatedToOtherElements =
        currentKey &&
        currentKey !== "DETAILS_SERVERS_BTN" &&
        currentKey !== "DETAILS_PLAY_BTN" &&
        currentKey !== "NAV_BACK" &&
        doesFocusableExist(currentKey) &&
        !!document.querySelector(`[data-focus-key="${currentKey}"]`);

      if (isNavigatedToOtherElements) {
        return;
      }

      // If Play button was already focused, naturally keep it
      if (currentKey === "DETAILS_PLAY_BTN") {
        return;
      }

      // When extraction finishes and stream is ready, focus Play button (unless user navigated away)
      if (
        isReleased &&
        extractionStatus === "ready" &&
        doesFocusableExist("DETAILS_PLAY_BTN")
      ) {
        setFocus("DETAILS_PLAY_BTN");
        return;
      }

      // Default initial focus when loading / stream not yet ready
      if (isReleased && doesFocusableExist("DETAILS_PLAY_BTN")) {
        setFocus("DETAILS_PLAY_BTN");
      } else if (
        isReleased &&
        isDebug &&
        enableManualServerSelection &&
        doesFocusableExist("DETAILS_SERVERS_BTN")
      ) {
        setFocus("DETAILS_SERVERS_BTN");
      } else if (doesFocusableExist("DETAILS_WATCHLIST_BTN")) {
        setFocus("DETAILS_WATCHLIST_BTN");
      } else {
        focusSelf();
      }
    }
  }, [
    loading,
    detail,
    servers.length,
    extractionStatus,
    focusSelf,
    isReleased,
    enableManualServerSelection,
  ]);

  useEffect(() => {
    if (type !== "tv") {
      setEpisodesLoading(false);
      return;
    }
    let cancelled = false;
    setEpisodesLoading(true);

    tmdb
      .tvSeason(id, season)
      .then((res) => {
        if (cancelled) return;
        setEpisodes(res.episodes || []);
        setEpisodesLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setEpisodesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, type, season]);

  if (loading) {
    return (
      <div ref={containerRef} className="center-loading">
        <Loader2 className="loading-spinner spinner" />
        <p className="loading-text">Loading Title Details...</p>
      </div>
    );
  }

  if (!detail) {
    return <OfflineView onRetry={() => setRetryCount((c) => c + 1)} onBack={handleBack} />;
  }

  const year = mediaYear(detail);
  const exactDate = mediaExactDate(detail);
  const backdrop = tmdb.backdropUrl(detail.backdrop_path, "w1280");
  const poster = tmdb.posterUrl(detail.poster_path, "w500");

  return (
    <FocusContext.Provider value={currentFocusKey}>
      <div ref={containerRef} className="details-page overflow-y-auto">
        {/* Back Button accessible fallback for test harnesses */}
        <button
          type="button"
          onClick={handleBack}
          className="sr-only"
          data-focus-key="DETAILS_BACK"
        >
          Back
        </button>

        {/* Fixed Backdrop Poster Background */}
        <div className="details-backdrop-fixed">
          {backdrop ? (
            <ResilientImage src={backdrop} alt={title} className="details-backdrop-img" />
          ) : (
            <div className="hero-backdrop-empty" />
          )}
          <div className="details-backdrop-vignette" />
        </div>

        {/* Content Info Block (Scrolls naturally over the fixed poster bg) */}
        <div className="details-header-section">
          <SafeZone>
            <div className="details-header-flex">
              {/* Poster Thumbnail */}
              {poster && (
                <div className="details-poster-box">
                  <ResilientImage
                    src={poster}
                    alt={title}
                    className="details-poster-img"
                  />
                </div>
              )}

              {/* Title & Metadata */}
              <div className="details-meta-column">
                <div className="details-badges-row">
                  {detail.vote_average > 0 && (
                    <span className="hero-rating-pill">
                      <Star className="icon-star-sm" />
                      {detail.vote_average.toFixed(1)}
                    </span>
                  )}
                  {exactDate ? (
                    <span className="details-meta-item">
                      <Calendar className="details-meta-icon" />
                      {exactDate}
                    </span>
                  ) : year ? (
                    <span className="details-meta-item">
                      <Calendar className="details-meta-icon" />
                      {year}
                    </span>
                  ) : null}
                  {detail.runtime ? (
                    <span className="details-meta-item">
                      <Clock className="details-meta-icon" />
                      {detail.runtime} min
                    </span>
                  ) : null}
                  {type === "tv" && detail.number_of_seasons && (
                    <span>
                      {detail.number_of_seasons} Season
                      {detail.number_of_seasons > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                <h1 className="details-title-text">{title}</h1>

                {detail.tagline && (
                  <p className="details-tagline">{detail.tagline}</p>
                )}

                <p className="details-overview-text">{detail.overview}</p>

                {/* Genres */}
                {detail.genres && detail.genres.length > 0 && (
                  <div className="details-genres-list">
                    {detail.genres.map((g) => (
                      <span key={g.id} className="genre-chip">
                        {g.name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Director / Creator info */}
                {directors.length > 0 && (
                  <div className="details-director-row">
                    <span className="details-director-label">
                      {type === "tv" ? "Created by:" : "Directed by:"}
                    </span>
                    <span className="details-director-names">
                      {directors.map((dir, idx) => {
                        const isFav = favoritePeopleService.isPersonInAnyList(dir.id);
                        return (
                          <span
                            key={dir.id || dir.name}
                            onClick={() => navigate(`/person/${dir.id}`)}
                            className="details-director-name-item"
                          >
                            {isFav ? `★ ${dir.name}` : dir.name}
                            {idx < directors.length - 1 ? ", " : ""}
                          </span>
                        );
                      })}
                    </span>
                  </div>
                )}

                {/* Selected Episode indicator for TV shows */}
                {type === "tv" && (
                  <div
                    className="details-selected-episode-banner"
                    data-testid="selected-episode-banner"
                  >
                    <span className="selected-episode-label">Selected: </span>
                    <span className="selected-episode-value">
                      Season {season}, Episode {episode}
                      {episodes.find((e) => e.episode_number === episode)?.name
                        ? ` — "${episodes.find((e) => e.episode_number === episode)?.name}"`
                        : ""}
                    </span>
                  </div>
                )}

                {/* Actions Row: Play & Watchlist Buttons */}
                <div className="details-actions-row">
                  {isReleased && (
                    <FocusableButton
                      variant="primary"
                      focusKey="DETAILS_PLAY_BTN"
                      focusableWhenDisabled={true}
                      disabled={!videoStreamsCount}
                      badge={
                        videoStreamsCount > 0 ? videoStreamsCount : undefined
                      }
                      className="details-play-btn"
                      icon={
                        videoStreamsCount ? (
                          <Play className="icon-sm fill-current" />
                        ) : extractionStatus === "loading" ? (
                          <Loader2 className="loading-spinner spinner icon-sm mr-2" />
                        ) : undefined
                      }
                      onPress={handlePlayClick}
                    >
                      <span>
                        {videoStreamsCount
                          ? "Play"
                          : extractionStatus === "loading"
                            ? "Loading"
                            : "No Stream"}
                      </span>
                    </FocusableButton>
                  )}

                  <FocusableButton
                    variant={isInAnyWatchlist ? "secondary" : "primary"}
                    focusKey="DETAILS_WATCHLIST_BTN"
                    icon={
                      isInAnyWatchlist ? (
                        <BookmarkCheck className="icon-sm" />
                      ) : (
                        <BookmarkPlus className="icon-sm" />
                      )
                    }
                    onPress={handleWatchlistAction}
                  >
                    <span>
                      {isInAnyWatchlist ? "In Watchlist" : "Add to Watchlist"}
                    </span>
                  </FocusableButton>

                  {hasHistoryItem && (
                    <FocusableButton
                      variant="secondary"
                      focusKey="DETAILS_REMOVE_HISTORY_BTN"
                      icon={<Trash2 className="icon-sm" />}
                      onPress={handleRemoveFromHistory}
                    >
                      <span>Remove from History</span>
                    </FocusableButton>
                  )}
                  {isReleased && isDebug && enableManualServerSelection && (
                    <FocusableButton
                      variant="secondary"
                      focusKey="DETAILS_SERVERS_BTN"
                      icon={<ServerIcon className="icon-sm" />}
                      onPress={handleOpenServersDialog}
                    >
                      Servers
                    </FocusableButton>
                  )}
                  {watchlistFeedback && (
                    <span className="details-watchlist-feedback">
                      {watchlistFeedback}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </SafeZone>
        </div>

        <div className="details-rails-container">
          {/* TV Seasons Rail */}
          {type === "tv" && seasonItems.length > 0 && (
            <MediaRow
              id="rail-seasons"
              title="Seasons"
              items={seasonItems}
              focusKey="RAIL_SEASONS"
              keyPrefix="SEASON_CARD"
              onSelect={(s) => {
                setSeason(s.season_number);
                setEpisode(1);
                navigate(`/tv/${id}/s${s.season_number}/e1`, { replace: true });
              }}
            />
          )}

          {/* TV Episodes Rail */}
          {type === "tv" && episodes.length > 0 && (
            <MediaRow
              id="rail-episodes"
              title={`Season ${season} Episodes`}
              items={episodes}
              focusKey="RAIL_EPISODES"
              keyPrefix="EPISODE_CARD"
              onSelect={(ep) => {
                setEpisode(ep.episode_number);
                navigate(`/tv/${id}/s${season}/e${ep.episode_number}`, {
                  replace: true,
                });
              }}
            />
          )}

          {/* Cast & Crew Rail */}
          {castAndCrew.length > 0 && (
            <MediaRow
              id="rail-cast"
              title="Cast & Crew"
              items={castAndCrew}
              focusKey="RAIL_CAST"
              keyPrefix="CAST_CARD"
              onSelect={(person) => navigate(`/person/${person.id}`)}
            />
          )}

          {/* Similar Movies Rail */}
          {similar.length > 0 && (
            <MediaRow
              id="rail-similar"
              title="More Like This"
              items={similar}
              focusKey="RAIL_SIMILAR"
              keyPrefix="SIMILAR_CARD"
              onSelect={handleSelectMovie}
            />
          )}
        </div>

        {/* Watchlist Selection Drill-Down View (SPA Route) */}
        {showWatchlistView && (
          <div
            className="watchlist-view-page modal-backdrop"
            role="dialog"
            aria-label="SELECT WATCHLIST"
          >
            <div
              className="watchlist-modal-card watchlist-page-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="watchlist-modal-header">
                <h3 className="watchlist-modal-title">SELECT WATCHLIST</h3>
                <FocusableButton
                  variant="ghost"
                  focusKey="WL_MODAL_CLOSE"
                  icon={<X className="icon-sm" />}
                  onPress={handleCloseModal}
                >
                  Close
                </FocusableButton>
              </div>
              <div className="watchlist-modal-list">
                {watchlists.map((wl) => {
                  const inThis = watchlistService.isItemInWatchlist(wl.id, id);
                  return (
                    <div key={wl.id} className="watchlist-modal-row">
                      <span className="watchlist-modal-row-name">
                        {wl.name}
                      </span>
                      <FocusableButton
                        variant={inThis ? "secondary" : "primary"}
                        focusKey={`WL_MODAL_TOGGLE_${wl.id}`}
                        icon={
                          inThis ? (
                            <Check className="icon-sm" />
                          ) : (
                            <Plus className="icon-sm" />
                          )
                        }
                        onPress={() => {
                          if (inThis) {
                            watchlistService.removeItemFromWatchlist(wl.id, id);
                          } else if (detail) {
                            watchlistService.addItemToWatchlist(wl.id, detail);
                          }
                          setWatchlists(watchlistService.getWatchlists());
                        }}
                      >
                        {inThis ? "Added" : "Add"}
                      </FocusableButton>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Servers Selection Drill-Down View (SPA Route) */}
        {showServersView && (
          <div
            className="servers-view-page modal-backdrop"
            role="dialog"
            aria-label="SERVERS"
            aria-labelledby="servers-dialog-title"
          >
            <div
              className="watchlist-modal-card servers-modal-card servers-page-card"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="watchlist-modal-header">
                <h2 id="servers-dialog-title" className="watchlist-modal-title">
                  SERVERS
                </h2>
                {type === "tv" && (
                  <span className="servers-subheading">
                    S{season} E{episode}
                  </span>
                )}
                <FocusableButton
                  variant="ghost"
                  focusKey="SERVER_DIALOG_CLOSE"
                  icon={<X className="icon-sm" />}
                  onPress={handleCloseServersDialog}
                >
                  Close
                </FocusableButton>
              </div>
              <div className="servers-dialog-groups overflow-y-auto">
                <section
                  className="servers-dialog-group"
                  aria-labelledby="direct-server-heading"
                >
                  <div className="servers-dialog-heading">
                    <h3 id="direct-server-heading">Direct Streams</h3>
                    <span className="servers-dialog-count">
                      {directServers.length}
                    </span>
                  </div>
                  <FocusableGrid
                    focusKey="MODAL_SERVERS_DIRECT_GRID"
                    className="servers-dialog-grid"
                  >
                    {directServers.map((srv, index) => (
                      <FocusableButton
                        key={srv.name}
                        variant="server"
                        focusKey={`SERVER_DIALOG_DIRECT_${index}`}
                        onPress={() => {
                          handlePlayServer(srv.name, season, episode);
                        }}
                      >
                        <span className="server-name">{srv.name}</span>
                        {srv.streamType && (
                          <span className="server-stream-tag">
                            {srv.streamType}
                          </span>
                        )}
                      </FocusableButton>
                    ))}
                  </FocusableGrid>
                </section>
                <section
                  className="servers-dialog-group"
                  aria-labelledby="alternative-server-heading"
                >
                  <div className="servers-dialog-heading">
                    <h3 id="alternative-server-heading">Alternative Streams</h3>
                    <span className="servers-dialog-count">
                      {embedServers.length}
                    </span>
                  </div>
                  <FocusableGrid
                    focusKey="MODAL_SERVERS_ALTERNATIVE_GRID"
                    className="servers-dialog-grid"
                  >
                    {embedServers.map((srv, index) => (
                      <FocusableButton
                        key={srv.name}
                        variant="server"
                        focusKey={`SERVER_DIALOG_ALTERNATIVE_${index}`}
                        onPress={() => {
                          handlePlayServer(srv.name, season, episode);
                        }}
                      >
                        <span className="server-name">{srv.name}</span>
                      </FocusableButton>
                    ))}
                  </FocusableGrid>
                </section>
              </div>
            </div>
          </div>
        )}
      </div>
    </FocusContext.Provider>
  );
};
