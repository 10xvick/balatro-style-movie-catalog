import { describe, it, expect, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import "@testing-library/jest-dom";
import "../navigation/SpatialProvider";
import { Navbar } from "../components/Navbar";

describe("Navbar Responsive and Accessibility Architecture", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("renders catalog navbar with all 5 core navigation tabs and NO country switcher", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar />
      </MemoryRouter>,
    );

    // Country button must be completely absent from the header
    expect(document.querySelector('[data-focus-key="NAV_COUNTRY"]')).toBeNull();

    // The 5 core nav buttons must be present
    expect(document.querySelector('[data-focus-key="NAV_HOME"]')).not.toBeNull();
    expect(document.querySelector('[data-focus-key="NAV_MOVIES"]')).not.toBeNull();
    expect(document.querySelector('[data-focus-key="NAV_TV"]')).not.toBeNull();
    expect(document.querySelector('[data-focus-key="NAV_SEARCH"]')).not.toBeNull();
    expect(document.querySelector('[data-focus-key="NAV_PROFILE"]')).not.toBeNull();

    // Brand title must be present on main catalog
    const brand = document.querySelector(".navbar-brand-text");
    expect(brand).not.toBeNull();
    expect(brand?.textContent).toBe("CIVET");

    // Container class checks for layout
    const inner = document.querySelector(".navbar-inner");
    expect(inner?.classList.contains("is-catalog")).toBe(true);
    expect(inner?.classList.contains("has-back")).toBe(false);

    const left = document.querySelector(".navbar-left");
    expect(left?.classList.contains("has-brand")).toBe(true);
  });

  it("ensures each nav tab button has accessible labels and hideable label text containers", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Navbar />
      </MemoryRouter>,
    );

    const expectedKeys = [
      { key: "NAV_HOME", label: "Home" },
      { key: "NAV_MOVIES", label: "Movies" },
      { key: "NAV_TV", label: "TV Shows" },
      { key: "NAV_SEARCH", label: "Search" },
    ];

    for (const item of expectedKeys) {
      const btn = document.querySelector(`[data-focus-key="${item.key}"]`);
      expect(btn).not.toBeNull();
      expect(btn?.getAttribute("aria-label")).toBe(item.label);
      expect(btn?.getAttribute("title")).toBe(item.label);

      const hideableSpan = btn?.querySelector(".nav-label-hideable");
      expect(hideableSpan).not.toBeNull();
      expect(hideableSpan?.textContent).toBe(item.label);
    }

    const profileBtn = document.querySelector('[data-focus-key="NAV_PROFILE"]');
    expect(profileBtn).not.toBeNull();
    expect(profileBtn?.getAttribute("aria-label")).toMatch(/Settings/i);
    expect(profileBtn?.querySelector(".nav-label-hideable")).not.toBeNull();
  });

  it("renders back button instead of brand text when not on main catalog", () => {
    render(
      <MemoryRouter initialEntries={["/settings"]}>
        <Navbar />
      </MemoryRouter>,
    );

    // No brand text on sub-pages
    expect(document.querySelector(".navbar-brand-text")).toBeNull();

    // Back button must be present
    const backBtn = document.querySelector('[data-focus-key="NAV_BACK"]');
    expect(backBtn).not.toBeNull();
    expect(backBtn?.getAttribute("aria-label")).toBe("Back");
    expect(backBtn?.querySelector(".nav-label-hideable")?.textContent).toBe("Back");

    const inner = document.querySelector(".navbar-inner");
    expect(inner?.classList.contains("has-back")).toBe(true);

    const left = document.querySelector(".navbar-left");
    expect(left?.classList.contains("has-back-btn")).toBe(true);
  });

  it("applies active state correctly to navigation tabs based on route", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={["/movies"]}>
        <Navbar />
      </MemoryRouter>,
    );

    const moviesBtn = document.querySelector('[data-focus-key="NAV_MOVIES"]');
    expect(moviesBtn?.classList.contains("active")).toBe(true);

    const homeBtn = document.querySelector('[data-focus-key="NAV_HOME"]');
    expect(homeBtn?.classList.contains("active")).toBe(false);

    unmount();

    render(
      <MemoryRouter initialEntries={["/tv"]}>
        <Navbar />
      </MemoryRouter>,
    );

    const tvBtn = document.querySelector('[data-focus-key="NAV_TV"]');
    expect(tvBtn?.classList.contains("active")).toBe(true);
  });
});
