import React, { useCallback } from "react";
import { FocusableRow } from "./primitives/FocusableRow";
import { FocusableCard } from "./primitives/FocusableCard";
import { tmdb, mediaTitle, mediaYear, mediaCreditSubtitle } from "../api/tmdb";

export interface MediaItem {
  id: string | number;
  title?: string;
  name?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  still_path?: string | null;
  profile_path?: string | null;
  vote_average?: number;
  release_date?: string;
  first_air_date?: string;
  character?: string;
  role?: string;
  job?: string;
  episode_number?: number;
  [key: string]: any;
}

export interface MediaRowProps {
  id?: string;
  title: string;
  items: MediaItem[];
  focusKey: string;
  onSelect: (item: any, focusKey: string) => void;
  onActive?: (el: HTMLElement) => void;
  keyPrefix?: string;
  safeGutter?: boolean;
  onExplore?: () => void;
  onCardArrowPress?: (direction: string, itemFocusKey: string) => boolean | void;
  maxItems?: number;
}

interface MediaCardItemProps {
  item: MediaItem;
  keyPrefix: string;
  onSelect: (item: any, focusKey: string) => void;
  onCardArrowPress?: (direction: string, itemFocusKey: string) => boolean | void;
}

const MediaCardItem = React.memo<MediaCardItemProps>(function MediaCardItem({
  item,
  keyPrefix,
  onSelect,
  onCardArrowPress,
}) {
  const itemTitle = item.name || item.title || mediaTitle(item as any);
  let itemSubtitle = item.subtitle ?? mediaYear(item as any);
  let badge: string | undefined = item.badge;
  let itemFocusKey = `${keyPrefix}_${item.id}`;

  if (item.episode_number !== undefined) {
    itemSubtitle =
      item.subtitle ||
      item.air_date ||
      `Episode ${item.episode_number}`;
    badge =
      item.badge ||
      `EP ${item.episode_number}`;
  } else if (
    item.character !== undefined ||
    item.role !== undefined ||
    item.job !== undefined ||
    item.isDirector
  ) {
    if (item.isDirector) {
      badge = item.badge || "DIRECTOR";
      itemFocusKey = `${keyPrefix}_DIR_${item.id}`;
    } else if (item.job) {
      badge = item.badge || item.job.toUpperCase();
    }
    itemSubtitle = item.subtitle ?? mediaCreditSubtitle(item);
  }

  let imageUrl: string | null = null;
  if (item.poster_path) {
    imageUrl = tmdb.posterUrl(item.poster_path, "w342");
  } else if (item.profile_path) {
    imageUrl = tmdb.profileUrl(item.profile_path, "w185");
  } else if (item.still_path) {
    imageUrl = tmdb.backdropUrl(item.still_path, "w780");
  } else if (item.backdrop_path) {
    imageUrl = tmdb.backdropUrl(item.backdrop_path, "w780");
  }

  const handleSelect = useCallback(() => {
    onSelect(item, itemFocusKey);
  }, [onSelect, item, itemFocusKey]);

  const handleArrowPress = useCallback(
    (dir: string) => {
      if (!onCardArrowPress) return true;
      const handled = onCardArrowPress(dir, itemFocusKey);
      return handled !== undefined ? Boolean(handled) : true;
    },
    [onCardArrowPress, itemFocusKey]
  );

  return (
    <FocusableCard
      id={item.id}
      title={itemTitle}
      subtitle={itemSubtitle}
      rating={item.vote_average}
      badge={badge}
      imageUrl={imageUrl}
      onSelect={handleSelect}
      focusKey={itemFocusKey}
      onArrowPress={onCardArrowPress ? handleArrowPress : undefined}
    />
  );
});

MediaCardItem.displayName = "MediaCardItem";

interface MediaMoreCardProps {
  title: string;
  moreKey: string;
  moreImg: string | null;
  onExplore: () => void;
  onCardArrowPress?: (direction: string, itemFocusKey: string) => boolean | void;
}

const MediaMoreCard = React.memo<MediaMoreCardProps>(function MediaMoreCard({
  title,
  moreKey,
  moreImg,
  onExplore,
  onCardArrowPress,
}) {
  const handleArrowPress = useCallback(
    (dir: string) => {
      if (!onCardArrowPress) return true;
      const handled = onCardArrowPress(dir, moreKey);
      return handled !== undefined ? Boolean(handled) : true;
    },
    [onCardArrowPress, moreKey]
  );

  return (
    <FocusableCard
      id={moreKey}
      title={`More ${title}`}
      subtitle="Explore All"
      imageUrl={moreImg}
      isMoreCard={true}
      focusKey={moreKey}
      onSelect={onExplore}
      onArrowPress={onCardArrowPress ? handleArrowPress : undefined}
    />
  );
});

MediaMoreCard.displayName = "MediaMoreCard";

export const MediaRow: React.FC<MediaRowProps> = React.memo(function MediaRow({
  id,
  title,
  items,
  focusKey,
  onSelect,
  onActive,
  keyPrefix = "CARD",
  safeGutter = true,
  onExplore,
  onCardArrowPress,
  maxItems,
}) {
  if (!items || items.length === 0) return null;

  const isEpisodeOrSeasonRow = id === "rail-episodes" || id === "rail-seasons";
  const effectiveMax =
    maxItems !== undefined ? maxItems : isEpisodeOrSeasonRow ? 0 : 18;
  const displayItems = effectiveMax > 0 ? items.slice(0, effectiveMax) : items;

  return (
    <FocusableRow
      id={id}
      title={title}
      focusKey={focusKey}
      onActive={onActive}
      safeGutter={safeGutter}
    >
      {displayItems.map((item) => (
        <MediaCardItem
          key={item.id}
          item={item}
          keyPrefix={keyPrefix}
          onSelect={onSelect}
          onCardArrowPress={onCardArrowPress}
        />
      ))}

      {onExplore && displayItems.length > 0 && (() => {
        const lastItem = displayItems[displayItems.length - 1];
        const moreImg = lastItem.poster_path
          ? tmdb.posterUrl(lastItem.poster_path, "w342")
          : lastItem.backdrop_path
            ? tmdb.backdropUrl(lastItem.backdrop_path, "w780")
            : null;
        const moreKey = `${keyPrefix}_MORE`;
        return (
          <MediaMoreCard
            key={moreKey}
            title={title}
            moreKey={moreKey}
            moreImg={moreImg}
            onExplore={onExplore}
            onCardArrowPress={onCardArrowPress}
          />
        );
      })()}
    </FocusableRow>
  );
});

MediaRow.displayName = "MediaRow";
