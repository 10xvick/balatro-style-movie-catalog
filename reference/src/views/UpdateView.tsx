import React, { useEffect, useState, useCallback } from "react";
import { setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { nativeBridge } from "../services/nativeBridge";
import { LATEST_RELEASE_INFO, type ReleaseInfo } from "../config/nativeContract";

export interface UpdateViewProps {
  releaseInfo?: ReleaseInfo;
}

export const UpdateView: React.FC<UpdateViewProps> = ({ releaseInfo }) => {
  const activeRelease = releaseInfo || LATEST_RELEASE_INFO;
  const [isUpdating, setIsUpdating] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const hasNativeUpdater = typeof (window as any).CivetBridge?.startSelfUpdate === "function";

  const handleStartUpdate = useCallback(() => {
    if (!hasNativeUpdater) {
      setErrorMessage("In-app update is not supported on this build. Please tap Copy URL and open in browser.");
      return;
    }

    setIsUpdating(true);
    setErrorMessage(null);
    setDownloadPercent(0);
    setStatusMessage("Connecting to update server...");

    try {
      nativeBridge.startSelfUpdate(activeRelease.apkDownloadUrl);
    } catch (err: any) {
      setErrorMessage(err?.message || "Failed to start updater. Please use Copy URL.");
      setIsUpdating(false);
    }
  }, [hasNativeUpdater, activeRelease.apkDownloadUrl]);

  const handleCopyUrl = useCallback(() => {
    try {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(activeRelease.apkDownloadUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 3000);
      }
    } catch {}

    try {
      window.open(activeRelease.apkDownloadUrl, "_blank");
    } catch {}
  }, [activeRelease.apkDownloadUrl]);

  useEffect(() => {
    const handleProgress = (e: any) => {
      const { percent, status } = e?.detail || {};
      setIsUpdating(true);
      setErrorMessage(null);
      if (typeof percent === "number") {
        setDownloadPercent(percent);
      }
      if (status) {
        setStatusMessage(status);
      }
    };

    const handleError = (e: any) => {
      const error = e?.detail?.error || "Update download failed.";
      setErrorMessage(error);
      setIsUpdating(false);
    };

    window.addEventListener("civettv:updateProgress", handleProgress);
    window.addEventListener("civettv:updateError", handleError);

    const timer = setTimeout(() => {
      setFocus("UPDATE_NOW_BTN");
    }, 50);

    // Auto-reload if client is running a stale web bundle from WebView disk cache
    fetch(`./index.html?_t=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
    })
      .then((res) => (res.ok ? res.text() : ""))
      .then((html) => {
        if (!html) return;
        const match = html.match(/src=["'](\.\/assets\/index-[^"']+\.js)["']/);
        if (match && match[1]) {
          const currentScript = document.querySelector('script[src*="assets/index-"]')?.getAttribute("src");
          if (currentScript && match[1] !== currentScript) {
            window.location.reload();
          }
        }
      })
      .catch(() => {});

    return () => {
      clearTimeout(timer);
      window.removeEventListener("civettv:updateProgress", handleProgress);
      window.removeEventListener("civettv:updateError", handleError);
    };
  }, []);

  return (
    <div
      className="update-view"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
        width: "100vw",
        backgroundColor: "#000000",
        color: "#ffffff",
        padding: "2rem",
        boxSizing: "border-box",
        textAlign: "center",
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 99999,
        overflowY: "auto",
      }}
    >
      {/* Icon */}
      <div style={{ marginBottom: "1.25rem", opacity: 0.95 }}>
        <svg
          width="56"
          height="56"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#E50914"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      </div>

      <h1
        style={{
          fontSize: "2rem",
          fontWeight: 800,
          margin: "0 0 0.5rem 0",
          letterSpacing: "0.2px",
          color: "#ffffff",
        }}
      >
        Update Required
      </h1>

      <p
        style={{
          fontSize: "1.05rem",
          color: "rgba(255, 255, 255, 0.75)",
          maxWidth: "520px",
          margin: "0 0 1.5rem 0",
          lineHeight: 1.5,
        }}
      >
        A new version of Civet is available. Please update to continue.
      </p>

      {/* Progress & Error indicators */}
      {isUpdating && (
        <div style={{ maxWidth: "400px", width: "100%", marginBottom: "1.5rem" }}>
          <div
            style={{
              height: "8px",
              width: "100%",
              backgroundColor: "#222222",
              borderRadius: "4px",
              overflow: "hidden",
              marginBottom: "8px",
            }}
          >
            <div
              style={{
                height: "100%",
                width: downloadPercent >= 0 ? `${downloadPercent}%` : "100%",
                backgroundColor: "#E50914",
                transition: "width 0.2s ease",
              }}
            />
          </div>
          <div style={{ fontSize: "0.9rem", color: "rgba(255, 255, 255, 0.7)" }}>
            {statusMessage || `Downloading: ${downloadPercent}%`}
          </div>
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            color: "#ff6b6b",
            marginBottom: "1.5rem",
            fontSize: "0.95rem",
            fontWeight: 500,
            maxWidth: "500px",
          }}
        >
          {errorMessage}
        </div>
      )}

      {/* Action Buttons */}
      <div
        style={{
          display: "flex",
          gap: "1rem",
          justifyContent: "center",
          flexWrap: "wrap",
        }}
      >
        <FocusableButton
          focusKey="UPDATE_NOW_BTN"
          autoFocus
          variant="primary"
          onPress={handleStartUpdate}
          disabled={isUpdating}
          style={{
            minWidth: "180px",
            padding: "14px 28px",
            fontSize: "1.05rem",
            fontWeight: 700,
          }}
        >
          {isUpdating ? "Updating..." : "Update Now"}
        </FocusableButton>

        <FocusableButton
          focusKey="UPDATE_COPY_URL_BTN"
          variant="secondary"
          onPress={handleCopyUrl}
          disabled={isUpdating}
          style={{
            minWidth: "160px",
            padding: "14px 24px",
            fontSize: "1rem",
            fontWeight: 600,
          }}
        >
          {copied ? "Copied!" : "Copy URL"}
        </FocusableButton>
      </div>
    </div>
  );
};

export default UpdateView;
