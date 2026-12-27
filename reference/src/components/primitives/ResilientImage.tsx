import React from "react";
import { useResilientImage, type ResilientImageOptions } from "../../hooks/useResilientImage";

export interface ResilientImageProps
  extends React.ImgHTMLAttributes<HTMLImageElement>,
    ResilientImageOptions {
  fallbackSrc?: string;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  maxRetries,
  baseDelayMs,
  maxDelayMs,
  jitterMs,
  fallbackSrc,
  className = "",
  onLoad,
  onError,
  ...rest
}) => {
  const {
    src: currentSrc,
    isLoaded,
    hasError,
    imgRef,
    handleLoad,
    handleError,
  } = useResilientImage(src, { maxRetries, baseDelayMs, maxDelayMs, jitterMs });

  const finalSrc = hasError && fallbackSrc ? fallbackSrc : currentSrc;

  if (!finalSrc) return null;

  return (
    <img
      ref={imgRef}
      src={finalSrc}
      className={`${className} ${isLoaded ? "is-loaded" : ""}`.trim()}
      onLoad={(e) => {
        handleLoad();
        onLoad?.(e);
      }}
      onError={(e) => {
        handleError();
        onError?.(e);
      }}
      {...rest}
    />
  );
};
