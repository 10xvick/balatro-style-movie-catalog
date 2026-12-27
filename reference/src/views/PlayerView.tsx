import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import {
  useFocusable,
  FocusContext,
} from "@noriginmedia/norigin-spatial-navigation";
import { getServers, type Server } from "../api/servers";
import { startServerStreamTimeTracking } from "../api/serverMemory";
import { tmdb, mediaTitle, isUnreleasedContent, type MovieDetail } from "../api/tmdb";
import { getAutoplayStrategy } from "../helpers/autoplayStrategies";
import { historyService } from "../services/historyService";
import { backgroundExtractor } from "../services/backgroundExtractor";
import { isAudioUrl, isSubtitleUrl } from "../services/mediaSessionStore";
import { isBackKey } from "../utils/tvKeys";
import { nativeBridge } from "../services/nativeBridge";
import { analyticsService } from "../services/analyticsService";

interface PlayerViewProps {
  id?: number;
  type?: "movie" | "tv";
  season?: number;
  episode?: number;
  serverName?: string;
  serverIndex?: number;
  onBack?: () => void;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  id: propId,
  type: propType,
  season: propSeason,
  episode: propEpisode,
  serverName: propServerName,
  serverIndex = 0,
  onBack,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [detail, setDetail] = useState<MovieDetail | null>(null);
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();

  const id = propId ?? parseInt(params.id || "0", 10);
  const detectedType =
    params.mediaType ||
    (location.pathname.startsWith("/tv") || location.pathname.includes("/tv/")
      ? "tv"
      : "movie");
  const type = (propType ?? detectedType) as "movie" | "tv";
  const rawSeason =
    propSeason !== undefined ? String(propSeason) : params.season;
  const rawEpisode =
    propEpisode !== undefined ? String(propEpisode) : params.episode;
  const season = rawSeason
    ? parseInt(rawSeason.replace(/^s/i, ""), 10) || 1
    : 1;
  const episode = rawEpisode
    ? parseInt(rawEpisode.replace(/^e/i, ""), 10) || 1
    : 1;

  let parsedServerName = propServerName ?? params.serverName;
  if (parsedServerName) {
    try {
      parsedServerName = decodeURIComponent(parsedServerName);
    } catch {
      // keep raw if decoding fails
    }
  }
  const serverName = parsedServerName;

  const handleBack = useCallback(() => {
    if (onBack) {
      onBack();
    } else if (typeof (window as any).navigateBack === "function") {
      (window as any).navigateBack();
    } else {
      navigate(-1);
    }
  }, [onBack, navigate]);

  const { ref: focusRef, focusKey } = useFocusable({
    focusKey: "PLAYER_VIEW",
    isFocusBoundary: true,
    autoRestoreFocus: true,
  });

  const servers: Server[] = getServers(id, type, season, episode);
  const activeServer: Server | undefined = serverName
    ? servers.find((s) => s.name.toLowerCase() === serverName.toLowerCase()) ||
      servers[serverIndex] ||
      servers[0]
    : servers[serverIndex] || servers[0];

  useEffect(() => {
    backgroundExtractor.stop();
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data =
          type === "tv"
            ? await tmdb.tvDetails(id)
            : await tmdb.movieDetails(id);
        if (!cancelled) {
          setDetail(data);
          historyService.addHistory({
            id,
            media_type: type,
            title: mediaTitle(data),
            poster_path: data.poster_path,
            backdrop_path: data.backdrop_path,
            vote_average: data.vote_average,
            release_date: (data as any).release_date,
            first_air_date: (data as any).first_air_date,
            season: type === "tv" ? season : undefined,
            episode: type === "tv" ? episode : undefined,
            serverName: activeServer?.name,
          });
        }
      } catch {
        // Fallback silently if offline/network error
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, type, season, episode, activeServer?.name]);

  useEffect(() => {
    if (!activeServer) return;
    nativeBridge.setCurrentServer(activeServer.name, activeServer.url);
    const strategy = getAutoplayStrategy(activeServer.autoplayStrategy as any);
    const script = strategy.getScript();

    window.dispatchEvent(
      new CustomEvent("civettv:autoplayStrategy", {
        detail: {
          serverName: activeServer.name,
          strategyId: strategy.id,
          script,
        },
      }),
    );

    return () => nativeBridge.setCurrentServer(null, null);
  }, [activeServer]);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const title = detail
    ? mediaTitle(detail)
    : type === "tv"
      ? `TV Show (${id})`
      : `Movie (${id})`;
  const subtext = type === "tv" ? `S${season} E${episode}` : "";
  const fullTitle = `${title}${subtext ? ` (${subtext})` : ""}`;

