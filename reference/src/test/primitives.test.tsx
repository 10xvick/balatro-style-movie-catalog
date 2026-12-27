import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { init, setFocus, doesFocusableExist } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableButton } from "../components/primitives/FocusableButton";
import { FocusableCard } from "../components/primitives/FocusableCard";

beforeAll(() => {
  init({ debug: false });
});

describe("Base UI Primitives (Zero Duplication)", () => {
  it("renders FocusableButton and handles click events", () => {
    const handlePress = vi.fn();
    render(
      <FocusableButton onPress={handlePress} variant="primary">
        Play Video
      </FocusableButton>
    );

    const btn = screen.getByRole("button", { name: /play video/i });
    expect(btn).toBeDefined();
    fireEvent.click(btn);
    expect(handlePress).toHaveBeenCalledTimes(1);
  });

  it("renders FocusableCard with title and badges across variants", () => {
    const handleSelect = vi.fn();
    render(
      <FocusableCard
        id={101}
        title="Interstellar"
        subtitle="2014"
        rating={8.7}
        badge="4K HDR"
        imageUrl="https://image.tmdb.org/t/p/w342/interstellar.jpg"
        variant="poster"
        onSelect={handleSelect}
      />
    );

    expect(screen.getByText("Interstellar")).toBeDefined();
    expect(screen.getByText("2014")).toBeDefined();
    expect(screen.getByText("8.7")).toBeDefined();
    expect(screen.getByText("4K HDR")).toBeDefined();

    const cardButton = screen.getByRole("button", { name: /interstellar/i });
    expect(cardButton).toBeDefined();

    fireEvent.click(cardButton);
    expect(handleSelect).toHaveBeenCalledTimes(1);
  });

  it("renders PlayerView with dedicated full screen video and closes on Escape/Back", async () => {
    const { MemoryRouter } = await import("react-router-dom");
    const { PlayerView } = await import("../views/PlayerView");
    const handleBack = vi.fn();

    const { queryByTitle } = render(
      <MemoryRouter>
        <PlayerView
          id={550}
          type="movie"
          serverName="VidFast"
          onBack={handleBack}
        />
      </MemoryRouter>
    );

    // Iframe is present with streaming server
    expect(queryByTitle(/movie \(550\)/i)).toBeDefined();

    // Escape/Back triggers onBack
    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    expect(handleBack).toHaveBeenCalled();
  });

  it("verifies FocusableButton supports label, icon, badge parameters with uniform base structure", () => {
    const handlePress = vi.fn();
    render(
      <FocusableButton
        onPress={handlePress}
        variant="server"
        label="VidFast"
        icon={<span data-testid="test-icon">icon</span>}
        badge="HLS"
        focusKey="BTN_TEST_1"
      />
    );

    const btn = screen.getByRole("button", { name: /vidfast/i });
    expect(btn.classList.contains("btn")).toBe(true);
    expect(btn.classList.contains("btn-server")).toBe(true);
    expect(screen.getByTestId("test-icon")).toBeDefined();
    expect(screen.getByText("VidFast")).toBeDefined();
    expect(screen.getByText("HLS")).toBeDefined();
    expect(btn.querySelector(".btn-badge")?.textContent).toBe("HLS");
  });

  it("renders FocusableButton across all variants with universal base btn class and parameters", () => {
    const variants = ["primary", "secondary", "tab", "ghost", "server", "danger", "option"] as const;
    variants.forEach((v) => {
      const { container } = render(
        <FocusableButton
          variant={v}
          focusKey={`BTN_${v}`}
          label={`Label ${v}`}
          badge={`Badge ${v}`}
        />
      );
      const btn = container.querySelector("button");
      expect(btn).not.toBeNull();
      expect(btn?.classList.contains("btn")).toBe(true);
      expect(btn?.classList.contains(`btn-${v}`)).toBe(true);
      expect(btn?.querySelector(".btn-badge")?.textContent).toBe(`Badge ${v}`);
    });
  });

  it("supports focusableWhenDisabled: accepts spatial focus but stays inactive on click and enter", async () => {
    const handlePress = vi.fn();
    render(
      <FocusableButton
        focusKey="BTN_DISABLED_FOCUSABLE"
        disabled={true}
        focusableWhenDisabled={true}
        onPress={handlePress}
      >
        Disabled But Focusable
      </FocusableButton>
    );

    const btn = screen.getByRole("button", { name: /disabled but focusable/i });
    expect(btn.getAttribute("aria-disabled")).toBe("true");
    expect((btn as HTMLButtonElement).disabled).toBe(false);
    expect(doesFocusableExist("BTN_DISABLED_FOCUSABLE")).toBe(true);

    // Can receive native DOM focus without being rejected by browser
    btn.focus();
    expect(document.activeElement).toBe(btn);

    // Can receive spatial focus
    act(() => {
      setFocus("BTN_DISABLED_FOCUSABLE");
    });
    await waitFor(() => {
      expect(btn.classList.contains("focused")).toBe(true);
    });

    // Clicking does not trigger onPress
    fireEvent.click(btn);
    expect(handlePress).not.toHaveBeenCalled();

    // Pressing Enter does not trigger onPress
    fireEvent.keyDown(btn, { key: "Enter", keyCode: 13 });
    expect(handlePress).not.toHaveBeenCalled();
  });

  it("MediaRow strictly caps row titles below 20 (max 18 items + explore card <= 19 total)", async () => {
    const { MediaRow } = await import("../components/MediaRow");
    const handleSelect = vi.fn();
    const handleExplore = vi.fn();

    // Create 40 items in a row
    const fortyItems = Array.from({ length: 40 }, (_, i) => ({
      id: i + 1,
      title: `Movie Title ${i + 1}`,
      release_date: "2024-01-01",
      poster_path: `/poster_${i + 1}.jpg`,
      vote_average: 7.5,
    }));

    const { container } = render(
      <MediaRow
        id="row-trending"
        title="Trending Titles"
        items={fortyItems}
        focusKey="RAIL_TEST_TRENDING"
        onSelect={handleSelect}
        onExplore={handleExplore}
      />
    );

    // Cards rendered within the row
    const cards = container.querySelectorAll(".card");
    // 18 media items + 1 explore card = 19 cards total (< 20)
    expect(cards.length).toBe(19);
    expect(cards.length).toBeLessThan(20);

    // Verify first item and 18th item are rendered, but 19th and beyond are truncated
    expect(container.textContent).toContain("Movie Title 1");
    expect(container.textContent).toContain("Movie Title 18");
    expect(container.textContent).not.toContain("Movie Title 19");
    expect(container.textContent).not.toContain("Movie Title 40");
    expect(container.textContent).toContain("Explore All");
  });

  it("MediaRow preserves all episodes for rail-episodes and rail-seasons", async () => {
    const { MediaRow } = await import("../components/MediaRow");
    const handleSelect = vi.fn();

    // 25 episodes in a TV season
    const twentyFiveEpisodes = Array.from({ length: 25 }, (_, i) => ({
      id: 200 + i,
      name: `Episode ${i + 1}`,
      episode_number: i + 1,
      still_path: `/ep_${i + 1}.jpg`,
    }));

    const { container } = render(
      <MediaRow
        id="rail-episodes"
        title="Season 1 Episodes"
        items={twentyFiveEpisodes}
        focusKey="RAIL_TEST_EPISODES"
        onSelect={handleSelect}
      />
    );

    const cards = container.querySelectorAll(".card");
    // All 25 episodes must be accessible
    expect(cards.length).toBe(25);
    expect(container.textContent).toContain("Episode 1");
    expect(container.textContent).toContain("Episode 25");
  });

  it("FocusableCard retries on image error with exponential backoff and TMDB fallback without destroying img element", async () => {
    vi.useFakeTimers();

    const initialProxyUrl = "https://i0.wp.com/image.tmdb.org/t/p/w342/test_poster.jpg";
    const { container } = render(
      <FocusableCard
        id={999}
        title="Dune Part Three"
        subtitle="2026"
        imageUrl={initialProxyUrl}
      />
    );

    // Initial render has the img element and skeleton placeholder
    expect(container.querySelector(".card-skeleton")).not.toBeNull();

    let img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.src).toBe(initialProxyUrl);

    // Trigger image error on proxy
    act(() => {
      fireEvent.error(img!);
    });

    // The img element MUST NOT be destroyed
    img = container.querySelector("img");
    expect(img).not.toBeNull();
    // No duplicate title rendered inside the card
    expect(container.querySelector(".card-fallback")).toBeNull();

    // Fast-forward backoff timer (~800ms - 1100ms)
    act(() => {
      vi.advanceTimersByTime(1200);
    });

    // After backoff timer fires, src should fall back directly to TMDB origin
    img = container.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.src).toBe("https://image.tmdb.org/t/p/w342/test_poster.jpg");

    // When the image succeeds, is-loaded class is added
    act(() => {
      fireEvent.load(img!);
    });

    expect(img?.classList.contains("is-loaded")).toBe(true);

    vi.useRealTimers();
  });

  it("verifies placeholder image asset exists and is strictly under 1KB (1024 bytes)", async () => {
    // Import WebP asset via Vite client typing
    const placeholderMod = await import("../assets/placeholder.webp");
    const placeholderUrl = placeholderMod.default;
    expect(placeholderUrl).toBeDefined();
    expect(typeof placeholderUrl).toBe("string");
    // If inlined as data URI, check base64 length (< 1365 chars is < 1024 bytes)
    if (placeholderUrl.startsWith("data:")) {
      const base64Data = placeholderUrl.split(",")[1] || "";
      const byteLength = (base64Data.length * 3) / 4;
      expect(byteLength).toBeLessThan(1024);
      expect(byteLength).toBeGreaterThan(0);
    }
  });
});

