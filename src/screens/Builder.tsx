import { useState } from 'react';
import { saveCustom, getState } from '../lib/store';
import type { CustomDeck } from '../lib/store';
import { BACKS, BACK_NAMES, GENRE_KEYS, PATTERNS, gCol, gName } from '../lib/theme';
import { CardBack } from '../gfx/Card';
import { sfx } from '../lib/audio';
import { Btn, MenuList, Hints } from '../ui/kit';
import type { Row } from '../ui/kit';
import type { Sort } from '../lib/types';

const YEARS = [0, 1950, 1970, 1980, 1990, 2000, 2005, 2010, 2015, 2020, new Date().getFullYear()];
const RATES = [0, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9];
const SORTS: Sort[] = ['POPULAR', 'TRENDING', 'RANDOM'];
const KINDS = ['M', 'S', 'B'] as const;
const cyc = <T,>(a: T[], v: T, d: number) => a[(a.indexOf(v) + d + a.length) % a.length];

export function Builder({ editId, onDone, onCancel }: { editId?: string; onDone: (id: string, play: boolean) => void; onCancel: () => void }) {
  const ex = getState().custom.find((c) => c.id === editId);
  const [name, setName] = useState(ex?.name || 'My Deck');
  const [kind, setKind] = useState<(typeof KINDS)[number]>(ex ? (ex.spec.types.length > 1 ? 'B' : ex.spec.types[0] === 'SHOW' ? 'S' : 'M') : 'M');
  const [genres, setGenres] = useState<string[]>(ex?.spec.genres || []);
  const [gi, setGi] = useState(0);
  const [yMin, setYMin] = useState(ex?.spec.yMin || 0);
  const [yMax, setYMax] = useState(ex?.spec.yMax || 0);
  const [imdb, setImdb] = useState(ex?.spec.imdbMin || 0);
  const [sort, setSort] = useState<Sort>(ex?.spec.sort || 'POPULAR');
  const [col, setCol] = useState(ex?.col ?? 5);
  const [pat, setPat] = useState(ex?.pat ?? 0);

  const toggleG = (g: string) => {
    sfx('tap', genres.length);
    setGenres((a) => (a.includes(g) ? a.filter((x) => x !== g) : [...a, g].slice(-4)));
  };

  const save = (play: boolean) => {
    const id = ex?.id || 'c' + Date.now().toString(36);
    const d: CustomDeck = {
      id, name: name.trim() || 'Custom Deck', col, pat,
      spec: {
        types: kind === 'M' ? ['MOVIE'] : kind === 'S' ? ['SHOW'] : ['MOVIE', 'SHOW'],
        sort, genres: genres.length ? genres : undefined,
        yMin: yMin || undefined, yMax: yMax || undefined, imdbMin: imdb || undefined,
      },
    };
    saveCustom(d);
    onDone(id, play);
  };

  const rows: Row[] = [
    {
      key: 'name', label: 'Name',
      render: (
        <input className="sinput inl" value={name} maxLength={18} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} onClick={(e) => e.stopPropagation()} />
      ),
      onOk: () => (document.querySelector('.inl') as HTMLInputElement | null)?.focus(),
    },
    {
      key: 'kind', label: 'Type', value: kind === 'M' ? 'Movies' : kind === 'S' ? 'TV Shows' : 'Both',
      onLeft: () => setKind(cyc([...KINDS], kind, -1)), onRight: () => setKind(cyc([...KINDS], kind, 1)),
    },
    {
      key: 'genre', label: 'Genres', sub: genres.length ? `${genres.length}/4 picked` : 'Any (pick up to 4)',
      onLeft: () => setGi((g) => (g + GENRE_KEYS.length - 1) % GENRE_KEYS.length),
      onRight: () => setGi((g) => (g + 1) % GENRE_KEYS.length),
      onOk: () => toggleG(GENRE_KEYS[gi]),
      render: (
        <div className="gchips" onClick={(e) => e.stopPropagation()}>
          {GENRE_KEYS.map((g, k) => (
            <button key={g} className={`gchip ${genres.includes(g) ? 'on' : ''} ${k === gi ? 'at' : ''}`}
              style={genres.includes(g) ? { background: gCol(g) } : undefined}
              onClick={() => { setGi(k); toggleG(g); }}>{gName(g)}</button>
          ))}
        </div>
      ),
    },
    {
      key: 'ymin', label: 'Released from', value: yMin || 'Any',
      onLeft: () => setYMin(cyc(YEARS, yMin, -1)), onRight: () => setYMin(cyc(YEARS, yMin, 1)),
    },
    {
      key: 'ymax', label: 'Released until', value: yMax || 'Now',
      onLeft: () => setYMax(cyc(YEARS, yMax, -1)), onRight: () => setYMax(cyc(YEARS, yMax, 1)),
    },
    {
      key: 'imdb', label: 'Min IMDb', value: imdb ? imdb.toFixed(1) : 'Any',
      onLeft: () => setImdb(cyc(RATES, imdb, -1)), onRight: () => setImdb(cyc(RATES, imdb, 1)),
    },
    {
      key: 'sort', label: 'Order', value: sort === 'POPULAR' ? 'Popular' : sort === 'TRENDING' ? 'Trending' : 'Random',
      onLeft: () => setSort(cyc(SORTS, sort, -1)), onRight: () => setSort(cyc(SORTS, sort, 1)),
    },
    {
      key: 'col', label: 'Back colour', value: BACK_NAMES[col],
      onLeft: () => setCol((col + 7) % 8), onRight: () => setCol((col + 1) % 8),
    },
    {
      key: 'pat', label: 'Back pattern', value: PATTERNS[pat],
      onLeft: () => setPat((pat + 7) % 8), onRight: () => setPat((pat + 1) % 8),
    },
    { key: 'sp', label: 'Save & play', tone: 'green', onOk: () => save(true) },
    { key: 's', label: 'Save', tone: 'blue', onOk: () => save(false) },
    { key: 'c', label: 'Cancel', tone: 'red', onOk: onCancel },
  ];

  return (
    <div className="builder scr">
      <div className="bprev">
        <CardBack col={col} pat={pat} tilt />
        <div className="bpname" style={{ background: BACKS[col][0] }}>{name || 'Custom Deck'}</div>
      </div>
      <div className="panel bform">
        <h2 className="mtitle">Deck builder</h2>
        <MenuList rows={rows} onBack={onCancel} />
        <div className="dbtns">
          <Btn tone="green" onClick={() => save(true)}>Save & play</Btn>
          <Btn tone="red" onClick={onCancel}>Cancel</Btn>
        </div>
        <Hints items={[['↑↓', 'Move'], ['←→', 'Change'], ['Enter', 'Toggle'], ['Esc', 'Cancel']]} />
      </div>
    </div>
  );
}
