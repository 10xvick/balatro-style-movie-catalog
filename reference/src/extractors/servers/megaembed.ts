import type { ServerExtractor } from "../types";

export const megaembedExtractor: ServerExtractor = {
  name: "MegaEmbed",
  sandbox: false, // Anti-sandbox host
  matchesUrl(url: string): boolean {
    return url.toLowerCase().includes("megaembed");
  },
};
