import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { sfx } from '../lib/audio';
import { useHintMode, useInput, useMenuNav } from '../lib/input';

export type Tone = 'blue' | 'red' | 'orange' | 'green' | 'gold' | 'purple' | 'grey';

export function Btn({
  tone = 'blue', cur, disabled, onClick, children, className = '', big, small, title,
}: {
  tone?: Tone; cur?: boolean; disabled?: boolean; onClick?: () => void; children: ReactNode; className?: string;
  big?: boolean; small?: boolean; title?: string;
}) {
  return (
    <button
      className={`btn b-${tone} ${cur ? 'cur' : ''} ${big ? 'big' : ''} ${small ? 'small' : ''} ${className}`}
      disabled={disabled}
      title={title}
      onClick={() => {
        if (disabled) return;
        sfx(tone === 'red' || tone === 'orange' ? 'back' : 'click');
        onClick?.();
      }}
    >
      {children}
    </button>
  );
}

export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [sz, setSz] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const f = () => setSz((o) => (o.w === el.clientWidth && o.h === el.clientHeight ? o : { w: el.clientWidth, h: el.clientHeight }));
    const ro = new ResizeObserver(f);
    ro.observe(el);
    f();
    return () => ro.disconnect();
  }, []);
  return [ref, sz] as const;
}

export function useCountUp(v: number, ms = 650) {
  const [d, setD] = useState(v);
  const from = useRef(v);
  useEffect(() => {
    const a = from.current;
    if (a === v) return;
    const t0 = performance.now();
    let raf = 0;
    const f = (now: number) => {
      const k = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      const val = a + (v - a) * e;
      setD(val);
      from.current = val;
      if (k < 1) raf = requestAnimationFrame(f);
      else from.current = v;
    };
    raf = requestAnimationFrame(f);
    return () => cancelAnimationFrame(raf);
  }, [v, ms]);
  return Math.round(d);
}

export const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;

export interface Row {
  key: string;
  label: string;
  value?: ReactNode;
  onLeft?: () => void;
  onRight?: () => void;
  onOk?: () => void;
  render?: ReactNode;
  tone?: Tone;
  sub?: string;
}

export function MenuList({ rows, onBack, onPrev, onNext, active = true, className = '' }: { rows: Row[]; onBack?: () => void; onPrev?: () => void; onNext?: () => void; active?: boolean; className?: string }) {
  const [cur, setCur] = useMenuNav(rows.length, {
    active,
    onBack,
    onPrev,
    onNext,
    onOk: (i) => {
      const r = rows[i];
      if (r.onOk) { sfx('click'); r.onOk(); } else if (r.onRight) { sfx('click'); r.onRight(); }
    },
    onLeft: (i) => { if (rows[i].onLeft) { sfx('click'); rows[i].onLeft!(); } },
    onRight: (i) => { if (rows[i].onRight) { sfx('click'); rows[i].onRight!(); } },
  });
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (ref.current?.children[cur] as HTMLElement | undefined)?.scrollIntoView({ block: 'nearest' });
  }, [cur]);
  return (
    <div className={`scroll mlist ${className}`} ref={ref}>
      {rows.map((r, i) => (
        <div
          key={r.key}
          className={`mrow ${i === cur ? 'cur' : ''} ${r.tone ? 't-' + r.tone : ''}`}
          onPointerEnter={(e) => e.pointerType === 'mouse' && setCur(i)}
          onClick={() => {
            setCur(i);
            const f = r.onOk || r.onRight;
            if (f) { sfx('click'); f(); }
          }}
        >
          <span className="lbl">
            {r.label}
            {r.sub && <small>{r.sub}</small>}
          </span>
          {r.onLeft && (
            <button className="arr" onClick={(e) => { e.stopPropagation(); setCur(i); sfx('click'); r.onLeft!(); }}>‹</button>
          )}
          {r.value !== undefined && <span className="val">{r.value}</span>}
          {r.onRight && (
            <button className="arr" onClick={(e) => { e.stopPropagation(); setCur(i); sfx('click'); r.onRight!(); }}>›</button>
          )}
          {r.render}
        </div>
      ))}
    </div>
  );
}

export function Modal({ children, onClose, className = '' }: { children: ReactNode; onClose?: () => void; className?: string }) {
  return (
    <div className="ovl" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal ${className}`}>{children}</div>
    </div>
  );
}

export function Toast({ msg, tone = 'blue' }: { msg: string | null; tone?: Tone }) {
  if (!msg) return null;
  return (
    <div className={`toast b-${tone}`} key={msg}>
      {msg}
    </div>
  );
}

export function Hints({ items }: { items: [string, string][] }) {
  const m = useHintMode();
  if (m === 'touch') return null;
  return (
    <div className="hints">
      {items.map(([k, l]) => (
        <span key={k}>
          <kbd>{m === 'pad' ? padKey(k) : k}</kbd> {l}
        </span>
      ))}
    </div>
  );
}
const PAD: Record<string, string> = { Enter: 'A', Esc: 'B', G: 'X', R: 'Y', F: 'LB', P: 'RB', Space: 'View', '←→': 'D-Pad', '↑↓': 'D-Pad' };
const padKey = (k: string) => PAD[k] || k;

/** tiny hook for screens that only need a back handler */
export function useBack(fn: () => void, active = true) {
  useInput((a) => a === 'back' && fn(), active);
}
