import { useMemo, useState } from 'react';
import { Card } from '../gfx/Card';
import { SEED } from '../lib/seed';
import { useStore } from '../lib/store';
import { useMenuNav } from '../lib/input';
import { sfx } from '../lib/audio';
import { Btn, Hints } from '../ui/kit';

const pick3 = () => {
  const pool = SEED.filter((t) => t.r >= 7.6 && t.k === 'M');
  const a: typeof pool = [];
  while (a.length < 3) {
    const t = pool[(Math.random() * pool.length) | 0];
    if (!a.includes(t)) a.push(t);
  }
  return a;
};

export function Title({ onPlay, onCollection, onOptions }: { onPlay: () => void; onCollection: () => void; onOptions: () => void }) {
  const hist = useStore((s) => s.hist.length);
  const watch = useStore((s) => s.watch.length);
  const best = useStore((s) => s.stats.best);
  const [seed, setSeed] = useState(0);
  const hero = useMemo(pick3, [seed]);
  const acts = [onPlay, onCollection, onOptions];
  const [cur] = useMenuNav(3, { onOk: (i) => { sfx('click'); acts[i](); } });
  const word = 'CINEMATRO'.split('');

  return (
    <div className="title scr">
      <h1 className="logo" aria-label="Cinematro">
        {word.map((c, i) => (
          <span key={i} style={{ animationDelay: `${-i * 0.23}s` }}>{c}</span>
        ))}
      </h1>
      <div className="tagline">The movie catalog roguelike</div>
      <div
        className="hero"
        onClick={() => { sfx('flip'); setSeed((s) => s + 1); }}
        title="Tap to reshuffle"
      >
        {hero.map((t, i) => (
          <div key={t.id + seed} className={`hc3 h${i}`}>
            <Card t={t} tilt />
          </div>
        ))}
      </div>
      <div className="tmenu">
        <Btn tone="blue" big cur={cur === 0} onClick={onPlay}>Play</Btn>
        <div className="trow">
          <Btn tone="green" cur={cur === 1} onClick={onCollection}>Collection</Btn>
          <Btn tone="orange" cur={cur === 2} onClick={onOptions}>Options</Btn>
        </div>
      </div>
      <div className="tstats">
        <span>{hist} watched</span>
        <span>{watch} stashed</span>
        <span>best {best.toLocaleString('en-US')}</span>
      </div>
      <Hints items={[['↑↓', 'Move'], ['Enter', 'Select']]} />
      <div className="credit">Data: JustWatch · not affiliated with Balatro</div>
    </div>
  );
}
