import { VIEW_H, VIEW_W, GROUND_Y } from '../core/constants';
import { FLAVORS } from '../core/flavors';
import { mulberry32 } from '../core/rng';
import type { ObstacleKind } from '../core/sim';
import { OBSTACLE_SIZE } from '../core/sim';
import { createCanvas, outlineRegion, Painter } from './painter';

/** Отступ под обводку у спрайтов препятствий. */
export const PAD = 1;

export const BG = '#f2faf3';
export const INK = '#1c4d2e';
const OUT = '#1c2b21';

// ---------------------------------------------------------------- драже

/** Наклонная капсула, как на макете: строится по формуле, обводится в 1px. */
export const DRAGEE_SPRITE_W = 14;
export const DRAGEE_SPRITE_H = 9;

export function drageeCanvas(flavor: number, scale = 1): HTMLCanvasElement {
  const f = FLAVORS[flavor];
  const w = DRAGEE_SPRITE_W;
  const h = DRAGEE_SPRITE_H;
  const base = createCanvas(w, h);
  const a = -0.4; // наклон вверх-вправо
  const half = 3.6; // половина длины осевого отрезка
  const r = 2.6;
  const cos = Math.cos(a);
  const sin = Math.sin(a);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2;
      const dy = y + 0.5 - h / 2;
      const u = dx * cos + dy * sin;
      const v = -dx * sin + dy * cos;
      const cu = Math.max(-half, Math.min(half, u));
      if (Math.hypot(u - cu, v) > r) continue;
      let c = f.c;
      if (v > r * 0.4) c = f.lo;
      else if (v < -r * 0.3 && u > -half && u < half * 0.6) c = f.hi;
      base.ctx.fillStyle = c;
      base.ctx.fillRect(x, y, 1, 1);
    }
  }
  outlineRegion(base.ctx, 0, 0, w, h, OUT);
  if (scale === 1) return base.canvas;
  const { canvas, ctx } = createCanvas(w * scale, h * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(base.canvas, 0, 0, w * scale, h * scale);
  return canvas;
}

/** Все вкусы в одной ленте — кадр = вкус. */
export function drageeSheet(): { canvas: HTMLCanvasElement; fw: number; fh: number } {
  const fw = DRAGEE_SPRITE_W;
  const fh = DRAGEE_SPRITE_H;
  const { canvas, ctx } = createCanvas(fw * FLAVORS.length, fh);
  FLAVORS.forEach((_, i) => ctx.drawImage(drageeCanvas(i), i * fw, 0));
  return { canvas, fw, fh };
}

// ---------------------------------------------------------------- препятствия

function crate(p: Painter, x: number, y: number, w: number, h: number): void {
  const wood = '#c4844a';
  const dark = '#8a5426';
  const light = '#dea169';
  p.rect(x, y, w, h, wood);
  p.rect(x, y, w, 2, dark);
  p.rect(x, y + h - 2, w, 2, dark);
  p.rect(x, y, 2, h, dark);
  p.rect(x + w - 2, y, 2, h, dark);
  for (let yy = y + 5; yy < y + h - 3; yy += 4) p.rect(x + 2, yy, w - 4, 1, light);
  // диагональная распорка
  const n = Math.min(w, h) - 4;
  for (let i = 0; i < n; i++) {
    const px = x + 2 + Math.round((i * (w - 5)) / n);
    const py = y + h - 3 - i;
    p.rect(px, py, 2, 1, dark);
  }
}

function capsule(p: Painter, x: number, y: number, w: number, h: number): void {
  const c = '#5fc93b';
  const hi = '#a8ec80';
  const lo = '#2f9a1f';
  for (let r = 0; r < h; r++) {
    const k = Math.min(r, h - 1 - r);
    const ins = k === 0 ? 2 : k === 1 ? 1 : 0;
    p.rect(x + ins, y + r, w - 2 * ins, 1, r >= h - 2 ? lo : c);
  }
  p.rect(x + 3, y + 1, w - 7, 1, hi);
  p.rect(x + 2, y + 2, 2, 1, hi);
}

export function obstacleCanvas(kind: ObstacleKind): HTMLCanvasElement {
  const { w, h } = OBSTACLE_SIZE[kind];
  const { canvas, ctx } = createCanvas(w + PAD * 2, h + PAD * 2);
  const p = new Painter(ctx).at(PAD, PAD);
  switch (kind) {
    case 'crate':
      crate(p, 0, 0, 18, 18);
      break;
    case 'crateDouble':
      crate(p, 0, 0, 18, 18);
      crate(p, 16, 0, 18, 18);
      break;
    case 'crateTall':
      crate(p, 0, 0, 18, 17);
      crate(p, 0, 17, 18, 17);
      break;
    case 'barrier': {
      const leg = '#3f6650';
      const legHi = '#6c9a7d';
      for (const lx of [4, 20]) {
        p.rect(lx, 8, 4, 12, leg);
        p.rect(lx + 1, 8, 1, 12, legHi);
        p.rect(lx - 3, 20, 10, 2, leg);
      }
      for (let r = 0; r < 8; r++)
        for (let x = 0; x < 28; x++) p.px(x, r, (x + r) % 7 < 4 ? '#ff7a1a' : '#ffffff');
      p.rect(0, 0, 28, 1, '#c94f0b');
      p.rect(0, 7, 28, 1, '#c94f0b');
      p.rect(0, 0, 1, 8, '#c94f0b');
      p.rect(27, 0, 1, 8, '#c94f0b');
      break;
    }
    case 'stack':
      capsule(p, 0, 9, 13, 8);
      capsule(p, 13, 9, 13, 8);
      capsule(p, 6, 1, 14, 8);
      break;
  }
  outlineRegion(ctx, 0, 0, w + PAD * 2, h + PAD * 2, OUT);
  return canvas;
}

// ---------------------------------------------------------------- фон

/** Земля: линия с бугорками и россыпь точек. Тайл шириной в экран. */
export const GROUND_TOP = 3; // столько пикселей тайла выше линии земли
export function groundCanvas(): HTMLCanvasElement {
  const h = VIEW_H - GROUND_Y + GROUND_TOP;
  const { canvas, ctx } = createCanvas(VIEW_W, h);
  const p = new Painter(ctx).at(0, GROUND_TOP);
  const rnd = mulberry32(7);
  p.rect(0, 0, VIEW_W, 1, INK);
  for (const bx of [70, 205, 290]) {
    p.clear(bx, 0, 7, 1);
    p.px(bx, -1, INK);
    p.rect(bx + 1, -2, 5, 1, INK);
    p.px(bx + 6, -1, INK);
  }
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(rnd() * (VIEW_W - 2));
    const y = 3 + Math.floor(rnd() * (h - GROUND_TOP - 6));
    p.rect(x, y, rnd() < 0.35 ? 2 : 1, 1, rnd() < 0.5 ? INK : '#5c8f6c');
  }
  return canvas;
}

export { GROUND_Y };
