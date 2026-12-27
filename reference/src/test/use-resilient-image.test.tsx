import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, render, fireEvent } from "@testing-library/react";
import { useResilientImage, getRetryImageUrl } from "../hooks/useResilientImage";
import { ResilientImage } from "../components/primitives/ResilientImage";

describe("useResilientImage Enterprise Hook", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("getRetryImageUrl converts throttled WordPress proxy URL to direct TMDB origin on retry 1", () => {
    const proxyUrl = "https://i0.wp.com/image.tmdb.org/t/p/w342/test_poster.jpg";
    const directUrl = getRetryImageUrl(proxyUrl, 1);
    expect(directUrl).toBe("https://image.tmdb.org/t/p/w342/test_poster.jpg");
  });

  it("getRetryImageUrl appends cache-busting _retry parameter for direct URLs", () => {
    const directUrl = "https://image.tmdb.org/t/p/w342/test_poster.jpg";
    const retriedUrl = getRetryImageUrl(directUrl, 2);
    expect(retriedUrl).toContain("_retry=2_");
  });

  it("initializes with unloaded state and handles initialLoad cleanly", () => {
    const { result } = renderHook(() =>
      useResilientImage("https://image.tmdb.org/t/p/w342/poster.jpg")
    );

    expect(result.current.src).toBe("https://image.tmdb.org/t/p/w342/poster.jpg");
    expect(result.current.isLoaded).toBe(false);
    expect(result.current.hasError).toBe(false);

    act(() => {
      result.current.handleLoad();
    });

    expect(result.current.isLoaded).toBe(true);
    expect(result.current.hasError).toBe(false);
  });

  it("executes exponential backoff and origin fallback across multiple errors", () => {
    const proxyUrl = "https://i0.wp.com/image.tmdb.org/t/p/w342/broken.jpg";
    const { result } = renderHook(() =>
      useResilientImage(proxyUrl, {
        maxRetries: 3,
        baseDelayMs: 500,
        jitterMs: 0,
      })
    );

    // Trigger Error 1 (Attempt 1 -> 2)
    act(() => {
      result.current.handleError();
    });

    // Not yet updated before timer fires
    expect(result.current.src).toBe(proxyUrl);
    expect(result.current.hasError).toBe(false);

    // Fast-forward 500ms
    act(() => {
      vi.advanceTimersByTime(500);
    });

    // Should have transitioned to origin TMDB
    expect(result.current.src).toBe("https://image.tmdb.org/t/p/w342/broken.jpg");

    // Trigger Error 2 (Attempt 2 -> 3, delay = 500 * 2^1 = 1000ms)
    act(() => {
      result.current.handleError();
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(result.current.src).toContain("_retry=2_");

    // Trigger Error 3 (Attempt 3 -> 4, delay = 500 * 2^2 = 2000ms)
    act(() => {
      result.current.handleError();
    });

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(result.current.src).toContain("_retry=3_");

    // Trigger Error 4 (Exceeds maxRetries 3 -> marks hasError)
    act(() => {
      result.current.handleError();
    });

    expect(result.current.hasError).toBe(true);
  });

  it("resets state when imageUrl prop changes", () => {
    const { result, rerender } = renderHook(
      ({ url }) => useResilientImage(url),
      { initialProps: { url: "https://image.tmdb.org/t/p/w342/first.jpg" } }
    );

    act(() => {
      result.current.handleLoad();
    });
    expect(result.current.isLoaded).toBe(true);

    // Rerender with a new URL
    rerender({ url: "https://image.tmdb.org/t/p/w342/second.jpg" });

    expect(result.current.src).toBe("https://image.tmdb.org/t/p/w342/second.jpg");
    expect(result.current.isLoaded).toBe(false);
    expect(result.current.hasError).toBe(false);
  });
});

describe("ResilientImage Declarative Component", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders img element and adds is-loaded class on successful load", () => {
    const { container } = render(
      <ResilientImage
        src="https://image.tmdb.org/t/p/w342/test.jpg"
        alt="Test Movie"
        className="custom-img-class"
      />
    );

    const img = container.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.src).toBe("https://image.tmdb.org/t/p/w342/test.jpg");
    expect(img.className).toContain("custom-img-class");
    expect(img.className).not.toContain("is-loaded");

    fireEvent.load(img);
    expect(img.className).toContain("is-loaded");
  });

  it("retries with origin fallback on load error and updates src", () => {
    const { container } = render(
      <ResilientImage
        src="https://i0.wp.com/image.tmdb.org/t/p/w342/test.jpg"
        alt="Test Movie"
        baseDelayMs={200}
        jitterMs={0}
      />
    );

    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.src).toBe("https://i0.wp.com/image.tmdb.org/t/p/w342/test.jpg");

    // Simulate image error and fast forward backoff timer
    act(() => {
      fireEvent.error(img);
      vi.advanceTimersByTime(300);
    });

    expect(img.src).toBe("https://image.tmdb.org/t/p/w342/test.jpg");
  });

  it("renders fallbackSrc when all retries are exhausted", () => {
    const { container } = render(
      <ResilientImage
        src="https://image.tmdb.org/t/p/w342/broken.jpg"
        fallbackSrc="https://image.tmdb.org/t/p/w342/fallback.jpg"
        alt="Test Movie"
        maxRetries={1}
        baseDelayMs={100}
        jitterMs={0}
      />
    );

    const img = container.querySelector("img") as HTMLImageElement;

    // First error -> triggers retry 1
    fireEvent.error(img);
    act(() => {
      vi.advanceTimersByTime(100);
    });

    // Second error -> exceeds maxRetries 1 -> triggers hasError
    fireEvent.error(img);

    expect(img.src).toBe("https://image.tmdb.org/t/p/w342/fallback.jpg");
  });

  it("renders null if src is empty or undefined", () => {
    const { container } = render(<ResilientImage src="" alt="Empty" />);
    expect(container.querySelector("img")).toBeNull();
  });
});
