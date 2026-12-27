# Civet Per-Server Extractor Architecture

This directory houses the on-demand, modular extractor architecture for Civet stream discovery. Instead of accumulating monolithic heuristics inside `backgroundExtractor.ts`, each server can have a dedicated extractor loaded dynamically only when that server is probed.

---

## Architecture

- **`types.ts`**: Defines `ServerExtractor`, `ExtractorContext`, and `ExtractedMedia`.
- **`registry.ts`**: Provides `getExtractor(serverName: string)` which dynamically imports (`import()`) the dedicated extractor module. If no dedicated extractor exists, it returns `createDefaultExtractor(serverName)`.
- **`hlsParser.ts`**: Standardized RFC 8216 HLS master playlist parser (`parseHlsAudioTracks`) that extracts all audio tracks (`#EXT-X-MEDIA:TYPE=AUDIO`) with language, label, URI resolution, and server attribution.
- **`servers/`**: Individual extractor implementations.

---

## Server Status Tracker

### 1. Dedicated Extractors (3 Implemented)
| Server Name | Module File | Key Responsibilities |
|---|---|---|
| **VidRift** | `src/extractors/servers/vidrift.ts` | Custom proxy headers (`Referer`, `Origin`), domain matching (`vidrift.net`, `vividstone.top`), and multi-audio manifest parsing. |
| **CineSrc** | `src/extractors/servers/cinesrc.ts` | Domain matching (`cinesrc.st`) and multi-audio manifest parsing. |
| **MegaEmbed** | `src/extractors/servers/megaembed.ts` | Anti-sandbox override (`sandbox: false`) and domain matching (`megaembed.io`). |

---

### 2. Streamable Servers on Generic Fallback (21 Pending Custom Extractors)
These streamable servers currently use `src/extractors/servers/default.ts` with standard iframe heuristics. When any of these fail, experience audio regressions, or need custom headers/scripts, design a dedicated extractor for them:

1. **EmbedBandit**
2. **CineXtream**
3. **VidSrc.si VIP**
4. **VidLink**
5. **StreamVault**
6. **111Movies.net**
7. **VidZen**
8. **VidSrc.su**
9. **VidUp**
10. **VidPhantom**
11. **NSRPlay**
12. **VidFast**
13. **Vidnest**
14. **VidLux**
15. **YapGrid**
16. **VidRock**
17. **VidCore.org**
18. **VidCore.io**
19. **Videasy.xyz**
20. **AutoEmbed**
21. **VidSrc.pm**

---

### 3. Embed-Only Servers (44 Handled via Default)
All 44 embed-only sources from `servers.json` (such as `VidSrc.mov`, `Videasy`, `ApiPlayer`, `Net79`, `MultiEmbed`, etc.) default to `src/extractors/servers/default.ts`.

---

## How to Add a New Per-Server Extractor

### Step 1: Create the Server Extractor File
Create `src/extractors/servers/<server_slug>.ts`:
```typescript
import type { ServerExtractor, ExtractorContext, ExtractedMedia } from "../types";
import { parseHlsAudioTracks } from "../hlsParser";

export const myServerExtractor: ServerExtractor = {
  name: "MyServer",
  patterns: {
    include: ["myserver\\.domain", "cdn\\.example\\.com"],
  },
  headers: {
    Referer: "https://myserver.domain/",
    Origin: "https://myserver.domain",
  },
  parseManifest(masterUrl: string, content: string): ExtractedMedia {
    const audioTracks = parseHlsAudioTracks(masterUrl, content, "MyServer");
    return { audioTracks };
  },
};
```

### Step 2: Register in `src/extractors/registry.ts`
Add the dynamic import match in `getExtractor`:
```typescript
if (normalized.includes("myserver")) {
  const mod = await import("./servers/myserver");
  return mod.myServerExtractor;
}
```

### Step 3: Add Automated Test
In `src/test/extractors.test.ts`, assert that `getExtractor("MyServer")` returns the dedicated module with its matching patterns and custom behaviors.
