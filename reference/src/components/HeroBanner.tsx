import React from "react";
import { Star } from "lucide-react";
import type { Movie } from "../api/tmdb";
import { mediaTitle } from "../api/tmdb";
import { FocusableButton } from "./primitives/FocusableButton";
import { SafeZone } from "./SafeZone";

interface HeroBannerProps {
  movie: Movie | null;
  onPlay?: (movie: Movie) => void;
  onDetails: (movie: Movie) => void;
}

export const HeroBanner: React.FC<HeroBannerProps> = ({ movie, onDetails }) => {
  if (!movie) return null;

  const title = mediaTitle(movie);

  return (
    <div className="hero-spotlight select-none">
      {/* Hero Content */}
      <div className="hero-content-wrap">
        <SafeZone>
          <div className="hero-info-box">
            {/* Rating */}
            {movie.vote_average > 0 && (
              <div className="hero-rating-pill">
                <Star className="icon-star-sm" />
                <span>{movie.vote_average.toFixed(1)}</span>
              </div>
            )}

            {/* Title */}
            <h1 className="hero-heading">
              {title}
            </h1>

            {/* Overview */}
            <p className="hero-synopsis">
              {movie.overview}
            </p>

            {/* CTA Button */}
            <div className="hero-actions-row">
              <FocusableButton
                variant="primary"
                focusKey="HERO_DETAILS"
                onPress={() => onDetails(movie)}
              >
                Play
              </FocusableButton>
            </div>
          </div>
        </SafeZone>
      </div>
    </div>
  );
};
