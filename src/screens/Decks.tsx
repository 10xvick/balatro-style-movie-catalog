import { useEffect, useMemo, useRef, useState } from 'react';
import { CardBack } from '../gfx/Card';
import { allDecks } from '../lib/decks';
import type { DeckDef } from '../lib/decks';
import { delCustom, setLast, useStore } from '../lib/store';
import { useInput } from '../lib/input';
import { BACKS } from '../lib/theme';
import { sfx } from '../lib/audio';
import { Btn, Hints } from '../ui/kit';

export function Decks({ onPlay, onBack, onBuild }: { onPlay: (d: DeckDef, q?: string) => void; onBack: () => void; onBuild: (id?: string) => void }) {
  const S = useStore((s) => s.s);
  const custom = useStore((s) => s.custom);
  const watch = useStore((s) => s.watch.length);
  const hist = useStore((s) => s.hist.length);
  const last = useStore((s) => s.last);
  const decks = useMemo(() => allDecks(S), [S.content, custom]); // eslint-disable-line react-hooks/exhaustive-deps
  const [i, setI] = useState(() => Math.max(0, decks.findIndex((d) => d.id === last)));
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  const sw = useRef<{ x: number; id: number } | null>(null);
  const idx = Math.min(i, decks.length - 1);
  const d = decks[idx];

  const go = (k: number) => {
    sfx('flip');
    setMsg('');
    setI(Math.max(0, Math.min(decks.length - 1, k)));
  };
  const play = () => {
    if (d.kind === 'build') return onBuild();
    if (d.kind === 'search' && q.trim().length < 2) {
      sfx('deny');
      setMsg('Type at least 2 letters');
      inp.current?.focus();
      return;
    }
    if (d.kind === 'watch' && !watch) {
      sfx('deny');
      setMsg('Your watchlist is empty. Stash some cards first!');
      return;
    }
    if (d.kind === 'hist' && !hist) {
      sfx('deny');
      setMsg('No history yet. Play a hand first!');
      return;
    }
    sfx('click');
    setLast(d.id);
    onPlay(d, q.trim());
  };

  useInput((a) => {
    if (a === 'left') go(idx - 1);
    else if (a === 'right') go(idx + 1);
    else if (a === 'ok' || a === 'play') play();
    else if (a === 'back') { sfx('back'); onBack(); }
    else if ((a === 'down' || a === 'up') && d.kind === 'search') inp.current?.focus();
    else if (a === 'stash' && d.custom) onBuild(d.id);
  });

  useEffect(() => setMsg(''), [idx]);

  const count = d.kind === 'watch' ? `${watch} cards` : d.kind === 'hist' ? `${hist} cards` : d.kind === 'build' ? 'New' : 'Live · endless';
  const col = S.back >= 0 && d.kind !== 'build' ? S.back : d.col;

  return (
    <div className="decks scr">
      <div className="dstage"
        onPointerDown={(e) => { sw.current = { x: e.clientX, id: e.pointerId }; }}
        onPointerUp={(e) => {
          const s = sw.current;
          sw.current = null;
          if (s && Math.abs(e.clientX - s.x) > 45) go(idx + (e.clientX < s.x ? 1 : -1));
        }}
      >
        <div className="carousel">
          {decks.map((x, k) => {
            const off = k - idx;
            if (Math.abs(off) > 2) return null;
            return (
              <div
                key={x.id}
                className="cslot"
                style={{
                  transform: `translateX(${off * 62}%) scale(${1 - Math.abs(off) * 0.2})`,
                  opacity: 1 - Math.abs(off) * 0.32,
                  zIndex: 10 - Math.abs(off),
                }}
                onClick={() => (off === 0 ? play() : go(k))}
              >
                <CardBack col={S.back >= 0 && x.kind !== 'build' ? S.back : x.col} pat={x.pat} tilt={off === 0} />
              </div>
            );
          })}
        </div>
        <div className="dnav">
          <button className="arr big" disabled={idx === 0} onClick={() => go(idx - 1)}>‹</button>
          <div className="dots">
            {decks.map((x, k) => (
              <i key={x.id} className={k === idx ? 'on' : ''} onClick={() => go(k)} />
            ))}
          </div>
          <button className="arr big" disabled={idx === decks.length - 1} onClick={() => go(idx + 1)}>›</button>
        </div>
      </div>

      <div className="dside">
        <div className="panel dinfop">
          <div className="dname" style={{ background: BACKS[col][0] }}>{d.name}</div>
          <div className="inset ddesc">
            <p>{d.desc}</p>
            <div className="dtags">
              <span className="chipb c-blue">{count}</span>
              {d.spec && <span className="chipb c-orange">{S.country}</span>}
              {d.kind === 'remote' && S.hide && <span className="chipb c-green">hides watched</span>}
              {d.custom && <span className="chipb c-purple">custom</span>}
            </div>
            {d.kind === 'search' && (
              <input
                ref={inp}
                className="sinput"
                placeholder="Search a title…"
                value={q}
                maxLength={40}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.stopPropagation(); play(); }
                }}
              />
            )}
            {msg && <div className="dmsg">{msg}</div>}
          </div>
        </div>
        <div className="dbtns">
          <Btn tone={d.kind === 'build' ? 'purple' : 'green'} big onClick={play}>{d.kind === 'build' ? 'Build' : 'Play'}</Btn>
          {d.custom && <Btn tone="blue" small onClick={() => onBuild(d.id)}>Edit</Btn>}
          {d.custom && <Btn tone="red" small onClick={() => { delCustom(d.id); go(idx - 1); }}>Delete</Btn>}
          <Btn tone="orange" onClick={onBack}>Back</Btn>
        </div>
        <Hints items={[['←→', 'Deck'], ['Enter', 'Play'], ['G', 'Edit custom'], ['Esc', 'Back']]} />
      </div>
    </div>
  );
}
