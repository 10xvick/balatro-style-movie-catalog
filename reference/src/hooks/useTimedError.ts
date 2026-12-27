import { useState, useRef, useCallback, useEffect } from "react";

/**
 * Reusable hook for TV error messaging with visual shake animation and auto-reset timer.
 */
export function useTimedError(durationMs = 2000) {
  const [error, setError] = useState<string | null>(null);
  const [isShaking, setIsShaking] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearError = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setError(null);
    setIsShaking(false);
  }, []);

  const triggerError = useCallback(
    (message?: string) => {
      clearError();
      setIsShaking(true);
      if (message) setError(message);
      timerRef.current = setTimeout(() => {
        setError(null);
        setIsShaking(false);
        timerRef.current = null;
      }, durationMs);
    },
    [clearError, durationMs]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return { error, isShaking, triggerError, clearError };
}
