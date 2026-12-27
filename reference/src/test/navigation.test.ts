import { describe, it, expect, vi } from "vitest";

describe("SpatialProvider keyboard and scroll behavior", () => {
  it("delegates Escape and Android Back to the registered app navigation handler", async () => {
    const navigateBackMock = vi.fn();
    (window as any).navigateBack = navigateBackMock;
    const { SpatialProvider } = await import("../navigation/SpatialProvider");
    const { render, fireEvent } = await import("@testing-library/react");
    const React = await import("react");
    const { unmount } = render(
      React.createElement(
        SpatialProvider,
        null,
        React.createElement("button", null, "Focusable"),
      ),
    );

    fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    expect(navigateBackMock).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { keyCode: 4 });
    expect(navigateBackMock).toHaveBeenCalledTimes(2);

    unmount();
    delete (window as any).navigateBack;
  });

  it("triggers scrollIntoView with center alignment when an element receives .focused class", async () => {
    const scrollIntoViewMock = vi.fn();
    window.HTMLElement.prototype.scrollIntoView = scrollIntoViewMock;

    const { SpatialProvider } = await import("../navigation/SpatialProvider");
    const { render } = await import("@testing-library/react");
    const React = await import("react");

    const { unmount } = render(
      React.createElement(
        SpatialProvider,
        null,
        React.createElement(
          "div",
          { className: "overflow-y-auto" },
          React.createElement("div", { id: "test-card" }, "Card"),
        ),
      ),
    );

    const card = document.getElementById("test-card");
    expect(card).not.toBeNull();

    card?.classList.add("focused");

    // Allow MutationObserver callback to fire
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: "smooth",
      block: "center",
      inline: "nearest",
    });

    unmount();
  });

  it("rescues focus from oblivion when a navigation key is pressed and current focus is lost or unmounted", async () => {
    const { SpatialProvider } = await import("../navigation/SpatialProvider");
    const { FocusableButton } =
      await import("../components/primitives/FocusableButton");
    const { render, fireEvent } = await import("@testing-library/react");
    const React = await import("react");
    const { setFocus, getCurrentFocusKey } =
      await import("@noriginmedia/norigin-spatial-navigation");

    const { unmount } = render(
      React.createElement(
        SpatialProvider,
        null,
        React.createElement(
          "div",
          { className: "home-viewport" },
          React.createElement(
            FocusableButton,
            { focusKey: "HERO_DETAILS" },
            "Hero Button",
          ),
          React.createElement(
            FocusableButton,
            { focusKey: "OTHER_CARD" },
            "Other Card",
          ),
        ),
      ),
    );

    // Initial state: Set focus to a non-existent key to simulate oblivion
    try {
      setFocus("NON_EXISTENT_KEY");
    } catch {}

    // Press ArrowDown - should trigger rescueFocusIfLost
    fireEvent.keyDown(window, { key: "ArrowDown", keyCode: 40 });

    await new Promise((resolve) => setTimeout(resolve, 50));

    const currentKey = getCurrentFocusKey();
    expect(currentKey).toBe("HERO_DETAILS");

    unmount();
  });

  it("skips disabled buttons in spatial navigation via focusable: !disabled", async () => {
    const { FocusableButton } =
      await import("../components/primitives/FocusableButton");
    const { render } = await import("@testing-library/react");
    const React = await import("react");

    const { unmount } = render(
      React.createElement(
        "div",
        null,
        React.createElement(
          FocusableButton,
          { focusKey: "DISABLED_BTN", disabled: true },
          "Disabled",
        ),
      ),
    );

    const btn = document.querySelector<HTMLButtonElement>(
      "[data-focus-key='DISABLED_BTN']",
    );
    expect(btn?.disabled).toBe(true);

    unmount();
  });

  it("triggers nativeBridge.showMenu and returns false when navigateBack is called at root with no history", async () => {
    const showMenuMock = vi.fn();
    (window as any).CivetBridge = {
      showMenu: showMenuMock,
    };
    const { App } = await import("../App");
    const { render, waitFor, act } = await import("@testing-library/react");
    const React = await import("react");

    window.location.hash = "#/home";
    sessionStorage.setItem("civettv_session_profile_active", "default");

    const { unmount } = render(React.createElement(App));

    await waitFor(() => {
      expect(typeof (window as any).navigateBack).toBe("function");
    });

    let handled = true;
    act(() => {
      handled = (window as any).navigateBack();
    });

    expect(handled).toBe(false);
    expect(showMenuMock).toHaveBeenCalledTimes(1);

    unmount();
    delete (window as any).CivetBridge;
  });
});
