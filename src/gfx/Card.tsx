import { memo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Title } from '../lib/types';
import { edition } from '../lib/scoring';
import { BACKS, gCol, gName, shade } from '../lib/theme';
import { posterUrl } from '../lib/jw';
import { useStore } from '../lib/store';

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Pointer-driven 3D tilt written straight to CSS vars (no React re-render). */
export function useTilt(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const on = (e: React.PointerEvent) => {
    if (!enabled || e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', `${(x * 22).toFixed(1)}deg`);
    el.style.setProperty('--rx', `${(-y * 22).toFixed(1)}deg`);
  };
  const off = () => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--rx', '0deg');
  };
  return { ref, onPointerMove: on, onPointerLeave: off };
}

interface CardProps {
  t: Title;
  tilt?: boolean;
  size?: 166 | 332;
  className?: string;
  style?: CSSProperties;
  ed?: boolean;
}

export const Card = memo(function Card({ t, tilt = false, size = 166, className = '', style, ed = true }: CardProps) {
  const st = useStore((s) => s.s.style);
  const showEd = useStore((s) => s.s.edition) && ed;
  const [bad, setBad] = useState(false);
  const tl = useTilt(tilt);
  const e = showEd ? edition(t) : '';
  const g0 = t.g[0];
  const h = hash(t.id);
  const noArt = st === 'text' || bad;
  const fb: CSSProperties | undefined = noArt
    ? { background: `linear-gradient(${(h % 180) + 90}deg, ${shade(gCol(g0 || 'x'), 0.9)}, ${shade(gCol(t.g[1] || g0 || 'y'), 0.45)})` }
    : undefined;
  return (
    <div className={`card ed-${e || 'none'} st-${st} ${className}`} style={style}>
      <div className="card-in" ref={tl.ref} onPointerMove={tl.onPointerMove} onPointerLeave={tl.onPointerLeave}>
        <div className="face" style={fb}>
          {!noArt && (
            <img
              className="art"
              src={posterUrl(t.p, size)}
              alt=""
              draggable={false}
              decoding="async"
              loading="lazy"
              onError={() => setBad(true)}
            />
          )}
          {noArt && <div className="bigt">{t.t}</div>}
          <div className="shade" />
          <div className="tl">
            <b>{t.r > 0 ? t.r.toFixed(1) : '--'}</b>
            {g0 && (
              <i className="gtag" style={{ background: gCol(g0) }}>
                {gName(g0).slice(0, 5)}
              </i>
            )}
          </div>
          <div className="tr">{t.y || ''}</div>
          {!noArt && <div className="ttl">{t.t}</div>}
          {e && <div className={`fx fx-${e}`} />}
        </div>
      </div>
    </div>
  );
});

const EMBLEM = (
  <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="emblem">
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <circle cx="8" cy="8" r="1.6" fill="currentColor" />
    {[0, 72, 144, 216, 288].map((a) => (
      <circle key={a} cx={8 + 3.9 * Math.cos((a * Math.PI) / 180)} cy={8 + 3.9 * Math.sin((a * Math.PI) / 180)} r="1.3" fill="currentColor" />
    ))}
  </svg>
);

export const CardBack = memo(function CardBack({
  col, pat, className = '', style, tilt = false,
}: { col: number; pat: number; className?: string; style?: CSSProperties; tilt?: boolean }) {
  const [c1, c2] = BACKS[col % BACKS.length];
  const tl = useTilt(tilt);
  return (
    <div
      className={`card back pat-${pat % 8} ${className}`}
      style={{ ...style, ['--b1' as string]: c1, ['--b2' as string]: c2, ['--b3' as string]: shade(c1, 0.6) } as CSSProperties}
    >
      <div className="card-in" ref={tl.ref} onPointerMove={tl.onPointerMove} onPointerLeave={tl.onPointerLeave}>
        <div className="face">
          <div className="bpat" />
          <div className="bframe" />
          {EMBLEM}
        </div>
      </div>
    </div>
  );
});
