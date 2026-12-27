import { fetchPage, seedFor } from './jw';
import { getState } from './store';
import type { Settings } from './store';
import type { Spec, Title } from './types';

export interface DeckDef {
  id: string;
  name: string;
  desc: string;
  col: number; // BACKS index
  pat: number;
  kind: 'remote' | 'watch' | 'hist' | 'search' | 'build';
  spec?: Spec;
  custom?: boolean;
}

const types = (c: Settings['content']): Spec['types'] => (c === 'M' ? ['MOVIE'] : c === 'S' ? ['SHOW'] : ['MOVIE', 'SHOW']);

export function builtinDecks(s: Settings): DeckDef[] {
  const T = types(s.content);
  const yr = new Date().getFullYear();
  const mo = new Date().getMonth();
  return [
    { id: 'trending', name: 'Trending Deck', col: 0, pat: 0, kind: 'remote', desc: "What everyone is watching right now. Live from JustWatch's trending charts.", spec: { types: T, sort: 'TRENDING' } },
    { id: 'new', name: 'New Release Deck', col: 1, pat: 5, kind: 'remote', desc: 'Fresh off the press. Only titles already released this year.', spec: { types: T, sort: 'POPULAR', yMin: mo < 2 ? yr - 1 : yr, released: true } },
    { id: 'top', name: 'Top Rated Deck', col: 2, pat: 4, kind: 'remote', desc: 'Only the legends. IMDb 8.0 and up, sorted by popularity.', spec: { types: T, sort: 'POPULAR', imdbMin: 8 } },
    { id: 'binge', name: 'Binge Deck', col: 3, pat: 3, kind: 'remote', desc: 'Nothing but TV shows. Great shows, trending first.', spec: { types: ['SHOW'], sort: 'TRENDING' } },
    { id: 'wild', name: 'Wild Deck', col: 5, pat: 2, kind: 'remote', desc: 'Pure chaos. Totally random titles from the whole catalog.', spec: { types: T, sort: 'RANDOM', imdbMin: 6.5 } },
    { id: 'watch', name: 'Watchlist Deck', col: 3, pat: 1, kind: 'watch', desc: 'Your stash. Everything you saved for later, shuffled.' },
    { id: 'hist', name: 'History Deck', col: 4, pat: 6, kind: 'hist', desc: 'Everything you have already watched. Rewatch a classic.' },
    { id: 'search', name: 'Search Deck', col: 6, pat: 2, kind: 'search', desc: 'Type any title, actor-free. We shuffle the matches into a deck.' },
  ];
}

export function allDecks(s: Settings): DeckDef[] {
  const b = builtinDecks(s);
  const custom: DeckDef[] = getState().custom.map((c) => ({
    id: c.id, name: c.name || 'Custom Deck', col: c.col, pat: c.pat, kind: 'remote', custom: true, spec: c.spec,
    desc: describeSpec(c.spec),
  }));
  return [...b, ...custom, { id: 'build', name: 'Build a Deck', col: 7, pat: 7, kind: 'build', desc: 'Craft your own: genres, years, rating, sorting and looks.' }];
}

export function describeSpec(sp: Spec) {
  const bits: string[] = [sp.types.length > 1 ? 'Movies+Shows' : sp.types[0] === 'SHOW' ? 'Shows' : 'Movies'];
  if (sp.genres?.length) bits.push(sp.genres.join('/').toUpperCase());
  if (sp.yMin || sp.yMax) bits.push(`${sp.yMin || '…'}–${sp.yMax || 'now'}`);
  if (sp.imdbMin) bits.push(`IMDb ${sp.imdbMin}+`);
  bits.push(sp.sort.toLowerCase());
  return bits.join(' · ');
}

const shuffle = <T,>(a: T[]) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = (Math.random() * (i + 1)) | 0;
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

// Draw pile. Only ever holds a few pages of compact records in memory.
export class Pile {
  items: Title[] = [];
  seen = new Set<string>();
  cursor: string | null = null;
  done = false;
  offline = false;
  failed = false;
  private pending: Promise<void> | null = null;
  drawn = 0;

  constructor(
    private def: DeckDef,
    private country: string,
    private pageSize: number,
    private hide: boolean,
    query?: string,
  ) {
    const st = getState();
    if (def.kind === 'watch') {
      this.items = shuffle(st.watch.slice());
      this.done = true;
    } else if (def.kind === 'hist') {
      this.items = shuffle(st.hist.map((h) => ({ ...h })));
      this.done = true;
    } else if (def.kind === 'search') {
      this.def = { ...def, spec: { types: ['MOVIE', 'SHOW'], sort: 'POPULAR', q: query || '' } };
    }
  }

  get size() {
    return this.items.length;
  }

  take(n: number): Title[] {
    const out = this.items.splice(0, n);
    this.drawn += out.length;
    return out;
  }

  /** ensure at least `min` cards are ready (or the deck is exhausted) */
  async refill(min: number) {
    while (this.items.length < min && !this.done) {
      if (!this.pending) this.pending = this.fetchMore().finally(() => (this.pending = null));
      await this.pending;
    }
  }

  private async fetchMore() {
    const spec = this.def.spec!;
    const st = getState();
    const watched = this.hide && (this.def.kind === 'remote' || this.def.kind === 'search') ? new Set(st.hist.map((h) => h.id)) : null;
    try {
      const { items, next } = await fetchPage(spec, this.cursor, this.country, this.pageSize);
      this.cursor = next;
      for (const t of items) {
        if (this.seen.has(t.id) || watched?.has(t.id)) continue;
        this.seen.add(t.id);
        this.items.push(t);
      }
      if (!next || this.seen.size > 400) this.done = true;
    } catch {
      this.failed = true;
      if (!this.offline) {
        this.offline = true;
        let s = shuffle(seedFor(spec));
        s = s.filter((t) => !this.seen.has(t.id) && !watched?.has(t.id));
        s.forEach((t) => this.seen.add(t.id));
        this.items.push(...s);
      }
      this.done = true;
    }
  }
}
