import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { OfflineView } from "../components/OfflineView";
import { init } from "@noriginmedia/norigin-spatial-navigation";

describe("OfflineView", () => {
  it("renders offline error message and handles retry button click", () => {
    init({ debug: false, visualDebug: false });
    const handleRetry = vi.fn();
    render(<OfflineView message="Custom network error" onRetry={handleRetry} />);

    expect(screen.getByText("Unable to Connect")).toBeDefined();
    expect(screen.getByText("Custom network error")).toBeDefined();

    const retryBtn = screen.getByRole("button", { name: /retry connection/i });
    expect(retryBtn).toBeDefined();

    fireEvent.click(retryBtn);
    expect(handleRetry).toHaveBeenCalledTimes(1);
  });

  it("handles back key when onBack is provided", () => {
    init({ debug: false, visualDebug: false });
    const handleRetry = vi.fn();
    const handleBack = vi.fn();
    render(<OfflineView onRetry={handleRetry} onBack={handleBack} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(handleBack).toHaveBeenCalledTimes(1);
  });
});
