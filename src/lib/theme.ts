// Balatro palette
export const C = {
  red: '#fe5f55',
  redD: '#a8352e',
  blue: '#009dff',
  blueD: '#0a5f99',
  green: '#4bc292',
  greenD: '#2a7a5a',
  orange: '#fda200',
  orangeD: '#a56a00',
  gold: '#eac058',
  purple: '#8867a5',
  purpleD: '#553f6e',
  black: '#374244',
  blackD: '#1e2b2d',
  lblack: '#4f6367',
  grey: '#5f7377',
};

// deck back colour pairs [main, secondary]
export const BACKS: [string, string][] = [
  ['#c8382f', '#f2c8a0'],
  ['#1a7fc4', '#bfe3ff'],
  ['#d9a82b', '#fff0b3'],
  ['#2f9e73', '#c9f5e0'],
  ['#3b4a4d', '#9fb3b8'],
  ['#7a52a3', '#e2cdf5'],
  ['#d4528a', '#ffd3e6'],
  ['#e07b1f', '#ffe0b8'],
];
export const BACK_NAMES = ['Red', 'Blue', 'Yellow', 'Green', 'Black', 'Purple', 'Pink', 'Orange'];
export const PATTERNS = ['Stripes', 'Checker', 'Dots', 'Grid', 'Diamonds', 'Rays', 'Waves', 'Plain'];

// background palettes [c1, c2, c3]
export const THEMES: { name: string; c: [string, string, string] | null }[] = [
  { name: 'Auto', c: null },
  { name: 'Classic', c: ['#de4440', '#006bb4', '#162325'] },
  { name: 'Ember', c: ['#ff7a1a', '#8a1c1c', '#1c0f0a'] },
  { name: 'Ocean', c: ['#17b6c9', '#143d8c', '#08141f'] },
  { name: 'Toxic', c: ['#7ddc4a', '#0f6b52', '#0b1a12'] },
  { name: 'Royal', c: ['#b06ad6', '#2b2a8f', '#120c20'] },
  { name: 'Bubblegum', c: ['#ff6fae', '#6a4bd6', '#1e1030'] },
  { name: 'Mono', c: ['#9aa7aa', '#3a4648', '#0c1213'] },
];

export const SCREEN_BG: [string, string, string] = ['#de4440', '#006bb4', '#162325'];

export const GENRES: Record<string, { n: string; c: string }> = {
  act: { n: 'Action', c: '#c8382f' },
  ani: { n: 'Animation', c: '#d9a82b' },
  cmy: { n: 'Comedy', c: '#e07b1f' },
  crm: { n: 'Crime', c: '#5f7377' },
  doc: { n: 'Docu', c: '#4f7f8a' },
  drm: { n: 'Drama', c: '#7a52a3' },
  eur: { n: 'Euro', c: '#3d6fb0' },
  fml: { n: 'Family', c: '#2f9e73' },
  fnt: { n: 'Fantasy', c: '#a14fc4' },
  hst: { n: 'History', c: '#8a6a3b' },
  hrr: { n: 'Horror', c: '#7d1f2a' },
  msc: { n: 'Music', c: '#d4528a' },
  rma: { n: 'Romance', c: '#e0508a' },
  scf: { n: 'Sci-Fi', c: '#1a7fc4' },
  spt: { n: 'Sport', c: '#3a8f3a' },
  trl: { n: 'Thriller', c: '#3b4a4d' },
  war: { n: 'War', c: '#6b6b3a' },
  wsn: { n: 'Western', c: '#a0642b' },
  rly: { n: 'Reality', c: '#c0709a' },
};
export const GENRE_KEYS = Object.keys(GENRES);
export const gName = (k: string) => GENRES[k]?.n ?? k.toUpperCase();
export const gCol = (k: string) => GENRES[k]?.c ?? '#5f7377';

export const hex3 = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

export function shade(h: string, k: number): string {
  const [r, g, b] = hex3(h).map((v) => Math.max(0, Math.min(255, Math.round(v * 255 * k))));
  return `rgb(${r},${g},${b})`;
}

export const hexShade = (h: string, k: number): string =>
  '#' + hex3(h).map((v) => Math.round(Math.max(0, Math.min(1, v * k)) * 255).toString(16).padStart(2, '0')).join('');
