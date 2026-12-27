import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";
import { setFocus, SpatialNavigation } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableInput } from "../components/primitives/FocusableInput";
import { profileService, normalizePin } from "../services/profileService";
import { getDirectionKey, isBackKey, isEnterKey } from "../utils/tvKeys";
import { useTimedError } from "../hooks/useTimedError";

const DIRECTION_TO_CHAR: Record<string, string> = {
  UP: "1",
  DOWN: "2",
  LEFT: "3",
  RIGHT: "4",
};

export const PinView: React.FC = () => {
  const navigate = useNavigate();
  const params = useParams<{ mode?: string; profileId?: string }>();
  const location = useLocation();

  const pathParts = location.pathname.split("/").filter(Boolean);
  const modeFromPath = pathParts[1];
  const profileIdFromPath = pathParts[2];

  // Mode can come from route params, URL path, or location.state: "verify" | "create" | "change"
  const mode = params.mode || modeFromPath || (location.state as any)?.mode || "verify";
  const profileId = params.profileId || profileIdFromPath || (location.state as any)?.profileId;
  const profileName = (location.state as any)?.name || "User";

  const [stage, setStage] = useState<1 | 2>(1);
  const [pinValue, setPinValue] = useState<string>("");
  const { error, isShaking, triggerError, clearError } = useTimedError(2000);

  const pinValueRef = useRef<string>("");
  pinValueRef.current = pinValue;
  const targetPinRef = useRef<string>("");
  const stageRef = useRef<1 | 2>(1);
  stageRef.current = stage;

  // Autofocus the PIN input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      setFocus("PIN_INPUT");
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  // If verifying a profile that has no password, immediately activate and enter
  useEffect(() => {
    if (mode === "verify" && profileId) {
      const p = profileService.getProfile(profileId);
      if (p && !p.password) {
        profileService.setActiveProfile(p.id);
        try {
          sessionStorage.setItem("civettv_session_profile_active", p.id);
        } catch {}
        navigate("/home", { replace: true });
      }
    }
  }, [mode, profileId, navigate]);

  // Pause spatial navigation while on the PIN route
  useEffect(() => {
    SpatialNavigation.pause();
    return () => {
      SpatialNavigation.resume();
    };
  }, []);

  const handleCancel = useCallback(() => {
    clearError();
    SpatialNavigation.resume();
    // If in stage 2 of multi-stage PIN, step back to stage 1
    if (stageRef.current === 2) {
      stageRef.current = 1;
      setStage(1);
      setPinValue("");
      pinValueRef.current = "";
      return;
    }
    // Otherwise navigate back
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate(mode === "change" ? "/settings/profile" : "/profiles", { replace: true });
    }
  }, [navigate, mode, clearError]);

  const handleSubmit = useCallback(() => {
    const current = pinValueRef.current.trim();
    if (!current) {
      triggerError("Please enter a PIN");
      return;
    }

    const rejectPin = (msg = "Wrong PIN!") => {
      triggerError(msg);
      setPinValue("");
      pinValueRef.current = "";
    };

    if (mode === "verify") {
      const targetId = profileId || profileService.getActiveProfileId();
      const p = profileService.getProfile(targetId);
      const isMatch = p && profileService.verifyPin(targetId, current);

      if (isMatch) {
        clearError();
        profileService.setActiveProfile(targetId);
        try {
          sessionStorage.setItem("civettv_session_profile_active", targetId);
        } catch {}
        SpatialNavigation.resume();
        navigate("/home", { replace: true });
      } else {
        rejectPin("Wrong PIN!");
      }
      return;
    }

    if (mode === "create") {
      if (stageRef.current === 1) {
        targetPinRef.current = current;
        stageRef.current = 2;
        setStage(2);
        setPinValue("");
        pinValueRef.current = "";
        clearError();
        return;
      }

      // Stage 2: Confirm
      if (normalizePin(targetPinRef.current) === normalizePin(current)) {
        clearError();
        profileService.createProfile(profileName, current);
        SpatialNavigation.resume();
        navigate("/profiles", { replace: true });
      } else {
        rejectPin("Wrong PIN!");
      }
      return;
    }

    if (mode === "change") {
      if (stageRef.current === 1) {
        targetPinRef.current = current;
        stageRef.current = 2;
        setStage(2);
        setPinValue("");
        pinValueRef.current = "";
        clearError();
        return;
      }

      // Stage 2: Confirm
      if (normalizePin(targetPinRef.current) === normalizePin(current)) {
        clearError();
        const targetId = profileId || profileService.getActiveProfileId();
        profileService.updatePin(targetId, current);
        SpatialNavigation.resume();
        navigate("/settings/profile", { replace: true });
      } else {
        rejectPin("Wrong PIN!");
      }
      return;
    }
  }, [mode, profileId, profileName, navigate, clearError, triggerError]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const dir = getDirectionKey(e);
      if (dir) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        clearError();
        const char = DIRECTION_TO_CHAR[dir] || "1";
        const next = pinValueRef.current + char;
        pinValueRef.current = next;
        setPinValue(next);
        return;
      }

      if (e.key === "Backspace") {
        clearError();
        if (pinValueRef.current.length > 0) {
          const next = pinValueRef.current.slice(0, -1);
          pinValueRef.current = next;
          setPinValue(next);
        }
        return;
      }

      if (isEnterKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        handleSubmit();
        return;
      }

      if (isBackKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        handleCancel();
        return;
      }

      // Reject all non-numeric character keystrokes
      if (e.key.length === 1 && !/^[0-9]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [handleSubmit, handleCancel, clearError]);

  return (
    <div className="profile-create-page pin-route-page">
      <div className={`profile-create-box pin-route-box ${isShaking ? "pin-shake" : ""}`}>
        <div className="pin-prompt-text">
          {stage === 2 ? "Confirm PIN" : "Enter PIN"}
        </div>
        <FocusableInput
          focusKey="PIN_INPUT"
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          value={pinValue}
          placeholder="Enter PIN"
          onChange={(val) => {
            clearError();
            const numericOnly = val.replace(/\D/g, "");
            setPinValue(numericOnly);
            pinValueRef.current = numericOnly;
          }}
          onEnter={handleSubmit}
          className="profile-create-input-wrapper"
          inputClassName="profile-create-input"
          autoFocus
        />
        {error && (
          <div className="pin-error-text" role="alert">
            {error}
          </div>
        )}

        <div className="profile-create-actions">
          <button
            type="button"
            className="profile-create-btn profile-create-submit"
            onClick={handleSubmit}
            aria-label="Continue"
          >
            Continue
          </button>
          <button
            type="button"
            className="profile-create-btn profile-create-cancel"
            onClick={handleCancel}
            aria-label="Cancel"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};

export default PinView;
