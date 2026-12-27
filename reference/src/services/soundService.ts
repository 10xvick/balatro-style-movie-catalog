/**
 * macOS/Apple TV-style low-latency tactile UI navigation clicks.
 * Identifies the registered input action (Up, Down, Left, Right, Select, Back)
 * via crisp, damped micro-clicks rather than harmonic musical tones.
 *
 * Uses native Android SoundPool when running inside Civet TV APK,
 * and falls back to Web Audio API synthesis in desktop/browser environments.
 */

export type NavInputAction = "up" | "down" | "left" | "right" | "select" | "back";

class SoundService {
  private audioCtx: AudioContext | null = null;
  private lastPlayTime = 0;
  private lastAction: NavInputAction | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.audioCtx) {
      const AudioCtxClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        this.audioCtx = new AudioCtxClass();
      }
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  /**
   * Plays a crisp tactile click corresponding to the registered input action.
   */
  public playInput(action: NavInputAction): void {
    if (!this.enabled) return;

    const now = Date.now();
    if (now - this.lastPlayTime < 30 && this.lastAction === action) return; // Debounce rapid repeat of same key
    this.lastPlayTime = now;
    this.lastAction = action;

    // 1. Android Native TV Bridge (SoundPool with hardware rate shifting)
    const bridge = (window as any).CivetBridge;
    if (bridge && typeof bridge.playInputSound === "function") {
      try {
        bridge.playInputSound(action);
        return;
      } catch {}
    }

    // 2. Web Audio API synthesis fallback (Desktop / Web Browser)
    try {
      const ctx = this.getAudioContext();
      if (!ctx) return;

      const startTime = ctx.currentTime;
      let baseFreq = 1450;
      let endFreq = 1450;
      let duration = 0.020;
      let peakVolume = 0.18;

      switch (action) {
        case "up":
          baseFreq = 1800;
          endFreq = 2100;
          duration = 0.022;
          peakVolume = 0.16;
          break;
        case "down":
          baseFreq = 1250;
          endFreq = 1050;
          duration = 0.022;
          peakVolume = 0.16;
          break;
        case "left":
          baseFreq = 1450;
          endFreq = 1450;
          duration = 0.018;
          peakVolume = 0.15;
          break;
        case "right":
          baseFreq = 1600;
          endFreq = 1600;
          duration = 0.018;
          peakVolume = 0.15;
          break;
        case "select":
          baseFreq = 950;
          endFreq = 800;
          duration = 0.030;
          peakVolume = 0.22;
          break;
        case "back":
          baseFreq = 800;
          endFreq = 550;
          duration = 0.025;
          peakVolume = 0.16;
          break;
      }

      // Master volume envelope: immediate attack (<1ms), tight exponential decay
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(peakVolume, startTime + 0.001);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
      gainNode.connect(ctx.destination);

      // Resonant body oscillator
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(baseFreq, startTime);
      if (baseFreq !== endFreq) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, startTime + duration);
      }
      osc.connect(gainNode);

      // High-frequency transient micro-snap for tactile mechanical click sensation
      const transientOsc = ctx.createOscillator();
      transientOsc.type = "sine";
      transientOsc.frequency.setValueAtTime(3200, startTime);
      const transientGain = ctx.createGain();
      transientGain.gain.setValueAtTime(peakVolume * 0.4, startTime);
      transientGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.003);
      transientOsc.connect(transientGain);
      transientGain.connect(gainNode);

      osc.start(startTime);
      transientOsc.start(startTime);
      osc.stop(startTime + duration);
      transientOsc.stop(startTime + 0.004);
    } catch {}
  }

  // Compatibility helpers
  public playNav(directionOrKey?: string | number): void {
    if (typeof directionOrKey === "string") {
      const lower = directionOrKey.toLowerCase();
      if (lower.includes("up")) return this.playInput("up");
      if (lower.includes("left")) return this.playInput("left");
      if (lower.includes("right")) return this.playInput("right");
    }
    this.playInput("down");
  }

  public playSelect(): void {
    this.playInput("select");
  }

  public playBack(): void {
    this.playInput("back");
  }
}

export const soundService = new SoundService();
