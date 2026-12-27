import React, { useEffect, useState } from "react";
import { useFocusable, setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { isBackKey } from "../utils/tvKeys";

interface OfflineViewProps {
  message?: string;
  onRetry: () => void;
  onBack?: () => void;
}

export const OfflineView: React.FC<OfflineViewProps> = ({ message, onRetry, onBack }) => {
  const [retrying, setRetrying] = useState(false);

  const handleRetry = () => {
    if (retrying) return;
    setRetrying(true);
    onRetry();
    setTimeout(() => {
      setRetrying(false);
    }, 4000);
  };

  const { ref, focused } = useFocusable({
    focusKey: "OFFLINE_VIEW_RETRY_BTN",
    onEnterPress: handleRetry,
  });

  useEffect(() => {
    setFocus("OFFLINE_VIEW_RETRY_BTN");
  }, []);

  useEffect(() => {
    if (!onBack) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isBackKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        onBack();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onBack]);

  return (
    <div className="offline-view">
      <div className="offline-container">
        <div className="offline-icon-wrapper">
          <svg
            width="44"
            height="44"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#E50914"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="offline-icon"
            aria-hidden="true"
          >
            <line x1="1" y1="1" x2="23" y2="23" />
            <path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55" />
            <path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39" />
            <path d="M10.71 5.05A16 16 0 0 1 22.58 9" />
            <path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88" />
            <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
            <line x1="12" y1="20" x2="12.01" y2="20" />
          </svg>
        </div>
        <h1 className="offline-title">Unable to Connect</h1>
        <p className="offline-message">
          {message || "Please check your internet connection and try again."}
        </p>
        <button
          ref={ref}
          type="button"
          onClick={handleRetry}
          data-focus-key="OFFLINE_VIEW_RETRY_BTN"
          className={`offline-retry-btn tv-focus-target ${focused ? "focused" : ""}`}
        >
          {retrying ? "Reconnecting..." : "Retry Connection"}
        </button>
        <div className="offline-status-text">
          {retrying ? "Attempting to reach Civet TV..." : ""}
        </div>
      </div>
    </div>
  );
};
