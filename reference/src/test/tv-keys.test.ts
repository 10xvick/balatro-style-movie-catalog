import { describe, it, expect } from "vitest";
import {
  isEnterKey,
  isBackKey,
  isArrowUp,
  isArrowDown,
  isArrowLeft,
  isArrowRight,
  getDirectionKey,
  isDpadKey,
  isSpaceKey,
  isNavKey,
} from "../utils/tvKeys";

describe("tvKeys utility", () => {
  describe("isEnterKey", () => {
    it("returns true for standard DOM Enter key", () => {
      expect(isEnterKey({ key: "Enter" })).toBe(true);
      expect(isEnterKey({ keyCode: 13 })).toBe(true);
      expect(isEnterKey({ which: 13 })).toBe(true);
    });

    it("returns false for letter 'b' / 'B' and keyCode 66 (preventing Android collision)", () => {
      expect(isEnterKey({ key: "b", keyCode: 66 })).toBe(false);
      expect(isEnterKey({ key: "B", keyCode: 66 })).toBe(false);
      expect(isEnterKey({ keyCode: 66 })).toBe(false);
    });

    it("returns false for other keys", () => {
      expect(isEnterKey({ key: "Escape", keyCode: 27 })).toBe(false);
      expect(isEnterKey({ key: "ArrowDown", keyCode: 40 })).toBe(false);
    });
  });

  describe("isBackKey", () => {
    it("returns true for Escape key", () => {
      expect(isBackKey({ key: "Escape" })).toBe(true);
      expect(isBackKey({ keyCode: 27 })).toBe(true);
    });

    it("returns true for TV Back and GoBack keys", () => {
      expect(isBackKey({ key: "Back" })).toBe(true);
      expect(isBackKey({ key: "GoBack" })).toBe(true);
    });

    it("returns true for Android TV KEYCODE_BACK (4)", () => {
      expect(isBackKey({ keyCode: 4 })).toBe(true);
      expect(isBackKey({ which: 4 })).toBe(true);
    });

    it("returns false for non-back keys", () => {
      expect(isBackKey({ key: "Enter", keyCode: 13 })).toBe(false);
      expect(isBackKey({ key: "ArrowLeft", keyCode: 37 })).toBe(false);
    });
  });

  describe("D-pad directional keys", () => {
    it("identifies UP arrows correctly (DOM and Android KEYCODE_DPAD_UP 19)", () => {
      expect(isArrowUp({ key: "ArrowUp" })).toBe(true);
      expect(isArrowUp({ key: "Up" })).toBe(true);
      expect(isArrowUp({ keyCode: 38 })).toBe(true);
      expect(isArrowUp({ keyCode: 19 })).toBe(true);
      expect(getDirectionKey({ keyCode: 19 })).toBe("UP");
      expect(isArrowUp({ key: "ArrowDown" })).toBe(false);
    });

    it("identifies DOWN arrows correctly (DOM and Android KEYCODE_DPAD_DOWN 20)", () => {
      expect(isArrowDown({ key: "ArrowDown" })).toBe(true);
      expect(isArrowDown({ key: "Down" })).toBe(true);
      expect(isArrowDown({ keyCode: 40 })).toBe(true);
      expect(isArrowDown({ keyCode: 20 })).toBe(true);
      expect(getDirectionKey({ keyCode: 20 })).toBe("DOWN");
      expect(isArrowDown({ key: "ArrowUp" })).toBe(false);
    });

    it("identifies LEFT arrows correctly (DOM and Android KEYCODE_DPAD_LEFT 21)", () => {
      expect(isArrowLeft({ key: "ArrowLeft" })).toBe(true);
      expect(isArrowLeft({ key: "Left" })).toBe(true);
      expect(isArrowLeft({ keyCode: 37 })).toBe(true);
      expect(isArrowLeft({ keyCode: 21 })).toBe(true);
      expect(getDirectionKey({ keyCode: 21 })).toBe("LEFT");
      expect(isArrowLeft({ key: "ArrowRight" })).toBe(false);
    });

    it("identifies RIGHT arrows correctly (DOM and Android KEYCODE_DPAD_RIGHT 22)", () => {
      expect(isArrowRight({ key: "ArrowRight" })).toBe(true);
      expect(isArrowRight({ key: "Right" })).toBe(true);
      expect(isArrowRight({ keyCode: 39 })).toBe(true);
      expect(isArrowRight({ keyCode: 22 })).toBe(true);
      expect(getDirectionKey({ keyCode: 22 })).toBe("RIGHT");
      expect(isArrowRight({ key: "ArrowLeft" })).toBe(false);
    });

    it("getDirectionKey returns null for non-direction keys", () => {
      expect(getDirectionKey({ key: "Enter", keyCode: 13 })).toBeNull();
      expect(getDirectionKey({ key: "Escape", keyCode: 27 })).toBeNull();
      expect(getDirectionKey({ key: "a" })).toBeNull();
    });

    it("isDpadKey returns true for all directions and false for non-directions", () => {
      expect(isDpadKey({ key: "ArrowUp" })).toBe(true);
      expect(isDpadKey({ keyCode: 20 })).toBe(true);
      expect(isDpadKey({ key: "Enter" })).toBe(false);
    });
  });

  describe("Space and Navigation keys", () => {
    it("identifies space keys correctly", () => {
      expect(isSpaceKey({ key: " " })).toBe(true);
      expect(isSpaceKey({ key: "Space" })).toBe(true);
      expect(isSpaceKey({ key: "Spacebar" })).toBe(true);
      expect(isSpaceKey({ keyCode: 32 })).toBe(true);
      expect(isSpaceKey({ key: "Enter" })).toBe(false);
    });

    it("isNavKey returns true for D-pad, Enter, and Space", () => {
      expect(isNavKey({ key: "ArrowUp" })).toBe(true);
      expect(isNavKey({ keyCode: 19 })).toBe(true);
      expect(isNavKey({ key: "Enter" })).toBe(true);
      expect(isNavKey({ key: " " })).toBe(true);
      expect(isNavKey({ key: "x" })).toBe(false);
    });
  });
});
