import { useEffect, useRef, useState } from "react";
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { SpatialProvider } from "./navigation/SpatialProvider";
import { Navbar } from "./components/Navbar";
import { HomeView } from "./views/HomeView";
import { DetailsView } from "./views/DetailsView";
import { SearchView } from "./views/SearchView";
import { ExploreView } from "./views/ExploreView";
import { PlayerView } from "./views/PlayerView";
import { SettingsView } from "./views/SettingsView";
import { ProfilesView } from "./views/ProfilesView";
import { CreateProfileView } from "./views/CreateProfileView";
import { PinView } from "./views/PinView";
import { PersonView } from "./views/PersonView";
import { UpdateView } from "./views/UpdateView";
import { nativeBridge } from "./services/nativeBridge";
import { analyticsService } from "./services/analyticsService";
import {
  checkNativeContractMatch,
  fetchLatestRemoteContract,
  getCachedRemoteContract,
  type ReleaseInfo,
} from "./config/nativeContract";

function NavigationBridge() {
  const location = useLocation();
  const navigate = useNavigate();
  const lastNonPlayerPathRef = useRef<string>("/home");

  useEffect(() => {
    if (!location.pathname.includes("/player")) {
      lastNonPlayerPathRef.current = location.pathname;
    }
  }, [location.pathname]);

  // Initialize analytics lifecycle (daily deferred check)
  useEffect(() => {
    analyticsService.init();

    return () => {
      analyticsService.cleanup();
    };
  }, []);

  // Cold launch profile check & default landing redirect
  useEffect(() => {
    let sessionActive = false;
    try {
      sessionActive = Boolean(sessionStorage.getItem("civettv_session_profile_active"));
    } catch {}

    if (
      !sessionActive &&
      !location.pathname.startsWith("/profiles") &&
      !location.pathname.startsWith("/pin") &&
      location.pathname !== "/update"
    ) {
      navigate("/profiles", { replace: true });
    } else if (location.pathname === "/" || location.pathname === "") {
      navigate("/profiles", { replace: true });
    }
  }, [location.pathname, navigate]);

  useEffect(() => {
    (window as any).navigateBack = (): boolean => {
      // 1.4. If on /profiles/create or /profiles/new, go back to /profiles
      if (location.pathname === "/profiles/create" || location.pathname === "/profiles/new") {
        navigate(-1);
        return true;
      }

      // 1.5. If on /profiles, navigate to /home if session was already active, otherwise trigger settings menu
      if (location.pathname === "/profiles") {
        let sessionActive = false;
        try {
          sessionActive = Boolean(sessionStorage.getItem("civettv_session_profile_active"));
        } catch {}
        if (sessionActive) {
          navigate("/home");
          return true;
        }
        nativeBridge.showMenu();
        return false;
      }

      // 1.6. If on /pin, go back
      if (location.pathname.startsWith("/pin")) {
        navigate(-1);
        return true;
      }

      // 2. If in player, return to details
      if (location.pathname.includes("/player")) {
        let detailsPath = location.pathname.replace(/\/player(\/.*)?$/, "");
        if (!detailsPath || detailsPath === "") {
          const parts = location.pathname.split("/");
          const isTv = location.pathname.includes("/tv") || parts[2] === "tv";
          const mediaType = isTv ? "tv" : "movie";
          const id = parts[3] || parts[2];
          detailsPath = `/${mediaType}/${id}`;
        }

        const lastBase = lastNonPlayerPathRef.current.replace(/\/+(servers|watchlist)?\/?$/, "");
        if (lastBase === detailsPath) {
          navigate(-1);
        } else {
          navigate(detailsPath, { replace: true });
        }
        return true;
      }

      // 3. If on update page, trigger settings menu (no previous route)
      if (location.pathname === "/update") {
        nativeBridge.showMenu();
        return false;
      }

      // 4. If at root (/home or /), trigger the settings menu that has reload/exit options
      if (location.pathname === "/home" || location.pathname === "/" || location.pathname === "") {
        nativeBridge.showMenu();
        return false;
      }

      // 5. In browser environment with React Router, if state.idx === 0 (fresh tab landing directly on deep link),
      // navigate(-1) would exit the app or be blocked by browser. Fallback gracefully.
      const historyIdx = window.history.state?.idx;
      if (historyIdx === 0) {
        if (location.pathname.endsWith("/servers")) {
          navigate(location.pathname.replace(/\/servers$/, ""));
        } else if (location.pathname.endsWith("/watchlist")) {
          navigate(location.pathname.replace(/\/watchlist$/, ""));
        } else if (location.pathname.startsWith("/settings/content/")) {
          navigate("/settings/content");
        } else if (location.pathname.startsWith("/settings/") && location.pathname !== "/settings") {
          navigate("/settings");
        } else if (location.pathname === "/explore") {
          const hash = window.location.hash;
          const qIdx = hash.indexOf("?");
          const params = new URLSearchParams(
            qIdx !== -1 ? hash.slice(qIdx) : window.location.search,
          );
          const cat = params.get("category");
          if (cat === "movie") navigate("/movies");
          else if (cat === "tv") navigate("/tv");
          else navigate("/home");
        } else {
          navigate("/home");
        }
        return true;
      }

      // 6. Normal flow: we have history depth, safely navigate(-1) just like default browser back!
      navigate(-1);
      return true;
    };
    (window as any).currentRoute = location.pathname;

    return () => {
      delete (window as any).navigateBack;
      delete (window as any).currentRoute;
    };
  }, [navigate, location.pathname]);

  return null;
}

