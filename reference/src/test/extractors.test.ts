import { describe, it, expect } from "vitest";
import { parseHlsAudioTracks } from "../extractors/hlsParser";
import { getExtractor } from "../extractors/registry";

describe("Extractors Architecture & HLS Multi-Audio Parsing", () => {
  const sampleMasterManifest = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="English",DEFAULT=YES,AUTOSELECT=YES,LANGUAGE="en",URI="audio/en.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Spanish (Latino)",DEFAULT=NO,AUTOSELECT=YES,LANGUAGE="es",URI="audio/es.m3u8"
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio",NAME="Hindi Dub",DEFAULT=NO,AUTOSELECT=YES,LANGUAGE="hi",URI="https://cdn.example.com/audio/hi.m3u8"
#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="English",LANGUAGE="en",URI="subs/en.vtt"
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,AUDIO="audio",SUBTITLES="subs"
video/1080p.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720,AUDIO="audio",SUBTITLES="subs"
video/720p.m3u8
`;

  it("extracts all declared audio tracks from HLS master playlist instead of only 1", () => {
    const tracks = parseHlsAudioTracks(
      "https://example.com/stream/master.m3u8",
      sampleMasterManifest,
      "TestServer",
    );

    expect(tracks).toHaveLength(3);
    expect(tracks[0]).toEqual({
      url: "https://example.com/stream/audio/en.m3u8",
      sourceServer: "TestServer",
      serverName: "TestServer",
      label: "English",
      language: "en",
      mimeType: "application/x-mpegurl",
      trackType: "audio",
    });

    expect(tracks[1]).toEqual({
      url: "https://example.com/stream/audio/es.m3u8",
      sourceServer: "TestServer",
      serverName: "TestServer",
      label: "Spanish (Latino)",
      language: "es",
      mimeType: "application/x-mpegurl",
      trackType: "audio",
    });

    expect(tracks[2]).toEqual({
      url: "https://cdn.example.com/audio/hi.m3u8",
      sourceServer: "TestServer",
      serverName: "TestServer",
      label: "Hindi Dub",
      language: "hi",
      mimeType: "application/x-mpegurl",
      trackType: "audio",
    });
  });

  it("loads per-server extractor dynamically on demand", async () => {
    const vidrift = await getExtractor("VidRift");
    expect(vidrift.name).toBe("VidRift");
    expect(typeof vidrift.parseManifest).toBe("function");

    const cinesrc = await getExtractor("CineSrc");
    expect(cinesrc.name).toBe("CineSrc");

    const megaembed = await getExtractor("MegaEmbed");
    expect(megaembed.name).toBe("MegaEmbed");
    expect(megaembed.sandbox).toBe(false);

    const fallback = await getExtractor("SomeRandomServer");
    expect(fallback.name).toBe("SomeRandomServer");
  });
});
