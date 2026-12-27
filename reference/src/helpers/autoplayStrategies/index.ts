export type AutoplayStrategyId = "native" | "vidup_trigger" | "generic_click";

export interface AutoplayStrategy {
  id: AutoplayStrategyId;
  name: string;
  description: string;
  getScript: () => string;
}

export const nativeStrategy: AutoplayStrategy = {
  id: "native",
  name: "Native Autoplay",
  description: "Relies on standard HTML5/HLS autoplay without synthetic button clicking.",
  getScript: () => `
    (function() {
      try { window.open = function() { return null; }; } catch(e) {}
      function autoUnmute() {
        document.querySelectorAll("video").forEach(function(v) {
          if (v.paused) {
            v.muted = true;
            v.play().catch(function() {});
          }
        });
      }
      setInterval(autoUnmute, 500);
    })();
  `.trim(),
};

export const vidupStrategy: AutoplayStrategy = {
  id: "vidup_trigger",
  name: "VidUp Trigger Strategy",
  description: "Bypasses invisible clickjacking overlays and triggers play for VidUp embeds.",
  getScript: () => `
    (function() {
      if (window.__civetVidupStrategyInjected) return;
      window.__civetVidupStrategyInjected = true;
      try { window.open = function() { return null; }; } catch(e) {}

      let clickTriggered = false;
      const interval = setInterval(function() {
        document.querySelectorAll("div, a, span, section").forEach(function(el) {
          try {
            const style = window.getComputedStyle(el);
            const isFullscreen = (
              (style.position === "fixed" || style.position === "absolute") &&
              el.offsetWidth >= window.innerWidth * 0.8 &&
              el.offsetHeight >= window.innerHeight * 0.8
            );
            const isTransparent = (
              style.opacity === "0" ||
              style.visibility === "hidden" ||
              style.backgroundColor === "rgba(0, 0, 0, 0)" ||
              style.backgroundColor === "transparent"
            );
            if (isFullscreen && isTransparent && !el.querySelector("video, button")) {
              el.style.pointerEvents = "none";
            }
          } catch(err) {}
        });

        const playBtn = document.querySelector("button.mui-cysgc8, button[class*='cysgc8'], button[aria-label*='play' i]");
        if (playBtn && !clickTriggered) {
          clickTriggered = true;
          try { playBtn.click(); } catch(e) {}
        }

        document.querySelectorAll("video").forEach(function(v) {
          if (v.paused) {
            v.muted = true;
            v.play().catch(function() {});
          }
        });
      }, 300);

      setTimeout(function() { clearInterval(interval); }, 10000);
    })();
  `.trim(),
};

export const genericClickStrategy: AutoplayStrategy = {
  id: "generic_click",
  name: "Generic Click Strategy",
  description: "Triggers synthetic play clicks on standard HTML5 players.",
  getScript: () => `
    (function() {
      try { window.open = function() { return null; }; } catch(e) {}
      let clickCount = 0;
      const maxClicks = 5;
      const clickInterval = setInterval(function() {
        if (clickCount >= maxClicks) {
          clearInterval(clickInterval);
          return;
        }
        clickCount++;
        const playBtn = document.querySelector(".play, .vjs-big-play-button, .jw-display-icon-container, [aria-label*='play' i], button.play");
        if (playBtn) {
          try { playBtn.click(); } catch(e) {}
        }
        document.querySelectorAll("video").forEach(function(v) {
          if (v.paused) {
            v.muted = true;
            v.play().catch(function() {});
          }
        });
      }, 400);
    })();
  `.trim(),
};

export const autoplayStrategiesRegistry: Record<string, AutoplayStrategy> = {
  native: nativeStrategy,
  vidup_trigger: vidupStrategy,
  generic_click: genericClickStrategy,
};

export function getAutoplayStrategy(strategyId?: AutoplayStrategyId | null): AutoplayStrategy {
  if (!strategyId) return nativeStrategy;
  return autoplayStrategiesRegistry[strategyId] || nativeStrategy;
}

export function getAutoplayScript(strategyId?: AutoplayStrategyId | null): string {
  return getAutoplayStrategy(strategyId).getScript();
}
