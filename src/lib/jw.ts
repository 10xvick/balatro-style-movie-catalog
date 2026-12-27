import type { Spec, Title } from './types';
import { SEED } from './seed';
import { getState } from './store';

const EP = 'https://apis.justwatch.com/graphql';

const LANG: Record<string, string> = {
  US: 'en', GB: 'en', CA: 'en', AU: 'en', IN: 'en', DE: 'de', FR: 'fr', JP: 'ja', BR: 'pt', MX: 'es', ES: 'es',
};
export const COUNTRIES = Object.keys(LANG);

export const posterUrl = (p: string, size = 166) => {
  const i = p.indexOf('/');
  return `https://images.justwatch.com/poster/${p.slice(0, i)}/s${size}/${p.slice(i + 1)}.webp`;
};

const Q = `query($country: Country!, $language: Language!, $first: Int!, $after: String, $filter: TitleFilter, $sort: PopularTitlesSorting!){
 popularTitles(country:$country, first:$first, after:$after, filter:$filter, sortBy:$sort){
  pageInfo{endCursor hasNextPage}
  edges{node{id objectType content(country:$country, language:$language){
   title originalReleaseYear originalReleaseDate posterUrl shortDescription runtime fullPath
   genres{shortName} scoring{imdbScore imdbVotes}}}}}}`;

interface RawNode {
  id: string;
  objectType: string;
  content: null | {
    title: string; originalReleaseYear: number | null; originalReleaseDate: string | null; posterUrl: string | null;
    shortDescription: string | null; runtime: number | null; fullPath: string | null;
    genres: { shortName: string }[] | null; scoring: { imdbScore: number | null; imdbVotes: number | null } | null;
  };
}

function norm(n: RawNode, today: string, released?: boolean): Title | null {
  const c = n.content;
  if (!c || !c.posterUrl) return null;
  const m = c.posterUrl.match(/poster\/(\d+)\/\{profile\}\/([^.]+)\./);
  if (!m) return null;
  if (released && c.originalReleaseDate && c.originalReleaseDate > today) return null;
  return {
    id: n.id,
    t: c.title,
    y: c.originalReleaseYear || 0,
    p: m[1] + '/' + m[2],
    r: c.scoring?.imdbScore || 0,
    v: c.scoring?.imdbVotes || 0,
    rt: c.runtime || 0,
    g: (c.genres || []).slice(0, 3).map((x) => x.shortName),
    d: (c.shortDescription || '').slice(0, 230),
    k: n.objectType === 'SHOW' ? 'S' : 'M',
    u: c.fullPath || '',
  };
}

// tiny LRU so flipping between decks doesn't refetch, without hoarding memory
const cache = new Map<string, { items: Title[]; next: string | null }>();

async function gql<T>(query: string, variables: object, ms = 9000): Promise<T> {
  const ac = new AbortController();
  const to = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(getState().s.proxy || EP, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: ac.signal,
    });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    if (j.errors) throw new Error(j.errors[0]?.message || 'gql');
    return j.data as T;
  } finally {
    clearTimeout(to);
  }
}

export async function fetchPage(
  spec: Spec,
  after: string | null,
  country: string,
  first: number,
): Promise<{ items: Title[]; next: string | null }> {
  const key = JSON.stringify([spec, after, country, first]);
  const hit = cache.get(key);
  if (hit && spec.sort !== 'RANDOM') return hit;
  const filter: Record<string, unknown> = { objectTypes: spec.types };
  if (spec.genres?.length) filter.genres = spec.genres;
  if (spec.yMin || spec.yMax) {
    const ry: Record<string, number> = {};
    if (spec.yMin) ry.min = spec.yMin;
    if (spec.yMax) ry.max = spec.yMax;
    filter.releaseYear = ry;
  }
  if (spec.imdbMin) filter.imdbScore = { min: spec.imdbMin };
  if (spec.q) filter.searchQuery = spec.q;
  const d = await gql<{ popularTitles: { pageInfo: { endCursor: string; hasNextPage: boolean }; edges: { node: RawNode }[] } }>(
    Q,
    { country, language: LANG[country] || 'en', first, after, filter, sort: spec.sort },
  );
  const today = new Date().toISOString().slice(0, 10);
  const items: Title[] = [];
  for (const e of d.popularTitles.edges) {
    const t = norm(e.node, today, spec.released);
    if (t) items.push(t);
  }
  const pi = d.popularTitles.pageInfo;
  const res = { items, next: pi.hasNextPage ? pi.endCursor : null };
  cache.set(key, res);
  if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  return res;
}

export interface Offers {
  stream: string[];
  rent: string[];
  buy: string[];
  free: string[];
}

export async function fetchOffers(id: string, country: string): Promise<Offers> {
  const f = `offers(country:$country, platform: WEB){ monetizationType package{ clearName } }`;
  const d = await gql<{ node: { offers?: { monetizationType: string; package: { clearName: string } }[] } | null }>(
    `query($id:ID!,$country:Country!){ node(id:$id){ ... on Movie { ${f} } ... on Show { ${f} } } }`,
    { id, country },
  );
  const out: Offers = { stream: [], rent: [], buy: [], free: [] };
  const add = (a: string[], n: string) => {
    if (!a.includes(n) && a.length < 10) a.push(n);
  };
  for (const o of d.node?.offers || []) {
    const n = o.package.clearName;
    if (o.monetizationType === 'FLATRATE' || o.monetizationType === 'FLATRATE_AND_BUY') add(out.stream, n);
    else if (o.monetizationType === 'RENT') add(out.rent, n);
    else if (o.monetizationType === 'BUY') add(out.buy, n);
    else add(out.free, n);
  }
  return out;
}

export function seedFor(spec: Spec): Title[] {
  const want = spec.types.map((t) => (t === 'SHOW' ? 'S' : 'M'));
  let a = SEED.filter((t) => want.includes(t.k));
  if (spec.genres?.length) {
    const b = a.filter((t) => t.g.some((x) => spec.genres!.includes(x)));
    if (b.length >= 6) a = b;
  }
  if (spec.yMin) a = a.filter((t) => t.y >= spec.yMin! - 3);
  if (spec.imdbMin) a = a.filter((t) => t.r >= spec.imdbMin!);
  if (spec.q) {
    const q = spec.q.toLowerCase();
    const b = a.filter((t) => t.t.toLowerCase().includes(q));
    if (b.length) a = b;
  }
  return a;
}
