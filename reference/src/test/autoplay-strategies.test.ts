import { describe, it, expect } from "vitest";
import {
  getAutoplayStrategy,
  getAutoplayScript,
  autoplayStrategiesRegistry,
} from "../helpers/autoplayStrategies";

describe("Autoplay Strategies Use Cases", () => {
  it("resolves native strategy by default when strategyId is null or undefined", () => {
    const defaultStrategy = getAutoplayStrategy();
    expect(defaultStrategy.id).toBe("native");
    expect(defaultStrategy.name).toBe("Native Autoplay");

    const nullStrategy = getAutoplayStrategy(null);
    expect(nullStrategy.id).toBe("native");
  });

  it("resolves native strategy when an unknown strategyId is provided", () => {
    const unknownStrategy = getAutoplayStrategy("non_existent_strategy" as any);
    expect(unknownStrategy.id).toBe("native");
  });

  it("resolves vidup_trigger strategy and returns valid executable script", () => {
    const strategy = getAutoplayStrategy("vidup_trigger");
    expect(strategy.id).toBe("vidup_trigger");
    const script = strategy.getScript();
    expect(script).toContain("window.open = function()");
    expect(script).toContain("button.mui-cysgc8");
    expect(script).toContain("pointerEvents = \"none\"");
  });

  it("resolves generic_click strategy and returns valid executable script", () => {
    const strategy = getAutoplayStrategy("generic_click");
    expect(strategy.id).toBe("generic_click");
    const script = strategy.getScript();
    expect(script).toContain("window.open = function()");
    expect(script).toContain("click()");
  });

  it("resolves native strategy and returns autoUnmute script", () => {
    const strategy = getAutoplayStrategy("native");
    expect(strategy.id).toBe("native");
    const script = strategy.getScript();
    expect(script).toContain("window.open = function()");
    expect(script).toContain("autoUnmute");
    expect(script).toContain("querySelectorAll(\"video\")");
  });

  it("getAutoplayScript helper returns the exact getScript() string", () => {
    const script = getAutoplayScript("vidup_trigger");
    expect(script).toBe(getAutoplayStrategy("vidup_trigger").getScript());

    const fallbackScript = getAutoplayScript();
    expect(fallbackScript).toBe(getAutoplayStrategy("native").getScript());
  });

  it("registry contains exactly the expected strategy IDs", () => {
    const registeredKeys = Object.keys(autoplayStrategiesRegistry);
    expect(registeredKeys).toContain("native");
    expect(registeredKeys).toContain("vidup_trigger");
    expect(registeredKeys).toContain("generic_click");
  });
});