function DetailsRoute({
  type,
  viewMode,
}: {
  type?: "movie" | "tv";
  viewMode?: "details" | "servers" | "watchlist";
}) {
  const { id } = useParams();
  return <DetailsView key={id} type={type} viewMode={viewMode} />;
}

function DetailsLegacyRoute({
  viewMode,
}: {
  viewMode?: "details" | "servers" | "watchlist";
}) {
  const { id, mediaType } = useParams();
  return <DetailsView key={id} type={mediaType as any} viewMode={viewMode} />;
}

function AppRoutes() {
  const isNative = nativeBridge.isNativePlatform();
  const installedHash = nativeBridge.getContractHash();
  const installedVersionCode = nativeBridge.getAppVersionCode();
  const [remoteRelease, setRemoteRelease] = useState<ReleaseInfo | null>(getCachedRemoteContract());

  useEffect(() => {
    if (isNative) {
      fetchLatestRemoteContract().then((info) => {
        if (info) {
          setRemoteRelease(info);
        }
      });
    }
  }, [isNative]);

  const isContractMatch = remoteRelease
    ? checkNativeContractMatch(
        installedHash,
        isNative,
        remoteRelease.contractHash,
        installedVersionCode,
        remoteRelease.versionCode
      )
    : true;

  if (!isContractMatch) {
    return (
      <div className="app-container">
        <NavigationBridge />
        <UpdateView releaseInfo={remoteRelease || undefined} />
      </div>
    );
  }

  const location = useLocation();
  const isPlayer = location.pathname.includes("/player");
  const isProfiles = location.pathname.startsWith("/profiles");
  const isPin = location.pathname.startsWith("/pin");
  const isUpdate = location.pathname === "/update";

  return (
    <div className="app-container">
      <NavigationBridge />
      {!isPlayer && !isProfiles && !isPin && !isUpdate && <Navbar />}
      <main className="app-main">
        <Routes>
          <Route path="/update" element={<UpdateView releaseInfo={remoteRelease || undefined} />} />
          <Route path="/profiles" element={<ProfilesView />} />
          <Route path="/profiles/create" element={<CreateProfileView />} />
          <Route path="/profiles/new" element={<CreateProfileView />} />
          <Route path="/pin/:mode/:profileId" element={<PinView />} />
          <Route path="/pin/:mode" element={<PinView />} />
          <Route path="/pin" element={<PinView />} />
          <Route path="/" element={<Navigate to="/profiles" replace />} />
          <Route path="/home" element={<HomeView key="all" category="all" />} />
          <Route path="/movies" element={<HomeView key="movie" category="movie" />} />
          <Route path="/movie" element={<HomeView key="movie" category="movie" />} />
          <Route path="/tv" element={<HomeView key="tv" category="tv" />} />
          <Route path="/tv-shows" element={<HomeView key="tv" category="tv" />} />
          <Route path="/search" element={<SearchView />} />
          <Route path="/explore" element={<ExploreView />} />
          <Route path="/person/:id" element={<PersonView />} />
          <Route path="/settings" element={<SettingsView />} />
          <Route path="/settings/:category" element={<SettingsView />} />
          <Route path="/settings/:category/:subpage" element={<SettingsView />} />
          {/* Movie Routes */}
          <Route path="/movie/:id" element={<DetailsRoute type="movie" />} />
          <Route path="/movie/:id/servers" element={<DetailsRoute type="movie" viewMode="servers" />} />
          <Route path="/movie/:id/watchlist" element={<DetailsRoute type="movie" viewMode="watchlist" />} />
          <Route path="/movie/:id/player/:serverName" element={<PlayerView type="movie" />} />
          <Route path="/movie/:id/player" element={<PlayerView type="movie" />} />
          {/* TV Routes */}
          <Route path="/tv/:id" element={<DetailsRoute type="tv" />} />
          <Route path="/tv/:id/:season/:episode" element={<DetailsRoute type="tv" />} />
          <Route path="/tv/:id/:season/:episode/servers" element={<DetailsRoute type="tv" viewMode="servers" />} />
          <Route path="/tv/:id/servers" element={<DetailsRoute type="tv" viewMode="servers" />} />
          <Route path="/tv/:id/:season/:episode/watchlist" element={<DetailsRoute type="tv" viewMode="watchlist" />} />
          <Route path="/tv/:id/watchlist" element={<DetailsRoute type="tv" viewMode="watchlist" />} />
          <Route path="/tv/:id/:season/:episode/player/:serverName" element={<PlayerView type="tv" />} />
          <Route path="/tv/:id/:season/:episode/player" element={<PlayerView type="tv" />} />
          <Route path="/tv/:id/player/:serverName" element={<PlayerView type="tv" />} />
          <Route path="/tv/:id/player" element={<PlayerView type="tv" />} />
          {/* Legacy /details/ & /player/ fallbacks */}
          <Route path="/details/:mediaType/:id" element={<DetailsLegacyRoute />} />
          <Route path="/details/:mediaType/:id/servers" element={<DetailsLegacyRoute viewMode="servers" />} />
          <Route path="/details/:mediaType/:id/watchlist" element={<DetailsLegacyRoute viewMode="watchlist" />} />
          <Route path="/details/:mediaType/:id/:season/:episode" element={<DetailsLegacyRoute />} />
          <Route path="/details/:mediaType/:id/:season/:episode/servers" element={<DetailsLegacyRoute viewMode="servers" />} />
          <Route path="/details/:mediaType/:id/:season/:episode/watchlist" element={<DetailsLegacyRoute viewMode="watchlist" />} />
          <Route path="/details/:mediaType/:id/player/:serverName" element={<PlayerView />} />
          <Route path="/details/:mediaType/:id/player" element={<PlayerView />} />
          <Route path="/details/:mediaType/:id/:season/:episode/player/:serverName" element={<PlayerView />} />
          <Route path="/details/:mediaType/:id/:season/:episode/player" element={<PlayerView />} />
          <Route path="/player/:mediaType/:id" element={<PlayerView />} />
          <Route path="/player/:mediaType/:id/:serverName" element={<PlayerView />} />
          <Route path="/player/tv/:id/:season/:episode/:serverName" element={<PlayerView />} />
        </Routes>
      </main>
    </div>
  );
}

export function App() {
  return (
    <HashRouter>
      <SpatialProvider>
        <AppRoutes />
      </SpatialProvider>
    </HashRouter>
  );
}

export default App;
