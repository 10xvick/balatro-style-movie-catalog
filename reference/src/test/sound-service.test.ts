import { describe, it, expect, vi, beforeEach } from "vitest";
import { soundService } from "../services/soundService";

describe("SoundService", () => {
  beforeEach(() => {
    soundService.setEnabled(true);
    delete (window as any).CivetBridge;
  });

  it("delegates playInput actions directly to CivetBridge when available", () => {
    const playInputSoundMock = vi.fn();
    (window as any).CivetBridge = {
      playInputSound: playInputSoundMock,
    };

    soundService.playInput("up");
    expect(playInputSoundMock).toHaveBeenCalledWith("up");

    soundService.playInput("down");
    expect(playInputSoundMock).toHaveBeenCalledWith("down");

    soundService.playInput("left");
    expect(playInputSoundMock).toHaveBeenCalledWith("left");

    soundService.playInput("right");
    expect(playInputSoundMock).toHaveBeenCalledWith("right");

    soundService.playInput("select");
    expect(playInputSoundMock).toHaveBeenCalledWith("select");

    soundService.playInput("back");
    expect(playInputSoundMock).toHaveBeenCalledWith("back");
  });

  it("delegates compatibility methods to correct input actions", () => {
    const playInputSoundMock = vi.fn();
    (window as any).CivetBridge = {
      playInputSound: playInputSoundMock,
    };

    soundService.playSelect();
    expect(playInputSoundMock).toHaveBeenCalledWith("select");

    soundService.playBack();
    expect(playInputSoundMock).toHaveBeenCalledWith("back");

    soundService.playNav("NAV_UP");
    expect(playInputSoundMock).toHaveBeenCalledWith("up");

    soundService.playNav("NAV_LEFT");
    expect(playInputSoundMock).toHaveBeenCalledWith("left");

    soundService.playNav("NAV_RIGHT");
    expect(playInputSoundMock).toHaveBeenCalledWith("right");

    soundService.playNav("NAV_OTHER");
    expect(playInputSoundMock).toHaveBeenCalledWith("down");
  });

  it("respects setEnabled(false)", () => {
    const playInputSoundMock = vi.fn();
    (window as any).CivetBridge = {
      playInputSound: playInputSoundMock,
    };

    soundService.setEnabled(false);
    expect(soundService.isEnabled()).toBe(false);

    soundService.playInput("up");
    expect(playInputSoundMock).not.toHaveBeenCalled();

    soundService.playInput("select");
    expect(playInputSoundMock).not.toHaveBeenCalled();
  });
});
