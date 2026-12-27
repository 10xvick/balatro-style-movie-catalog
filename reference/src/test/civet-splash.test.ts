import { describe, it, expect } from "vitest";
import indexHtmlContent from "../../index.html?raw";

describe("CIVET TV Default WebView Splash Screen (index.html)", () => {
  it("has #civet-splash baked inside #root before any webapp scripts execute", () => {
    expect(indexHtmlContent).toContain('<div id="root">');
    expect(indexHtmlContent).toContain('id="civet-splash"');
    expect(indexHtmlContent).toContain('CIVET TV');
  });

  it("uses pitch black (#000000) and brand red (#be1019)", () => {
    expect(indexHtmlContent).toMatch(/#civet-splash\s*\{[^}]*background-color:\s*#000000;/);
    expect(indexHtmlContent).toMatch(/\.civet-splash-text\s*\{[^}]*color:\s*#be1019;/);
  });

  it("contains strictly NO spinner on the splash screen", () => {
    // Extract everything between <div id="root"> and </div>
    const rootMatch = indexHtmlContent.match(/<div id="root">([\s\S]*?)<\/div>/);
    expect(rootMatch).not.toBeNull();
    const rootInner = rootMatch![1];

    expect(rootInner).not.toContain("spinner");
    expect(rootInner).not.toContain("loading");
    expect(rootInner).not.toContain("ProgressBar");
    expect(rootInner).not.toContain("svg");
    expect(rootInner).toContain("CIVET TV");
  });

  it("configures typography with responsive viewport sizing and font-family", () => {
    expect(indexHtmlContent).toMatch(/font-size:\s*calc\(2vh \+ 2vw\);/);
    expect(indexHtmlContent).toMatch(/font-family:\s*"Segoe UI",\s*"Helvetica Neue",\s*Arial,\s*sans-serif;/);
  });

  it("enforces full viewport fixed position and centered flex alignment", () => {
    expect(indexHtmlContent).toMatch(/position:\s*fixed;/);
    expect(indexHtmlContent).toMatch(/inset:\s*0;/);
    expect(indexHtmlContent).toMatch(/width:\s*100vw;/);
    expect(indexHtmlContent).toMatch(/height:\s*100vh;/);
    expect(indexHtmlContent).toMatch(/display:\s*flex;/);
    expect(indexHtmlContent).toMatch(/align-items:\s*center;/);
    expect(indexHtmlContent).toMatch(/justify-content:\s*center;/);
  });
});
