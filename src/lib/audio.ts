import { getState } from './store';

// Tiny WebAudio synth – zero audio assets, zero decoded buffers.
let ctx: AudioContext | null = null;

export function unlockAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, when = 0, slide = 0) {
  if (!ctx) return;
  const v = getState().s.vol / 10;
  if (v <= 0) return;
  const t0 = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol * v * 0.5, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export type Sfx = 'click' | 'tap' | 'untap' | 'deny' | 'deal' | 'chip' | 'mult' | 'win' | 'lose' | 'back' | 'flip' | 'coin';

export function sfx(name: Sfx, n = 0) {
  if (!ctx) return;
  switch (name) {
    case 'click':
      tone(520, 0.07, 'square', 0.4);
      tone(780, 0.08, 'square', 0.3, 0.04);
      break;
    case 'back':
      tone(420, 0.08, 'square', 0.35);
      tone(280, 0.1, 'square', 0.3, 0.05);
      break;
    case 'tap':
      tone(330 * Math.pow(1.0595, n * 2), 0.09, 'triangle', 0.6);
      break;
    case 'untap':
      tone(260, 0.08, 'triangle', 0.5, 0, 0.7);
      break;
    case 'deny':
      tone(130, 0.18, 'sawtooth', 0.35, 0, 0.6);
      break;
    case 'deal':
      tone(900, 0.04, 'square', 0.15, 0, 0.5);
      break;
    case 'flip':
      tone(600, 0.06, 'triangle', 0.4, 0, 1.8);
      break;
    case 'chip':
      tone(660 * Math.pow(1.0595, n * 2), 0.12, 'square', 0.35);
      tone(990 * Math.pow(1.0595, n * 2), 0.14, 'triangle', 0.3, 0.05);
      break;
    case 'mult':
      tone(300, 0.2, 'sawtooth', 0.35, 0, 2.2);
      break;
    case 'coin':
      tone(1200, 0.08, 'square', 0.3);
      tone(1600, 0.16, 'square', 0.3, 0.07);
      break;
    case 'win':
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 'square', 0.35, i * 0.09));
      break;
    case 'lose':
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'sawtooth', 0.3, i * 0.14));
      break;
  }
}
