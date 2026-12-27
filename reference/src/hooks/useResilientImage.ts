import { useState, useEffect, useRef, useCallback } from "react";
import {
  calculateBackoffDelay,
  getRetryImageUrl,
  type BackoffOptions,
  DEFAULT_BACKOFF_OPTIONS,
} from "../utils/retry";

// Re-export utility helpers so consumers have a single import option if desired
export { calculateBackoffDelay, getRetryImageUrl };

export interface ResilientImageOptions extends BackoffOptions {
  maxRetries?: number;
}

const DEFAULT_IMAGE_MAX_RETRIES = 3;

/**
 * Enterprise hook for resilient image loading with exponential backoff,
 * jitter, CDN-proxy-to-origin fallback, and cached mount detection.
 */
export function useResilientImage(
  imageUrl?: string | null,
  options?: ResilientImageOptions
) {
  const maxRetries = options?.maxRetries ?? DEFAULT_IMAGE_MAX_RETRIES;
  const baseDelayMs = options?.baseDelayMs ?? DEFAULT_BACKOFF_OPTIONS.baseDelayMs;
  const maxDelayMs = options?.maxDelayMs ?? DEFAULT_BACKOFF_OPTIONS.maxDelayMs;
  const jitterMs = options?.jitterMs ?? DEFAULT_BACKOFF_OPTIONS.jitterMs;

  const [currentSrc, setCurrentSrc] = useState<string>(imageUrl || "");
  const [isLoaded, setIsLoaded] = useState<boolean>(false);
  const [hasError, setHasError] = useState<boolean>(false);

  const retryCountRef = useRef<number>(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  // Reset state when imageUrl prop changes
  useEffect(() => {
    setIsLoaded(false);
    setHasError(false);
    setCurrentSrc(imageUrl || "");
    retryCountRef.current = 0;

    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, [imageUrl]);

  // Handle cached images on mount or src transition
  useEffect(() => {
    if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setIsLoaded(true);
    }
  }, [currentSrc]);

  const handleLoad = useCallback(() => {
    setIsLoaded(true);
    setHasError(false);
  }, []);

  const handleError = useCallback(() => {
    if (retryCountRef.current < maxRetries && currentSrc) {
      const nextRetry = retryCountRef.current + 1;
      retryCountRef.current = nextRetry;

      const delay = calculateBackoffDelay(nextRetry, {
        baseDelayMs,
        maxDelayMs,
        jitterMs,
      });

      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
      }

      retryTimerRef.current = setTimeout(() => {
        const nextSrc = getRetryImageUrl(currentSrc, nextRetry);
        setCurrentSrc(nextSrc);
      }, delay);
    } else {
      setHasError(true);
    }
  }, [currentSrc, maxRetries, baseDelayMs, maxDelayMs, jitterMs]);

  const retry = useCallback(() => {
    retryCountRef.current = 0;
    setHasError(false);
    setIsLoaded(false);
    setCurrentSrc(getRetryImageUrl(currentSrc, 1));
  }, [currentSrc]);

  return {
    src: currentSrc,
    isLoaded,
    hasError,
    retryCount: retryCountRef.current,
    imgRef,
    handleLoad,
    handleError,
    retry,
  };
}
