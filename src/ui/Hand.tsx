import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Card, CardBack } from '../gfx/Card';
import { EDITIONS, edition, fmtRt } from '../lib/scoring';
import { gCol, gName } from '../lib/theme';
import type { Title } from '../lib/types';
import { useStore } from '../lib/store';
import { rem, useSize } from './kit';

interface Props {
  cards: Title[];
  sel: string[];
  cur: number;
  busy: boolean;
  showCur: boolean;
  pileCount: string;
  deckCol: number;
  deckPat: number;
  onTap: (id: string, i: number) => void;
  onHover: (i: number) => void;
  onReorder: (c: Title[]) => void;
  onInfo: (t: Title) => void;
}

export function Tip({ t, style, arrow, onClick }: { t: Title; style?: CSSProperties; arrow?: number; onClick?: () => void }) {
  const ed = edition(t);
  return (
    <div className="tip" style={style} onClick={onClick}>
      <div className="tn">{t.t}</div>
      <div className="td">
        <div className="tmeta">
          <span className="chipb c-blue">IMDb {t.r > 0 ? t.r.toFixed(1) : 'n/a'}</span>
          {t.y > 0 && <span className="chipb c-orange">{t.y}</span>}
          {t.rt > 0 && <span className="chipb c-purple">{fmtRt(t.rt)}</span>}
        </div>
        <p>{t.d || 'No description available.'}</p>
        <div className="tgen">
          {t.g.map((g) => (
            <span key={g} className="gtag" style={{ background: gCol(g) }}>{gName(g)}</span>
          ))}
        </div>
        {ed && <div className="tedit" data-ed={ed}>{EDITIONS[ed].name}: {EDITIONS[ed].desc}</div>}
      </div>
      <div className="tcta">tap again · INFO</div>
      {arrow !== undefined && <i className="tarrow" style={{ left: arrow }} />}
    </div>
  );
}

export function Hand(p: Props) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const hs = useStore((s) => s.s.hand);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const dr = useRef<{ id: string; sx: number; sy: number; slotX: number; slotY: number; moved: boolean; i: number } | null>(null);
  const last = useRef({ id: '', t: 0 });
  const n = p.cards.length;
  const portrait = innerHeight > innerWidth * 1.25;

  // ---- geometry
  const pileW = portrait ? 0 : Math.min(h * 0.62, w * 0.14) * 1.05;
  const Wu = Math.max(0, w - pileW);
  const slots = Math.max(n, hs);
  let cw = Math.min((h / 1.34) * (5 / 7), Wu / (1 + (slots - 1) * 0.46));
  cw = Math.max(40, cw);
  const ch = cw * 1.4;
  const step = n > 1 ? Math.min(cw * 1.04, (Wu - cw) / (n - 1)) : 0;
  const x0 = (Wu - (step * (n - 1) + cw)) / 2;
  const mid = (n - 1) / 2;
  const rotStep = Math.min(2.4, 15 / Math.max(n, 1));
  const posOf = (i: number) => {
    const k = mid ? (i - mid) / mid : 0;
    return { x: x0 + step * i, y: h - ch - ch * 0.05 - (1 - k * k) * ch * 0.05, r: (i - mid) * rotStep };
  };
  const deckX = w - cw * 0.9, deckY = h - ch;

  const down = (e: React.PointerEvent, id: string, i: number) => {
    if (p.busy) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const ps = posOf(i);
    dr.current = { id, sx: e.clientX, sy: e.clientY, slotX: ps.x, slotY: ps.y, moved: false, i };
    p.onHover(i);
  };
  const move = (e: React.PointerEvent) => {
    const d = dr.current;
    if (!d) return;
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) > 9) d.moved = true;
    if (!d.moved) return;
    setDrag({ id: d.id, x: d.slotX + dx, y: d.slotY + dy });
    const target = Math.max(0, Math.min(n - 1, Math.round((d.slotX + dx - x0) / (step || 1))));
    if (target !== d.i && step > 0) {
      const a = p.cards.slice();
      const [m] = a.splice(d.i, 1);
      a.splice(target, 0, m);
      d.i = target;
      p.onReorder(a);
      p.onHover(target);
    }
  };
  const up = (e: React.PointerEvent) => {
    const d = dr.current;
    dr.current = null;
    if (!d) return;
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    if (d.moved) {
      setDrag(null);
      return;
    }
    const now = performance.now();
    if (last.current.id === d.id && now - last.current.t < 320) {
      last.current.t = 0;
      p.onInfo(p.cards[d.i]);
    } else {
      last.current = { id: d.id, t: now };
      p.onTap(d.id, d.i);
    }
  };

  const tipT = p.cur >= 0 && p.cur < n && !p.busy ? p.cards[p.cur] : null;
  let tipStyle: CSSProperties | undefined;
  let arrow = 0;
  if (tipT && w > 0) {
    const tw = Math.min(w - 8, 19 * rem());
    const cx = posOf(p.cur).x + cw / 2;
    const left = Math.max(4, Math.min(w - tw - 4, cx - tw / 2));
    arrow = cx - left - 7;
    tipStyle = { left, width: tw };
  }

  return (
    <div className={`handwrap ${p.showCur ? 'kb' : ''}`} ref={ref}>
      {w > 0 &&
        p.cards.map((t, i) => {
          const ps = posOf(i);
          const isSel = p.sel.includes(t.id);
          const isCur = i === p.cur;
          const dragging = drag?.id === t.id;
          const x = dragging ? drag!.x : ps.x;
          let y = dragging ? drag!.y : ps.y;
          if (!dragging) y -= isSel ? ch * 0.22 : isCur ? ch * 0.07 : 0;
          const tr = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${dragging ? 0 : ps.r.toFixed(2)}deg) scale(${dragging ? 1.08 : isCur ? 1.05 : 1})`;
          return (
            <div
              key={t.id}
              className={`hc ${dragging ? 'drag' : ''} ${isSel ? 'sel' : ''} ${isCur ? 'cur' : ''}`}
              style={{
                transform: tr,
                zIndex: dragging ? 100 : isCur ? 50 : i + 1,
                ['--cw' as string]: cw + 'px',
                ['--dx' as string]: deckX - ps.x + 'px',
                ['--dy' as string]: deckY - ps.y + 'px',
                ['--dl' as string]: (i % 8) * 55 + 'ms',
                ['--sd' as string]: -(i * 0.7) + 's',
              }}
              onPointerDown={(e) => down(e, t.id, i)}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => {
                dr.current = null;
                setDrag(null);
              }}
              onPointerEnter={(e) => e.pointerType === 'mouse' && p.onHover(i)}
            >
              <Card t={t} tilt />
            </div>
          );
        })}
      {tipT && tipStyle && <Tip t={tipT} style={tipStyle} arrow={arrow} onClick={() => p.onInfo(tipT)} />}
      {!portrait && w > 0 && (
        <div className="pile" style={{ ['--cw' as string]: cw * 0.92 + 'px' }}>
          <CardBack col={p.deckCol} pat={p.deckPat} className="p3" />
          <CardBack col={p.deckCol} pat={p.deckPat} className="p2" />
          <CardBack col={p.deckCol} pat={p.deckPat} className="p1" />
          <div className="pcount">{p.pileCount}</div>
        </div>
      )}
    </div>
  );
}
