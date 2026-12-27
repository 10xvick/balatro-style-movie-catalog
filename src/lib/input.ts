import { useEffect, useRef, useState } from 'react';
import { unlockAudio } from './audio';

// Unified input bus: keyboard + gamepad -> abstract actions. Touch/mouse use pointer events directly.
export type Act =
  | 'left' | 'right' | 'up' | 'down' | 'ok' | 'back' | 'select' | 'play' | 'discard' | 'stash' | 'sort' | 'info' | 'prev' | 'next';

type Handler = (a: Act) => void;
const stack: Handler[] = [];

export function emit(a: Act) {
  const h = stack[stack.length - 1];
  if (h) h(a);
}

const KEYS: Record<string, Act> = {
  ArrowLeft: 'left', a: 'left', A: 'left',
  ArrowRight: 'right', d: 'right', D: 'right',
  ArrowUp: 'up', w: 'up', W: 'up',
  ArrowDown: 'down', s: 'down', S: 'down',
  Enter: 'ok', z: 'ok', Z: 'ok',
  Escape: 'back', Backspace: 'back', x: 'back', X: 'back',
  ' ': 'select',
  p: 'play', P: 'play',
  f: 'discard', F: 'discard',
  g: 'stash', G: 'stash',
  r: 'sort', R: 'sort',
  i: 'info', I: 'info', Tab: 'info',
  q: 'prev', Q: 'prev', PageUp: 'prev',
  e: 'next', E: 'next', PageDown: 'next',
};

// Context-sensitive mapping: in menus WASD / arrows navigate; in-game letters are commands.
let hintMode: 'keys' | 'touch' | 'pad' = 'touch';
const hintSubs = new Set<() => void>();
function setHint(m: typeof hintMode) {
  if (m !== hintMode) {
    hintMode = m;
    hintSubs.forEach((f) => f());
  }
}
export function useHintMode() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    hintSubs.add(f);
    return () => void hintSubs.delete(f);
  }, []);
  return hintMode;
}

let installed = false;
export function installInput() {
  if (installed) return;
  installed = true;
  window.addEventListener('keydown', (e) => {
    unlockAudio();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target as HTMLElement;
    const typing = tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA');
    const a = KEYS[e.key];
    if (typing) {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        tg.blur();
        if (a) emit(a);
        e.preventDefault();
      } else if (e.key === 'Escape') tg.blur();
      return;
    }
    if (!a) return;
    setHint('keys');
    if (e.key === 'Tab' || e.key === ' ' || e.key.startsWith('Arrow') || e.key === 'Backspace') e.preventDefault();
    emit(a);
  });
  window.addEventListener('pointerdown', (e) => {
    unlockAudio();
    if (e.pointerType !== 'mouse') setHint('touch');
  }, { passive: true });
  window.addEventListener('mousemove', () => setHint('touch'), { passive: true, once: false });

  // gamepad (polled only while one is connected)
  let raf = 0;
  const prev: Record<number, boolean> = {};
  const map: [number, Act][] = [
    [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'ok'], [1, 'back'], [2, 'stash'], [3, 'sort'],
    [4, 'discard'], [5, 'play'], [8, 'select'], [9, 'back'], [6, 'prev'], [7, 'next'],
  ];
  const poll = () => {
    const pad = (navigator.getGamepads?.() || []).find((p) => p);
    if (pad) {
      for (const [b, act] of map) {
        const down = !!pad.buttons[b]?.pressed;
        if (down && !prev[b]) {
          unlockAudio();
          setHint('pad');
          emit(act === 'ok' && stack.length ? 'ok' : act);
        }
        prev[b] = down;
      }
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      const k = (id: number, on: boolean, act: Act) => {
        if (on && !prev[id]) emit(act);
        prev[id] = on;
      };
      k(100, ax < -0.6, 'left'); k(101, ax > 0.6, 'right'); k(102, ay < -0.6, 'up'); k(103, ay > 0.6, 'down');
    }
    raf = requestAnimationFrame(poll);
  };
  window.addEventListener('gamepadconnected', () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(poll);
  });
  window.addEventListener('gamepaddisconnected', () => cancelAnimationFrame(raf));
}

/** Push a handler on the input stack – only the top-most active handler receives input. */
export function useInput(handler: Handler, active = true) {
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    if (!active) return;
    const h: Handler = (a) => ref.current(a);
    stack.push(h);
    return () => {
      const i = stack.lastIndexOf(h);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active]);
}

/** Vertical/horizontal list cursor shared by all menus. */
export function useMenuNav(
  count: number,
  o: {
    cols?: number;
    onOk?: (i: number) => void;
    onLeft?: (i: number) => void;
    onRight?: (i: number) => void;
    onBack?: () => void;
    onPrev?: () => void;
    onNext?: () => void;
    active?: boolean;
    start?: number;
  },
) {
  const [cur, setCur] = useState(o.start || 0);
  const ref = useRef(o);
  ref.current = o;
  const c = Math.min(cur, Math.max(0, count - 1));
  useInput((a) => {
    const { cols = 1, onOk, onLeft, onRight, onBack, onPrev, onNext } = ref.current;
    if (a === 'up') setCur((v) => Math.max(0, Math.min(v, count - 1) - cols));
    else if (a === 'down') setCur((v) => Math.min(count - 1, Math.min(v, count - 1) + cols));
    else if (a === 'left') {
      if (cols > 1 && !onLeft) setCur((v) => Math.max(0, v - 1));
      else onLeft?.(c);
    } else if (a === 'right') {
      if (cols > 1 && !onRight) setCur((v) => Math.min(count - 1, v + 1));
      else onRight?.(c);
    } else if (a === 'ok' || a === 'select') onOk?.(c);
    else if (a === 'back') onBack?.();
    else if (a === 'prev') onPrev?.();
    else if (a === 'next') onNext?.();
  }, o.active !== false);
  return [c, setCur] as const;
}
