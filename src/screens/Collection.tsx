import { useEffect, useMemo, useState } from 'react';
import { Card } from '../gfx/Card';
import { edition, EDITIONS, fmtNum, fmtRt } from '../lib/scoring';
import { removeWatch, unwatch, useStore } from '../lib/store';
import type { Title } from '../lib/types';
import { useInput } from '../lib/input';
import { gCol, gName } from '../lib/theme';
import { sfx } from '../lib/audio';
import { Btn, Hints, useSize } from '../ui/kit';
import { Detail } from '../ui/Detail';

const TABS = ['Watchlist', 'History', 'Stats'];

export function Collection({ onBack }: { onBack: () => void }) {
  const watch = useStore((s) => s.watch);
  const hist = useStore((s) => s.hist);
  const stats = useStore((s) => s.stats);
  const [tab, setTab] = useState(0);
  const [page, setPage] = useState(0);
  const [ci, setCi] = useState(0);
  const [info, setInfo] = useState<Title | null>(null);
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const list: Title[] = tab === 0 ? watch : tab === 1 ? hist : [];

  // pick the grid that gives the biggest cards while showing a decent number per page
  const g = useMemo(() => {
    const gap = 12;
    let best: { cols: number; rows: number; cw: number } | null = null;
    for (let cols = 2; cols <= 9; cols++) {
      const cw = Math.min((w - (cols - 1) * gap) / cols, 220);
      if (cw < 64) continue;
      const rows = Math.max(1, Math.floor((h + gap) / (cw * 1.4 + gap)));
      const cand = { cols, rows, cw };
      if (!best) best = cand;
      else {
        const bn = best.cols * best.rows, n = cols * rows;
        if ((bn < 6 && n > bn) || (n >= 6 && bn >= 6 && cw > best.cw)) best = cand;
      }
    }
    if (!best) best = { cols: 3, rows: 1, cw: 64 };
    return best;
  }, [w, h]);
  const per = g.cols * g.rows;
  const pages = Math.max(1, Math.ceil(list.length / per));
  const pg = Math.min(page, pages - 1);
  const items = list.slice(pg * per, pg * per + per);

  useEffect(() => { setPage(0); setCi(0); }, [tab]);
  useEffect(() => { if (ci >= items.length) setCi(Math.max(0, items.length - 1)); }, [items.length, ci]);

  const changePage = (d: number) => {
    const p = Math.max(0, Math.min(pages - 1, pg + d));
    if (p !== pg) { sfx('flip'); setPage(p); }
  };
  const remove = (t: Title) => {
    sfx('untap');
    if (tab === 0) removeWatch([t.id]);
    else unwatch([t.id]);
  };

  useInput((a) => {
    if (a === 'prev') { sfx('click'); setTab((t) => (t + 2) % 3); }
    else if (a === 'next') { sfx('click'); setTab((t) => (t + 1) % 3); }
    else if (a === 'back') { sfx('back'); onBack(); }
    else if (tab === 2) return;
    else if (a === 'left') { if (ci % g.cols === 0) { if (pg > 0) { changePage(-1); setCi(Math.min(per - 1, ci + g.cols - 1)); } } else setCi(ci - 1); }
    else if (a === 'right') { if (ci % g.cols === g.cols - 1 || ci >= items.length - 1) { if (pg < pages - 1) { changePage(1); setCi(ci - (ci % g.cols)); } } else setCi(ci + 1); }
    else if (a === 'up') setCi(Math.max(0, ci - g.cols));
    else if (a === 'down') setCi(Math.min(items.length - 1, ci + g.cols));
    else if ((a === 'ok' || a === 'info') && items[ci]) { sfx('flip'); setInfo(items[ci]); }
    else if (a === 'stash' && items[ci]) remove(items[ci]);
  }, !info);

  return (
    <div className="coll scr">
      <div className="ctop">
        <div className="tabs">
          {TABS.map((t, i) => (
            <Btn key={t} tone={i === tab ? 'orange' : 'grey'} small onClick={() => setTab(i)}>
              {t}{i < 2 ? ` ${i === 0 ? watch.length : hist.length}` : ''}
            </Btn>
          ))}
        </div>
        <Btn tone="red" small onClick={onBack}>Back</Btn>
      </div>

      {tab < 2 ? (
        <>
          <div className="cgridwrap" ref={ref}>
            {items.length === 0 && (
              <div className="panel cempty">
                <h3>{tab === 0 ? 'Your watchlist is empty' : 'No history yet'}</h3>
                <p>{tab === 0 ? 'Press Stash on any card to save it for later.' : 'Play a hand to log what you watched.'}</p>
              </div>
            )}
            <div className="cgrid" style={{ gridTemplateColumns: `repeat(${g.cols}, ${g.cw}px)`, ['--cw' as string]: g.cw + 'px' }}>
              {items.map((t, k) => (
                <div key={t.id} className={`cell ${k === ci ? 'cur' : ''}`}
                  onPointerEnter={(e) => e.pointerType === 'mouse' && setCi(k)}
                  onClick={() => { setCi(k); sfx('flip'); setInfo(t); }}>
                  <Card t={t} tilt />
                  <button className="cx" title="Remove" onClick={(e) => { e.stopPropagation(); remove(t); }}>×</button>
                </div>
              ))}
            </div>
          </div>
          <div className="pager">
            <button className="arr big" disabled={pg === 0} onClick={() => changePage(-1)}>‹</button>
            <div className="dots">
              {Array.from({ length: Math.min(pages, 12) }, (_, k) => (
                <i key={k} className={k === pg ? 'on' : ''} onClick={() => setPage(k)} />
              ))}
            </div>
            <span className="pn">{pg + 1}/{pages}</span>
            <button className="arr big" disabled={pg >= pages - 1} onClick={() => changePage(1)}>›</button>
          </div>
        </>
      ) : (
        <StatsView />
      )}
      <Hints items={[['←→↑↓', 'Move'], ['Enter', 'Info'], ['G', 'Remove'], ['Q/E', 'Tab'], ['Esc', 'Back']]} />
      {info && <Detail t={info} onClose={() => setInfo(null)} />}
      <span hidden>{stats.best}</span>
    </div>
  );
}

