import type { Title } from './types';

export type Edition = '' | 'foil' | 'holo' | 'poly' | 'neg';

export const EDITIONS: Record<Exclude<Edition, ''>, { name: string; desc: string; chips: number; mult: number; x: number }> = {
  foil: { name: 'Foil', desc: '+50 Chips', chips: 50, mult: 0, x: 1 },
  holo: { name: 'Holographic', desc: '+10 Mult', chips: 0, mult: 10, x: 1 },
  poly: { name: 'Polychrome', desc: 'X1.5 Mult', chips: 0, mult: 0, x: 1.5 },
  neg: { name: 'Negative', desc: '+25 Chips +5 Mult', chips: 25, mult: 5, x: 1 },
};

// Rating decides rarity. Classics (pre-1970) are Negative.
export function edition(t: Title): Edition {
  if (t.y > 0 && t.y < 1970 && t.r > 0) return 'neg';
  if (t.r >= 8.5) return 'poly';
  if (t.r >= 8) return 'holo';
  if (t.r >= 7.3) return 'foil';
  return '';
}

const BASE: [string, number, number][] = [
  ['High Card', 5, 1],
  ['Pair', 10, 2],
  ['Two Pair', 20, 2],
  ['Three of a Kind', 30, 3],
  ['Full House', 40, 4],
  ['Four of a Kind', 60, 7],
  ['Genre Flush', 100, 8],
];

export const cardChips = (t: Title) => (t.r > 0 ? Math.round(t.r * 4) : 10);

export interface HandEval {
  name: string;
  chips: number;
  mult: number;
  steps: { chips: number; mult: number; x: number; ed: Edition }[];
}

export function evalHand(cards: Title[]): HandEval {
  const counts = new Map<string, number>();
  for (const c of cards) {
    const k = c.g[0] || '?';
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const s = [...counts.values()].sort((a, b) => b - a);
  const [a = 0, b = 0] = s;
  let i = 0;
  if (a >= 5) i = 6;
  else if (a === 4) i = 5;
  else if (a === 3 && b === 2) i = 4;
  else if (a === 3) i = 3;
  else if (a === 2 && b === 2) i = 2;
  else if (a === 2) i = 1;
  const steps = cards.map((c) => {
    const ed = edition(c);
    const e = ed ? EDITIONS[ed] : null;
    return { chips: cardChips(c) + (e?.chips || 0), mult: e?.mult || 0, x: e?.x || 1, ed };
  });
  return { name: BASE[i][0], chips: BASE[i][1], mult: BASE[i][2], steps };
}

const ANTE = [100, 300, 800, 2000, 5000, 11000, 20000, 35000, 50000];
export const BLINDS = ['Small Blind', 'Big Blind', 'Boss Blind'];
export const BOSS = ['The Critic', 'The Popcorn', 'The Spoiler', 'The Matinee', 'The Sequel', 'The Cut'];
export function target(ante: number, blind: number) {
  return Math.round(ANTE[Math.min(ante - 1, ANTE.length - 1)] * [1, 1.5, 2][blind] * (ante > 9 ? ante - 8 : 1));
}

export const fmtRt = (m: number) => (m <= 0 ? '' : m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`);
export const fmtNum = (n: number) => Math.round(n).toLocaleString('en-US');
