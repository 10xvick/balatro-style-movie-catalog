import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  useFocusable,
  FocusContext,
  setFocus,
  doesFocusableExist,
} from "@noriginmedia/norigin-spatial-navigation";
import { Plus, Lock } from "lucide-react";
import { profileService, type UserProfile } from "../services/profileService";

interface ProfileCardItemProps {
  profile: UserProfile;
  onSelect: (profile: UserProfile) => void;
}

const ProfileCardItem: React.FC<ProfileCardItemProps> = ({ profile, onSelect }) => {
  const { ref, focused } = useFocusable({
    focusKey: `PROFILE_CARD_${profile.id}`,
    onEnterPress: () => onSelect(profile),
  });

  const initial = (
    profile.name && profile.name.trim().length > 0
      ? profile.name.trim()[0]
      : "U"
  ).toUpperCase();

  return (
    <div
      ref={ref}
      data-focus-key={`PROFILE_CARD_${profile.id}`}
      className={`profile-card ${focused ? "focused" : ""}`}
      tabIndex={0}
      onClick={() => onSelect(profile)}
    >
      <div
        className="profile-avatar-box"
        style={{ backgroundColor: profile.avatarColor || "#E50914" }}
      >
        <span className="profile-avatar-initial">{initial}</span>
        {profile.password && (
          <div className="profile-lock-badge" title="PIN Protected">
            <Lock size={16} />
          </div>
        )}
      </div>
      <div className="profile-name">{profile.name}</div>
    </div>
  );
};

interface AddProfileCardItemProps {
  onSelect: () => void;
}

const AddProfileCardItem: React.FC<AddProfileCardItemProps> = ({ onSelect }) => {
  const { ref, focused } = useFocusable({
    focusKey: "PROFILE_CARD_ADD",
    onEnterPress: onSelect,
  });

  return (
    <div
      ref={ref}
      data-focus-key="PROFILE_CARD_ADD"
      className={`profile-card profile-add-card ${focused ? "focused" : ""}`}
      tabIndex={0}
      onClick={onSelect}
    >
      <div className="profile-avatar-box profile-add-avatar-box">
        <Plus size={44} className="profile-add-icon" />
      </div>
      <div className="profile-name">Add Profile</div>
    </div>
  );
};

export const ProfilesView: React.FC = () => {
  const navigate = useNavigate();
  const [profiles, setProfiles] = useState<UserProfile[]>(() =>
    profileService.getProfiles()
  );

  const activeId = profileService.getActiveProfileId();

  const { ref: containerRef, focusKey } = useFocusable({
    focusKey: "PROFILES_VIEW",
    preferredChildFocusKey: `PROFILE_CARD_${activeId}`,
  });

  useEffect(() => {
    setProfiles(profileService.getProfiles());
  }, []);

  useEffect(() => {
    const targetKey = `PROFILE_CARD_${activeId}`;
    const timer = setTimeout(() => {
      if (doesFocusableExist(targetKey)) {
        setFocus(targetKey);
      } else {
        setFocus("PROFILE_CARD_default");
      }
    }, 50);
    return () => clearTimeout(timer);
  }, [activeId]);

  const activateAndNavigate = useCallback(
    (profileId: string) => {
      profileService.setActiveProfile(profileId);
      try {
        sessionStorage.setItem("civettv_session_profile_active", profileId);
      } catch {}
      navigate("/home");
    },
    [navigate]
  );

  const handleSelectProfile = useCallback(
    (profile: UserProfile) => {
      if (profile.password) {
        navigate(`/pin/verify/${profile.id}`);
      } else {
        activateAndNavigate(profile.id);
      }
    },
    [activateAndNavigate, navigate]
  );

  return (
    <FocusContext.Provider value={focusKey}>
      <div ref={containerRef} className="profiles-view-container">
        <div className="profiles-content">
          <h1 className="profiles-title">Who's watching?</h1>
          <div className="profiles-grid">
            {profiles.map((profile) => (
              <ProfileCardItem
                key={profile.id}
                profile={profile}
                onSelect={handleSelectProfile}
              />
            ))}
            <AddProfileCardItem onSelect={() => navigate("/profiles/create")} />
          </div>
        </div>
      </div>
    </FocusContext.Provider>
  );
};

export default ProfilesView;
