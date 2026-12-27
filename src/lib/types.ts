// Compact title record – short keys keep memory + localStorage tiny.
export interface Title {
  id: string; // JustWatch id e.g. tm123 / ts456
  t: string; // title
  y: number; // release year
  p: string; // poster "<id>/<slug>"
  r: number; // IMDb score (0 = unknown)
  v: number; // IMDb votes
  rt: number; // runtime minutes
  g: string[]; // genre short names
  d: string; // description (trimmed)
  k: 'M' | 'S'; // movie / show
  u: string; // JustWatch path
}

export type Sort = 'POPULAR' | 'TRENDING' | 'RANDOM';

export interface Spec {
  types: ('MOVIE' | 'SHOW')[];
  sort: Sort;
  genres?: string[];
  yMin?: number;
  yMax?: number;
  imdbMin?: number;
  q?: string;
  released?: boolean;
}

export interface Hist extends Title {
  at: number;
}
