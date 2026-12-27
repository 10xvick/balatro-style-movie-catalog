import { useSyncExternalStore } from 'react';
import type { Hist, Spec, Title } from './types';

export interface Settings {
  rules: 'casual' | 'rogue';
  hand: number;
  limit: number;
  country: string;
  content: 'M' | 'S' | 'B';
  style: 'frame' | 'full' | 'text';
  edition: boolean;
  back: number;
  theme: number;
  crt: number;
  bg: 'live' | 'slow' | 'static';
  low: boolean;
  juice: boolean;
  vol: number;
  hide: boolean;
  proxy: string;
}

export interface CustomDeck {
  id: string;
  name: string;
  spec: Spec;
  col: number;
  pat: number;
}

export interface Stats {
  best: number;
  total: number;
  ante: number;
  discards: number;
}

export interface State {
  s: Settings;
  watch: Title[];
  hist: Hist[];
  custom: CustomDeck[];
  stats: Stats;
  last: string;
}

const KEY = 'cinematro.v1';
const HIST_CAP = 250;
const WATCH_CAP = 300;

const nav = navigator as Navigator & { deviceMemory?: number };
const lowDevice = (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) || (nav.hardwareConcurrency || 8) <= 2;

const DEFAULTS: State = {
  s: {
    rules: 'casual', hand: lowDevice ? 6 : 8, limit: 5, country: 'US', content: 'M', style: 'frame', edition: true,
    back: -1, theme: 0, crt: 1, bg: 'live', low: lowDevice, juice: true, vol: 6, hide: true, proxy: '',
  },
  watch: [],
  hist: [],
  custom: [],
  stats: { best: 0, total: 0, ante: 1, discards: 0 },
  last: 'trending',
};

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const j = JSON.parse(raw);
      return { ...DEFAULTS, ...j, s: { ...DEFAULTS.s, ...j.s }, stats: { ...DEFAULTS.stats, ...j.stats } };
    }
  } catch {
    /* ignore */
  }
  return DEFAULTS;
}

let state: State = load();
const subs = new Set<() => void>();
let timer = 0;

function save() {
  clearTimeout(timer);
  timer = window.setTimeout(flush, 350);
}
function flush() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* quota */
  }
}
document.addEventListener('visibilitychange', () => document.hidden && flush());

export const getState = () => state;
export function update(fn: (s: State) => State) {
  state = fn(state);
  subs.forEach((f) => f());
  save();
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state));
}

export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  update((s) => ({ ...s, s: { ...s.s, [k]: v } }));
}

const slim = (t: Title): Title => ({ id: t.id, t: t.t, y: t.y, p: t.p, r: t.r, v: t.v, rt: t.rt, g: t.g, d: t.d, k: t.k, u: t.u });

export const inWatch = (id: string) => state.watch.some((t) => t.id === id);
export const inHist = (id: string) => state.hist.some((t) => t.id === id);

export function addWatch(ts: Title[]) {
  update((s) => {
    const have = new Set(s.watch.map((t) => t.id));
    const add = ts.filter((t) => !have.has(t.id)).map(slim);
    return { ...s, watch: [...add, ...s.watch].slice(0, WATCH_CAP) };
  });
}
export function removeWatch(ids: string[]) {
  update((s) => ({ ...s, watch: s.watch.filter((t) => !ids.includes(t.id)) }));
}
export function markWatched(ts: Title[]) {
  const at = Date.now();
  update((s) => {
    const ids = new Set(ts.map((t) => t.id));
    const rest = s.hist.filter((h) => !ids.has(h.id));
    const add: Hist[] = ts.map((t) => ({ ...slim(t), at }));
    return { ...s, hist: [...add, ...rest].slice(0, HIST_CAP), watch: s.watch.filter((t) => !ids.has(t.id)) };
  });
}
export function unwatch(ids: string[]) {
  update((s) => ({ ...s, hist: s.hist.filter((t) => !ids.includes(t.id)) }));
}
export function addStats(p: Partial<Stats>) {
  update((s) => ({
    ...s,
    stats: {
      ...s.stats,
      best: Math.max(s.stats.best, p.best || 0),
      total: s.stats.total + (p.total || 0),
      discards: s.stats.discards + (p.discards || 0),
      ante: Math.max(s.stats.ante, p.ante || 0),
    },
  }));
}
export function saveCustom(d: CustomDeck) {
  update((s) => ({ ...s, custom: [...s.custom.filter((c) => c.id !== d.id), d].slice(-8) }));
}
export function delCustom(id: string) {
  update((s) => ({ ...s, custom: s.custom.filter((c) => c.id !== id) }));
}
export function setLast(id: string) {
  update((s) => ({ ...s, last: id }));
}
export function resetAll() {
  update((s) => ({ ...DEFAULTS, s: s.s, custom: s.custom }));
}
