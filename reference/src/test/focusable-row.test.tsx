import { describe, it, expect, vi, beforeEach, beforeAll } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { init } from "@noriginmedia/norigin-spatial-navigation";
import { FocusableRow } from "../components/primitives/FocusableRow";
import { FocusableCard } from "../components/primitives/FocusableCard";

beforeAll(() => {
  init({ debug: false });
});

describe("FocusableRow Hardware-Modality Scrolling", () => {
  beforeEach(() => {
    delete (window as any).CivetBridge;
    document.documentElement.className = "";
  });

  it("applies hardware-accelerated translate3d on pure TV device", () => {
    (window as any).CivetBridge = {
      isTV: () => true,
      hasTouchSupport: () => false,
    };
    document.documentElement.classList.add("device-tv");

    const { container } = render(
      <FocusableRow id="row-tv" title="TV Trending">
        <FocusableCard id={1} title="Movie 1" />
        <FocusableCard id={2} title="Movie 2" />
      </FocusableRow>
    );

    const track = container.querySelector(".row-track") as HTMLDivElement;
    expect(track).toBeDefined();

    // Trigger focus on card 2
    const card2 = screen.getByRole("button", { name: /movie 2/i });
    // Mock offset measurements
    Object.defineProperty(card2, "offsetLeft", { value: 300, configurable: true });
    Object.defineProperty(card2, "offsetWidth", { value: 200, configurable: true });

    fireEvent.focus(card2);

    expect(track.style.transform).toContain("translate3d");
  });

  it("uses native scrollTo and clears transform on Touch / mobile device", () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    document.documentElement.classList.add("device-touch");

    const { container } = render(
      <FocusableRow id="row-touch" title="Touch Trending">
        <FocusableCard id={1} title="Movie 1" />
        <FocusableCard id={2} title="Movie 2" />
      </FocusableRow>
    );

    const track = container.querySelector(".row-track") as HTMLDivElement;
    expect(track).toBeDefined();

    // Mock scrollTo on HTMLDivElement
    const scrollToMock = vi.fn();
    track.scrollTo = scrollToMock;

    // Trigger focus on card 2
    const card2 = screen.getByRole("button", { name: /movie 2/i });
    Object.defineProperty(card2, "offsetLeft", { value: 300, configurable: true });
    Object.defineProperty(card2, "offsetWidth", { value: 200, configurable: true });

    fireEvent.focus(card2);

    expect(track.style.transform).toBe("");
    expect(scrollToMock).toHaveBeenCalledWith(
      expect.objectContaining({ behavior: "smooth" })
    );
  });
});
