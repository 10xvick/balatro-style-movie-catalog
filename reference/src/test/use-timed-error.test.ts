import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useTimedError } from "../hooks/useTimedError";

describe("useTimedError hook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("initializes with no error and isShaking false", () => {
    const { result } = renderHook(() => useTimedError());
    expect(result.current.error).toBeNull();
    expect(result.current.isShaking).toBe(false);
  });

  it("sets error message and shaking state when triggered, auto-resetting after 2000ms", () => {
    const { result } = renderHook(() => useTimedError(2000));

    act(() => {
      result.current.triggerError("Wrong PIN!");
    });

    expect(result.current.error).toBe("Wrong PIN!");
    expect(result.current.isShaking).toBe(true);

    // Advance halfway
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.error).toBe("Wrong PIN!");
    expect(result.current.isShaking).toBe(true);

    // Advance to end
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isShaking).toBe(false);
  });

  it("clears error immediately when clearError is called", () => {
    const { result } = renderHook(() => useTimedError());

    act(() => {
      result.current.triggerError("Failed");
    });
    expect(result.current.error).toBe("Failed");

    act(() => {
      result.current.clearError();
    });
    expect(result.current.error).toBeNull();
    expect(result.current.isShaking).toBe(false);
  });
});
