import { useState } from 'react';
import { COUNTRIES } from '../lib/jw';
import { resetAll, setSetting, useStore } from '../lib/store';
import type { Settings } from '../lib/store';
import { BACK_NAMES, THEMES } from '../lib/theme';
import { fmtNum, fmtRt } from '../lib/scoring';
import { sfx } from '../lib/audio';
import { Btn, Hints, MenuList } from '../ui/kit';
import type { Row } from '../ui/kit';

const cyc = <T,>(arr: T[], v: T, d: number) => arr[(arr.indexOf(v) + d + arr.length) % arr.length];
const TABS = ['Game', 'Look', 'System'];

export function OptionsPanel({ onClose }: { onClose: () => void }) {
  const s = useStore((x) => x.s);
  const stats = useStore((x) => x.stats);
  const hist = useStore((x) => x.hist);
  const watch = useStore((x) => x.watch);
  const [tab, setTab] = useState(0);
  const [armed, setArmed] = useState(false);

  const pick = <K extends keyof Settings>(k: K, arr: Settings[K][], label: (v: Settings[K]) => string, name: string, sub?: string): Row => ({
    key: k,
    label: name,
    sub,
    value: label(s[k]),
    onLeft: () => setSetting(k, cyc(arr, s[k], -1)),
    onRight: () => setSetting(k, cyc(arr, s[k], 1)),
  });
  const onoff = (k: 'edition' | 'juice' | 'low' | 'hide', name: string, sub?: string): Row => ({
    key: k, label: name, sub, value: s[k] ? 'ON' : 'OFF', onOk: () => setSetting(k, !s[k]),
  });
  const range = (n: number, a: number) => Array.from({ length: n }, (_, i) => i + a);

  const game: Row[] = [
    pick('rules', ['casual', 'rogue'], (v) => (v === 'casual' ? 'Casual' : 'Roguelike'), 'Rules', 'Roguelike: 4 hands, 3 discards, blind goals'),
    pick('hand', range(6, 5), String, 'Hand size'),
    pick('limit', range(5, 1), String, 'Cards per play'),
    pick('country', COUNTRIES, String, 'Region', 'Streaming availability + language'),
    pick('content', ['M', 'S', 'B'], (v) => (v === 'M' ? 'Movies' : v === 'S' ? 'TV Shows' : 'Both'), 'Content', 'Applies to the built-in decks'),
    onoff('hide', 'Hide watched', 'Skip titles in your history'),
  ];
  const look: Row[] = [
    pick('style', ['frame', 'full', 'text'], (v) => (v === 'frame' ? 'Framed' : v === 'full' ? 'Full poster' : 'Text only'), 'Card style', 'Text only uses almost no memory'),
    onoff('edition', 'Card editions', 'Foil · Holo · Polychrome · Negative'),
    pick('back', [-1, ...BACK_NAMES.map((_, i) => i)], (v) => (v < 0 ? 'Per deck' : BACK_NAMES[v]), 'Card back'),
    pick('theme', THEMES.map((_, i) => i), (v) => THEMES[v].name, 'Background colours'),
    pick('bg', ['live', 'slow', 'static'], (v) => (v === 'live' ? 'Swirling' : v === 'slow' ? 'Slow' : 'Static'), 'Background motion'),
    pick('crt', [0, 1, 2, 3], (v) => ['Off', 'Low', 'Medium', 'High'][v], 'CRT filter'),
    onoff('juice', 'Juice', 'Idle card sway + tilt'),
  ];
  const sys: Row[] = [
    pick('vol', range(11, 0), (v) => (v === 0 ? 'Mute' : String(v)), 'Volume'),
    onoff('low', 'Low-memory mode', 'Smaller bg, 15fps, no card effects'),
    {
      key: 'proxy', label: 'API endpoint', sub: 'Blank = JustWatch direct. Set a CORS proxy if live data is blocked',
      value: s.proxy ? 'Custom' : 'Default',
      onOk: () => {
        const v = window.prompt('GraphQL endpoint (blank for default)', s.proxy || 'https://apis.justwatch.com/graphql');
        if (v !== null) setSetting('proxy', v.trim() === 'https://apis.justwatch.com/graphql' ? '' : v.trim());
      },
    },
    {
      key: 'stat', label: 'Lifetime', sub: `${hist.length} watched · ${watch.length} stashed · ${fmtRt(hist.reduce((a, h) => a + h.rt, 0))} screen time`,
      value: `Best ${fmtNum(stats.best)}`,
    },
    {
      key: 'reset', label: armed ? 'Really erase? Press again' : 'Erase history & watchlist', tone: 'red',
      onOk: () => {
        if (!armed) { setArmed(true); sfx('deny'); setTimeout(() => setArmed(false), 3000); }
        else { resetAll(); setArmed(false); sfx('lose'); }
      },
    },
  ];
  const rows = [game, look, sys][tab];

  return (
    <div className="optp panel">
      <h2 className="mtitle">Options</h2>
      <div className="tabs">
        {TABS.map((t, i) => (
          <Btn key={t} tone={i === tab ? 'orange' : 'grey'} small onClick={() => setTab(i)}>{t}</Btn>
        ))}
      </div>
      <MenuList
        key={tab}
        rows={rows}
        onBack={() => { sfx('back'); onClose(); }}
        onPrev={() => setTab((t) => (t + 2) % 3)}
        onNext={() => setTab((t) => (t + 1) % 3)}
      />
      <div className="dbtns">
        <Btn tone="orange" onClick={onClose}>Back</Btn>
      </div>
      <Hints items={[['↑↓', 'Move'], ['←→', 'Change'], ['Q/E', 'Tab'], ['Esc', 'Back']]} />
    </div>
  );
}
