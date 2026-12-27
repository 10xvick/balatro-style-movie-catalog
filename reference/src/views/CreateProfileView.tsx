import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { setFocus } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableInput } from "../components/primitives/FocusableInput";
import { isBackKey, isEnterKey } from "../utils/tvKeys";
import { useTimedError } from "../hooks/useTimedError";

export const CreateProfileView: React.FC = () => {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const { isShaking, triggerError } = useTimedError(500);
  const nameRef = useRef("");
  nameRef.current = name;

  // Autofocus the input on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      setFocus("CREATE_PROFILE_INPUT");
    }, 50);
    return () => clearTimeout(timer);
  }, []);

  const handleCancel = useCallback(() => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/profiles", { replace: true });
    }
  }, [navigate]);

  const handleSubmit = useCallback(() => {
    const trimmed = nameRef.current.trim();
    if (!trimmed) {
      triggerError();
      return;
    }
    navigate("/pin/create", { state: { name: trimmed, mode: "create" } });
  }, [navigate, triggerError]);

  // Capture remote Back and Enter via centralized TV keys abstraction
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isBackKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        handleCancel();
        return;
      }

      if (isEnterKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        handleSubmit();
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [handleCancel, handleSubmit]);

  return (
    <div className="profile-create-page">
      <div className={`profile-create-box ${isShaking ? "pin-shake" : ""}`}>
        <div className="pin-prompt-text">Enter Profile Name</div>
        <FocusableInput
          focusKey="CREATE_PROFILE_INPUT"
          value={name}
          placeholder="Enter Profile Name"
          onChange={(val) => setName(val)}
          onEnter={handleSubmit}
          className="profile-create-input-wrapper"
          inputClassName="profile-create-input"
          autoFocus
        />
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

export default CreateProfileView;
