import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { SpatialProvider } from "../navigation/SpatialProvider";
import { CreateProfileView } from "../views/CreateProfileView";

describe("CreateProfileView - Dedicated Clean Route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete (window as any).CivetBridge;
    document.documentElement.className = "";
  });

  it("renders profile create view with input and 2 action buttons", () => {
    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const buttons = document.querySelectorAll(".profile-create-btn");
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent?.trim()).toBe("Continue");
    expect(buttons[1].textContent?.trim()).toBe("Cancel");
    expect(buttons[0].querySelector("svg")).toBeNull();
    expect(buttons[1].querySelector("svg")).toBeNull();

    // Centered input and prompt are present
    expect(screen.getByText("Enter Profile Name")).toBeInTheDocument();
    const input = screen.getByPlaceholderText(/profile name/i);
    expect(input).toBeInTheDocument();
  });

  it("renders on-screen Continue & Cancel buttons with .profile-create-actions container", () => {
    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const actionsContainer = document.querySelector(".profile-create-actions");
    expect(actionsContainer).not.toBeNull();
    const continueBtn = screen.getByRole("button", { name: /continue/i });
    expect(continueBtn).toBeInTheDocument();
    const cancelBtn = screen.getByRole("button", { name: /cancel/i });
    expect(cancelBtn).toBeInTheDocument();
  });

  it("advances to /pin/create with name on clicking Continue button in touch / non-TV mode", () => {
    (window as any).CivetBridge = {
      isTV: () => false,
      hasTouchSupport: () => true,
    };
    let currentPath = "/profiles/create";
    const PinDestination = () => {
      currentPath = "/pin/create";
      return <div className="pin-destination">PIN Destination</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
            <Route path="/pin/create" element={<PinDestination />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/profile name/i);
    act(() => {
      fireEvent.change(input, { target: { value: "TouchUser" } });
    });

    const continueBtn = screen.getByRole("button", { name: /continue/i });
    act(() => {
      fireEvent.click(continueBtn);
    });

    expect(screen.getByText("PIN Destination")).toBeInTheDocument();
    expect(currentPath).toBe("/pin/create");
  });

  it("advances to /pin/create with name on Enter (OK)", () => {
    const PinDestination = () => {
      return <div className="pin-destination">PIN Destination</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
            <Route path="/pin/create" element={<PinDestination />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/profile name/i);
    act(() => {
      fireEvent.change(input, { target: { value: "Alex" } });
    });

    // Press Enter (OK)
    act(() => {
      fireEvent.keyDown(window, { key: "Enter", keyCode: 13 });
    });

    expect(screen.getByText("PIN Destination")).toBeInTheDocument();
  });

  it("allows typing 'b' or 'B' (keyCode 66) into input without triggering submit or Enter", () => {
    const PinDestination = () => {
      return <div className="pin-destination">PIN Destination</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
            <Route path="/pin/create" element={<PinDestination />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    const input = screen.getByPlaceholderText(/profile name/i) as HTMLInputElement;

    // Simulate typing 'b' (keyCode 66)
    act(() => {
      fireEvent.keyDown(input, { key: "b", keyCode: 66 });
      fireEvent.change(input, { target: { value: "Bob" } });
    });

    // Should NOT navigate to PIN Destination
    expect(screen.queryByText("PIN Destination")).not.toBeInTheDocument();
    expect(input.value).toBe("Bob");

    // Only real Enter (13) advances
    act(() => {
      fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
    });
    expect(screen.getByText("PIN Destination")).toBeInTheDocument();
  });

  it("does not advance on Enter (OK) when name is empty", () => {
    render(
      <MemoryRouter initialEntries={["/profiles/create"]}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles/create" element={<CreateProfileView />} />
            <Route path="/pin/create" element={<div>PIN Destination</div>} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    // Empty input: press Enter
    act(() => {
      fireEvent.keyDown(window, { key: "Enter", keyCode: 13 });
    });

    expect(screen.queryByText("PIN Destination")).not.toBeInTheDocument();
    expect(document.querySelector(".profile-create-page")).toBeInTheDocument();
  });

  it("navigates back on Back/Escape (Cancel)", () => {
    const ProfilesPage = () => {
      return <div>Profiles Page</div>;
    };

    render(
      <MemoryRouter initialEntries={["/profiles", "/profiles/create"]} initialIndex={1}>
        <SpatialProvider>
          <Routes>
            <Route path="/profiles" element={<ProfilesPage />} />
            <Route path="/profiles/create" element={<CreateProfileView />} />
          </Routes>
        </SpatialProvider>
      </MemoryRouter>
    );

    // Press Escape / Back
    act(() => {
      fireEvent.keyDown(window, { key: "Escape", keyCode: 27 });
    });

    expect(screen.getByText("Profiles Page")).toBeInTheDocument();
  });
});