  useEffect(() => {
    if (fullTitle) {
      document.title = fullTitle;
      (window as any).__currentMediaTitle = fullTitle;
    }
  }, [fullTitle]);

  useEffect(() => {
    if (!activeServer) return;
    const timer = setTimeout(() => {
      iframeRef.current?.focus();
    }, 300);
    return () => clearTimeout(timer);
  }, [activeServer]);

  const [isNativePlaying, setIsNativePlaying] = useState(false);
  const [hasMediaStarted, setHasMediaStarted] = useState(false);
  const hasStartedRef = useRef(false);

  useEffect(() => {
    hasStartedRef.current = false;
    setHasMediaStarted(false);
    if (!activeServer) return;
    const handleMediaGrabbed = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          serverName?: string;
          trackType?: string;
          isBackgroundExtraction?: boolean;
          url?: string;
          headers?: Record<string, string>;
        }>
      ).detail;
      const streamUrl = detail?.url;
      if (
        !hasStartedRef.current &&
        detail?.serverName === activeServer.name &&
        detail.isBackgroundExtraction !== true &&
        detail.trackType !== "audio" &&
        detail.trackType !== "subtitle" &&
        streamUrl &&
        !isAudioUrl(streamUrl) &&
        !isSubtitleUrl(streamUrl)
      ) {
        hasStartedRef.current = true;
        setHasMediaStarted(true);
        if (activeServer.extractable && streamUrl) {
          const bridge = (window as any).CivetBridge;
          const resumeTime = historyService.getResumeTime(
            id,
            type,
            season,
            episode,
          );
          const subtitlesList = backgroundExtractor.getSubtitles();
          const audioTracksList = backgroundExtractor.getAudioTracks();
          if (typeof bridge?.setPlaybackStartPosition === "function") {
            bridge.setPlaybackStartPosition(resumeTime);
          }
          if (typeof bridge?.playStreamWithTracks === "function") {
            if (audioTracksList.length > 0) {
              bridge.playStreamWithTracks(
                streamUrl,
                fullTitle,
                JSON.stringify((detail as any).headers || {}),
                JSON.stringify([]),
                activeServer.name,
                JSON.stringify(subtitlesList),
                resumeTime,
                JSON.stringify(audioTracksList),
              );
            } else if (resumeTime > 0) {
              bridge.playStreamWithTracks(
                streamUrl,
                fullTitle,
                JSON.stringify((detail as any).headers || {}),
                JSON.stringify([]),
                activeServer.name,
                JSON.stringify(subtitlesList),
                resumeTime,
              );
            } else {
              bridge.playStreamWithTracks(
                streamUrl,
                fullTitle,
                JSON.stringify((detail as any).headers || {}),
                JSON.stringify([]),
                activeServer.name,
                JSON.stringify(subtitlesList),
              );
            }
          } else if (typeof bridge?.playStream === "function") {
            if (resumeTime > 0) {
              bridge.playStream(
                streamUrl,
                fullTitle,
                JSON.stringify((detail as any).headers || {}),
                JSON.stringify([]),
                resumeTime,
              );
            } else {
              bridge.playStream(
                streamUrl,
                fullTitle,
                JSON.stringify((detail as any).headers || {}),
                JSON.stringify([]),
              );
            }
          }
        }
      }
    };
    window.addEventListener("civettv:mediaGrabbed", handleMediaGrabbed);
    return () =>
      window.removeEventListener("civettv:mediaGrabbed", handleMediaGrabbed);
  }, [activeServer, fullTitle, id, type, season, episode]);

  useEffect(() => {
    if (isNativePlaying || !hasMediaStarted) return;
    const initialPos = historyService.getPlaybackPosition(
      id,
      type,
      season,
      episode,
    );
    let currentPos = initialPos;
    const interval = window.setInterval(() => {
      currentPos += 1;
      historyService.updateActivePlaybackProgress(currentPos);
    }, 1000);
    return () => {
      window.clearInterval(interval);
      historyService.updateActivePlaybackProgress(currentPos);
    };
  }, [id, type, season, episode, isNativePlaying, hasMediaStarted]);

  useEffect(() => {
    if (!activeServer || isNativePlaying) return;
    if (!hasMediaStarted) return;
    return startServerStreamTimeTracking(activeServer.name);
  }, [activeServer, hasMediaStarted, isNativePlaying]);

  useEffect(() => {
    if (isNativePlaying || !hasMediaStarted) return;
    return analyticsService.startTracking();
  }, [hasMediaStarted, isNativePlaying]);

  useEffect(() => {
    const handleNativeOpened = () => {
      setIsNativePlaying(true);
    };
    const handleNativeClosed = () => {
      setIsNativePlaying(false);
      setHasMediaStarted(false);
    };
    window.addEventListener("civettv:nativePlayerOpened", handleNativeOpened);
    window.addEventListener("civettv:nativePlayerClosed", handleNativeClosed);
    return () => {
      window.removeEventListener(
        "civettv:nativePlayerOpened",
        handleNativeOpened,
      );
      window.removeEventListener(
        "civettv:nativePlayerClosed",
        handleNativeClosed,
      );
    };
  }, []);

  useEffect(() => {
    const handlePlaybackEnded = async () => {
      if (type !== "tv") return;
      try {
        const tvDetail = detail || (await tmdb.tvDetails(id));
        const currentSeasonMeta = tvDetail?.seasons?.find(
          (s) => s.season_number === season
        );
        const totalEpisodes = currentSeasonMeta?.episode_count || 0;

        let nextSeason = season;
        let nextEpisode = episode + 1;

        if (totalEpisodes > 0 && episode >= totalEpisodes) {
          const nextSeasonMeta = tvDetail?.seasons?.find(
            (s) => s.season_number === season + 1 && s.episode_count > 0
          );
          if (nextSeasonMeta) {
            nextSeason = season + 1;
            nextEpisode = 1;
          } else {
            handleBack();
            return;
          }
        }

        try {
          const seasonData = await tmdb.tvSeason(id, nextSeason);
          const nextEpMeta = seasonData?.episodes?.find(
            (e: any) => e.episode_number === nextEpisode
          );
          if (
            nextEpMeta &&
            isUnreleasedContent(tvDetail, "tv", nextEpMeta.air_date)
          ) {
            navigate(`/tv/${id}/s${nextSeason}/e${nextEpisode}`);
            return;
          }
        } catch {}

        const srvParam = serverName ? `/${encodeURIComponent(serverName)}` : "";
        navigate(`/tv/${id}/s${nextSeason}/e${nextEpisode}/player${srvParam}`, {
          replace: true,
        });
      } catch (err) {
        console.error("[PlayerView] AutoNext failed:", err);
      }
    };

    const handleMessage = (e: MessageEvent) => {
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (
          data?.event === "ended" ||
          data?.type === "ended" ||
          data === "ended"
        ) {
          window.dispatchEvent(
            new CustomEvent("civettv:playbackEnded", {
              detail: { serverName: activeServer?.name || serverName },
            })
          );
        }
      } catch {}
    };

    window.addEventListener("civettv:playbackEnded", handlePlaybackEnded);
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("civettv:playbackEnded", handlePlaybackEnded);
      window.removeEventListener("message", handleMessage);
    };
  }, [type, detail, id, season, episode, serverName, navigate, handleBack]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (isBackKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        handleBack();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleBack]);

  return (
    <FocusContext.Provider value={focusKey}>
      <div
        ref={(el) => {
          (focusRef as any).current = el;
          containerRef.current = el;
        }}
        tabIndex={-1}
        className="player-page"
      >
        {/* Subtle header bar */}
        <div className="player-overlay-bar">
          <div className="player-header-row">
            <h2 className="player-title-text">
              {title}{" "}
              {subtext && <span className="player-subtext">({subtext})</span>}
            </h2>
            {activeServer && (
              <div className="player-server-info">
                <span className="player-server-chip">{activeServer.name}</span>
                {activeServer.extractable && (
                  <span className="server-stream-tag">
                    {activeServer.streamType?.toUpperCase() || "DIRECT"}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Video Iframe */}
        <div className="player-iframe-container">
          {!isNativePlaying && activeServer ? (
            <iframe
              ref={iframeRef}
              src={activeServer.url}
              title={fullTitle}
              tabIndex={0}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              allowFullScreen
              className="player-iframe-element"
            />
          ) : isNativePlaying ? (
            <div className="player-empty-state">
              Playing in Native TV Player
            </div>
          ) : (
            <div className="player-empty-state">
              No streaming server available for this title.
            </div>
          )}
        </div>
      </div>
    </FocusContext.Provider>
  );
};
