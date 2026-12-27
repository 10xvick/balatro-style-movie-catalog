import React from "react";
import { useFocusable } from "@noriginmedia/norigin-spatial-navigation";
import { Star, Plus } from "lucide-react";
import { useResilientImage } from "../../hooks/useResilientImage";

export type CardVariant = "poster" | "backdrop" | "episode" | "cast";

export interface FocusableCardProps {
  id: string | number;
  title: string;
  subtitle?: string | null;
  imageUrl?: string | null;
  rating?: number;
  badge?: string;
  variant?: CardVariant;
  isMoreCard?: boolean;
  isGenreCard?: boolean;
  active?: boolean;
  onSelect?: () => void;
  className?: string;
  style?: React.CSSProperties;
  focusKey?: string;
  onArrowPress?: (direction: string) => boolean;
  onFocus?: () => void;
}

export const FocusableCard: React.FC<FocusableCardProps> = React.memo(
  ({
    id,
    title,
    subtitle,
    imageUrl,
    rating,
    badge,
    variant = "poster",
    isMoreCard = false,
    isGenreCard = false,
    active = false,
    onSelect,
    className = "",
    style,
    focusKey,
    onArrowPress,
    onFocus,
  }) => {
    const {
      src: currentSrc,
      isLoaded: imgLoaded,
      imgRef,
      handleLoad,
      handleError,
    } = useResilientImage(imageUrl);

    const { ref, focused } = useFocusable({
      focusKey,
      onEnterPress: () => {
        if (onSelect) onSelect();
      },
      onFocus: () => {
        if (onFocus) onFocus();
      },
      onArrowPress: (direction) => {
        if (onArrowPress) {
          return onArrowPress(direction);
        }
        return true;
      },
    });

    return (
      <button
        ref={ref}
        type="button"
        data-card-id={id}
        data-focus-key={focusKey}
        style={style}
        onClick={() => {
          if (onSelect) onSelect();
        }}
        className={`card card-${variant} ${isMoreCard ? "card-more-card" : ""} ${isGenreCard ? "card-genre-card" : ""} ${active ? "card-active" : ""} tv-focus-target ${focused ? "focused" : ""} ${className}`}
      >
        <div className="card-inner">
          {(!imgLoaded || !imageUrl) && (
            <div className="card-skeleton" />
          )}

          {imageUrl ? (
            <img
              ref={imgRef}
              src={currentSrc}
              alt={title}
              loading="lazy"
              decoding="async"
              onLoad={handleLoad}
              onError={handleError}
              className={`card-img ${imgLoaded ? "is-loaded" : ""}`}
            />
          ) : null}

          {isMoreCard && (
            <div className="card-more-overlay">
              <div className="card-more-icon-badge">
                <Plus className="icon-md" />
              </div>
              <span className="card-more-label">EXPLORE</span>
            </div>
          )}

          {isGenreCard && (
            <div className="card-genre-overlay">
              <span className="card-genre-name">{title}</span>
            </div>
          )}

          {badge && !isMoreCard && !isGenreCard && (
            <div className="card-badge">
              {badge}
            </div>
          )}

          {typeof rating === "number" && rating > 0 && !isGenreCard && (
            <div className="card-rating">
              <Star className="icon-star-xs" />
              <span>{rating.toFixed(1)}</span>
            </div>
          )}

          {!isGenreCard && (
            <div className="card-caption">
              <div className="card-title-text">{title}</div>
              {subtitle && <div className="card-subtext">{subtitle}</div>}
            </div>
          )}
        </div>
      </button>
    );
  }
);

FocusableCard.displayName = "FocusableCard";