function StatsView() {
  const hist = useStore((s) => s.hist);
  const st = useStore((s) => s.stats);
  const genres = useMemo(() => {
    const m = new Map<string, number>();
    hist.forEach((t) => t.g.slice(0, 1).forEach((g) => m.set(g, (m.get(g) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [hist]);
  const eds = useMemo(() => {
    const m: Record<string, number> = { foil: 0, holo: 0, poly: 0, neg: 0 };
    hist.forEach((t) => { const e = edition(t); if (e) m[e]++; });
    return m;
  }, [hist]);
  const max = genres[0]?.[1] || 1;
  const rows: [string, string, string][] = [
    ['Films watched', String(hist.length), 'blue'],
    ['Screen time', fmtRt(hist.reduce((a, t) => a + t.rt, 0)) || '0m', 'purple'],
    ['Best hand', fmtNum(st.best), 'red'],
    ['Lifetime score', fmtNum(st.total), 'gold'],
    ['Highest ante', String(st.ante), 'orange'],
    ['Skipped', String(st.discards), 'grey'],
  ];
  return (
    <div className="scroll statsv">
      <div className="statgrid">
        {rows.map(([l, v, c]) => (
          <div key={l} className="panel stat">
            <span className="lbl">{l}</span>
            <div className={`inset num ${c}`}>{v}</div>
          </div>
        ))}
      </div>
      <div className="panel gbars">
        <h3>Favourite genres</h3>
        {genres.length === 0 && <p className="dim">Watch something to see your taste profile.</p>}
        {genres.map(([g, n]) => (
          <div key={g} className="gbar">
            <span>{gName(g)}</span>
            <div><i style={{ width: `${(n / max) * 100}%`, background: gCol(g) }} /></div>
            <b>{n}</b>
          </div>
        ))}
      </div>
      <div className="panel gbars">
        <h3>Editions collected</h3>
        <div className="edrow">
          {(Object.keys(EDITIONS) as (keyof typeof EDITIONS)[]).map((k) => (
            <div key={k} className="tedit" data-ed={k}>{EDITIONS[k].name} ×{eds[k]}</div>
          ))}
        </div>
      </div>
    </div>
  );
}
