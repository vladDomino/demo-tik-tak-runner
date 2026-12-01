import { prefs } from './storage';

// Чиптюн-звуки синтезируются WebAudio — никаких файлов и лицензий.
let ctx: AudioContext | null = null;
let muted = prefs.get('muted', false);

/** iOS/Android разрешают звук только после жеста пользователя. */
export function unlockAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(v: boolean): void {
  muted = v;
  prefs.set('muted', v);
}

function tone(from: number, to: number, dur: number, type: OscillatorType = 'square', vol = 0.06, delay = 0): void {
  if (muted || !ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  osc.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Тон драже чуть зависит от вкуса — сбор серии звучит как мелодия. */
const DRAGEE_NOTES = [1047, 1175, 1319, 1397, 1568, 1760];

export const sfx = {
  jump: () => tone(300, 620, 0.12),
  dragee: (flavor: number) => {
    const n = DRAGEE_NOTES[flavor % DRAGEE_NOTES.length];
    tone(n, n, 0.05, 'square', 0.045);
    tone(n * 1.5, n * 1.5, 0.09, 'square', 0.035, 0.045);
  },
  hit: () => tone(240, 50, 0.4, 'sawtooth', 0.09),
  level: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.07, i * 0.08));
  },
  click: () => tone(520, 520, 0.04, 'square', 0.03),
};
