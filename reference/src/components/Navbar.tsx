import React, { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Search, Film, Tv, Home, ArrowLeft, Settings } from "lucide-react";
import { setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableButton } from "./primitives/FocusableButton";
import { SafeZone } from "./SafeZone";
import { profileService } from "../services/profileService";

interface NavbarProps {
  currentRoute?: string;
  onNavigate?: (to: string) => void;
  onAnchorClick?: (anchorId: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentRoute: propRoute,
  onNavigate,
}) => {
  const location = useLocation();
  const navigate = useNavigate();

  const currentRoute = propRoute ?? location.pathname;
  const isHome =
    currentRoute === "/home" ||
    currentRoute === "#/home" ||
    currentRoute === "/" ||
    currentRoute === "#/" ||
    currentRoute === "";
  const isMovies =
    currentRoute === "/movies" ||
    currentRoute === "#/movies" ||
    currentRoute === "/movie" ||
    currentRoute === "#/movie";
  const isTv =
    currentRoute === "/tv" ||
    currentRoute === "#/tv" ||
    currentRoute === "/tv-shows" ||
    currentRoute === "#/tv-shows";
  const isSearch =
    currentRoute.startsWith("/search") || currentRoute.startsWith("#/search");
  const isSettings =
    currentRoute.startsWith("/settings") ||
    currentRoute.startsWith("#/settings");
  const isMainCatalog = isHome || isMovies || isTv;

  const [activeProfileName, setActiveProfileName] = useState<string>(() =>
    profileService.getActiveProfile().name,
  );

  useEffect(() => {
    const handleProfileChanged = () => {
      setActiveProfileName(profileService.getActiveProfile().name);
    };
    window.addEventListener("civettv:profileChanged", handleProfileChanged);
    return () => {
      window.removeEventListener("civettv:profileChanged", handleProfileChanged);
    };
  }, []);

  const retainHeaderFocus = (key: string) => {
    try {
      setFocus(key);
    } catch {}
    setTimeout(() => {
      try {
        setFocus(key);
      } catch {}
    }, 20);
    setTimeout(() => {
      try {
        setFocus(key);
      } catch {}
    }, 100);
  };

  const handleHomeClick = () => {
    window.dispatchEvent(new CustomEvent("civettv:headerFocused"));
    if (onNavigate) {
      onNavigate("#/home");
    } else {
      navigate("/home");
    }
    retainHeaderFocus("NAV_HOME");
  };

  const handleMoviesClick = () => {
    window.dispatchEvent(new CustomEvent("civettv:headerFocused"));
    if (onNavigate) {
      onNavigate("#/movies");
    } else {
      navigate("/movies");
    }
    retainHeaderFocus("NAV_MOVIES");
  };

  const handleTvClick = () => {
    window.dispatchEvent(new CustomEvent("civettv:headerFocused"));
    if (onNavigate) {
      onNavigate("#/tv");
    } else {
      navigate("/tv");
    }
    retainHeaderFocus("NAV_TV");
  };

  const handleSearchClick = () => {
    if (onNavigate) {
      onNavigate("#/search");
    } else {
      navigate("/search");
    }
    retainHeaderFocus("NAV_SEARCH");
  };

  const handleProfileClick = () => {
    if (onNavigate) {
      onNavigate("#/settings");
    } else {
      navigate("/settings");
    }
    retainHeaderFocus("NAV_PROFILE");
  };

  const handleBackClick = () => {
    if (
      typeof document !== "undefined" &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    if (typeof (window as any).navigateBack === "function") {
      (window as any).navigateBack();
    } else {
      navigate(-1);
    }
  };

  return (
    <header className="navbar-header">
      <SafeZone>
        <div className={`navbar-inner ${!isMainCatalog ? "has-back" : "is-catalog"}`}>
          {/* Brand Logo & Back Button */}
          <div className={`navbar-left ${!isMainCatalog ? "has-back-btn" : "has-brand"}`}>
            {!isMainCatalog ? (
              <FocusableButton
                variant="tab"
                focusKey="NAV_BACK"
                onPress={handleBackClick}
                icon={<ArrowLeft className="icon-sm" />}
                aria-label="Back"
                title="Back"
              >
                <span className="nav-label-hideable">Back</span>
              </FocusableButton>
            ) : (
              <div
                onClick={handleHomeClick}
                className="navbar-brand-text"
                role="button"
                tabIndex={0}
                aria-label="Civet Home"
              >
                CIVET
              </div>
            )}
          </div>

          {/* Navigation Tabs (Uniform buttons in header) */}
          <nav className="navbar-nav" aria-label="Main Navigation">
            <FocusableButton
              variant="tab"
              focusKey="NAV_HOME"
              active={isHome}
              onPress={handleHomeClick}
              icon={<Home className="icon-sm" />}
              aria-label="Home"
              title="Home"
            >
              <span className="nav-label-hideable">Home</span>
            </FocusableButton>

            <FocusableButton
              variant="tab"
              focusKey="NAV_MOVIES"
              active={isMovies}
              onPress={handleMoviesClick}
              icon={<Film className="icon-sm" />}
              aria-label="Movies"
              title="Movies"
            >
              <span className="nav-label-hideable">Movies</span>
            </FocusableButton>

            <FocusableButton
              variant="tab"
              focusKey="NAV_TV"
              active={isTv}
              onPress={handleTvClick}
              icon={<Tv className="icon-sm" />}
              aria-label="TV Shows"
              title="TV Shows"
            >
              <span className="nav-label-hideable">TV Shows</span>
            </FocusableButton>

            <FocusableButton
              variant="tab"
              focusKey="NAV_SEARCH"
              active={isSearch}
              onPress={handleSearchClick}
              icon={<Search className="icon-sm" />}
              aria-label="Search"
              title="Search"
            >
              <span className="nav-label-hideable">Search</span>
            </FocusableButton>

            <FocusableButton
              variant="tab"
              focusKey="NAV_PROFILE"
              active={isSettings}
              onPress={handleProfileClick}
              icon={<Settings className="icon-sm" />}
              aria-label={`Settings: ${activeProfileName}`}
              title={activeProfileName}
            >
              <span className="nav-label-hideable">{activeProfileName}</span>
            </FocusableButton>
          </nav>
        </div>
      </SafeZone>
    </header>
  );
};
