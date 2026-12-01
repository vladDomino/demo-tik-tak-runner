import { createCanvas, outlineRegion, Painter } from './painter';
import { COSTUMES } from './character';

/*
 * Фон забега зависит от «настроения» выбранного костюма:
 * апельсиновое — тёплый персиковый с апельсиновыми деревьями и солнцем-долькой,
 * мятное — свежий мятный с листиками, фруктовое — солнечный жёлтый с пальмами.
 */

export type ThemeId = 'mint' | 'orange' | 'fruit';

export interface Theme {
  id: ThemeId;
  bg: string;
  cloud: string;
  cloudFill: string;
  hill: string;
  hillEdge: string;
}

export const THEMES: Record<ThemeId, Theme> = {
  mint: { id: 'mint', bg: '#f2faf3', cloud: '#8fcca0', cloudFill: '#fafffa', hill: '#e2f4e6', hillEdge: '#bfe3c8' },
  orange: { id: 'orange', bg: '#fff5ea', cloud: '#f4b37c', cloudFill: '#fffaf4', hill: '#ffe6cc', hillEdge: '#f8c895' },
  fruit: { id: 'fruit', bg: '#fffbe8', cloud: '#e9c450', cloudFill: '#fffef5', hill: '#fff0b8', hillEdge: '#f1d677' },
};

export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

/** Вкус костюма → тема: 0 мята, 1 апельсин, 4 фруктовый микс. */
export function themeOfCostume(costume: number): ThemeId {
  const flavor = COSTUMES[costume]?.flavor ?? 0;
  return flavor === 1 ? 'orange' : flavor === 4 ? 'fruit' : 'mint';
}


/** Контурное облачко в цветах темы. */
export function cloudCanvas(v: number, t: Theme): HTMLCanvasElement {
  const w = v ? 26 : 38;
  const h = v ? 10 : 14;
  const { canvas, ctx } = createCanvas(w, h);
  const p = new Painter(ctx);
  const fill = t.cloudFill;
  if (v) {
    p.rect(2, 6, 22, 3, fill);
    p.rect(8, 2, 9, 5, fill);
    p.rect(10, 1, 5, 1, fill);
    p.rect(16, 4, 5, 3, fill);
  } else {
    p.rect(2, 9, 34, 4, fill);
    p.rect(6, 6, 9, 4, fill);
    p.rect(13, 2, 13, 8, fill);
    p.rect(16, 1, 7, 1, fill);
    p.rect(25, 5, 7, 5, fill);
  }
  outlineRegion(ctx, 0, 0, w, h, t.cloud);
  return canvas;
}

export const HILLS_W = 320;
export const HILLS_H = 48;

function orangeTree(p: Painter, x: number, base: number): void {
  p.rect(x + 4, base - 7, 2, 7, '#a0663a');
  for (let r = 0; r < 9; r++) {
    const k = Math.min(r, 8 - r);
    const ins = k === 0 ? 2 : k === 1 ? 1 : 0;
    p.rect(x + ins, base - 16 + r, 10 - 2 * ins, 1, '#72c27a');
  }
  p.rect(x + 1, base - 9, 8, 1, '#4fa65d');
  for (const [dx, dy] of [[2, -14], [6, -13], [3, -11], [7, -10]] as const) p.rect(x + dx, base + dy, 2, 2, '#ff8a1f');
}

function mintSprig(p: Painter, x: number, base: number): void {
  p.rect(x + 4, base - 12, 1, 12, '#4fa65d');
  for (const [dx, dy, dir] of [[0, -12, -1], [5, -9, 1], [0, -6, -1], [5, -4, 1]] as const) {
    const lx = dir < 0 ? x + dx : x + dx;
    p.rect(lx, base + dy, 4, 2, '#7fd394');
    p.rect(lx + (dir < 0 ? 1 : 0), base + dy + 2, 3, 1, '#58b56e');
  }
  p.rect(x + 3, base - 14, 3, 2, '#7fd394');
}

function palm(p: Painter, x: number, base: number): void {
  for (let i = 0; i < 16; i++) p.rect(x + 6 + Math.round(Math.sin(i / 6) * 2), base - i - 1, 2, 1, i % 3 ? '#c08a4a' : '#9a6a36');
  const top = base - 17;
  const cx = x + 7;
  for (const [dx, dy, w] of [[-7, 1, 6], [2, 1, 6], [-5, -1, 4], [2, -1, 4], [-1, -2, 3], [-8, 2, 2], [7, 2, 2]] as const)
    p.rect(cx + dx, top + dy, w, 1, '#5fc93b');
  p.rect(cx - 6, top + 2, 4, 1, '#3d9a2a');
  p.rect(cx + 3, top + 2, 4, 1, '#3d9a2a');
  p.rect(cx - 1, top + 1, 3, 2, '#8a5a2a');
}

function pineapple(p: Painter, x: number, base: number): void {
  p.rect(x + 1, base - 7, 5, 7, '#ffc928');
  p.px(x + 2, base - 5, '#d99a12');
  p.px(x + 4, base - 3, '#d99a12');
  p.px(x + 2, base - 2, '#d99a12');
  p.rect(x + 2, base - 10, 1, 3, '#5fc93b');
  p.rect(x + 4, base - 10, 1, 3, '#5fc93b');
  p.rect(x + 3, base - 11, 1, 4, '#3d9a2a');
}

/** Дальний план: мягкие холмы с декором темы. Бесшовный тайл. */
export function hillsCanvas(t: Theme): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(HILLS_W, HILLS_H);
  const p = new Painter(ctx);
  const heights: number[] = [];
  for (let x = 0; x < HILLS_W; x++) {
    const a = (x / HILLS_W) * Math.PI * 2;
    heights[x] = Math.round(14 + 6 * Math.sin(a * 2 + 0.6) + 4 * Math.sin(a * 3 + 2.1));
  }
  for (let x = 0; x < HILLS_W; x++) {
    const top = HILLS_H - heights[x];
    p.rect(x, top, 1, HILLS_H - top, t.hill);
    p.px(x, top, t.hillEdge);
    if (x > 0 && Math.abs(heights[x] - heights[x - 1]) > 0) {
      const a = HILLS_H - Math.max(heights[x], heights[x - 1]);
      const b = HILLS_H - Math.min(heights[x], heights[x - 1]);
      p.rect(x, a, 1, b - a + 1, t.hillEdge);
      p.rect(x, b + 1, 1, HILLS_H - b - 1, t.hill);
    }
  }
  const spots = [24, 92, 150, 214, 270];
  spots.forEach((sx, i) => {
    const base = HILLS_H - heights[sx + 5] + 1;
    if (t.id === 'orange') orangeTree(p, sx, base);
    else if (t.id === 'mint') mintSprig(p, sx, base);
    else if (i % 2) pineapple(p, sx + 2, base);
    else palm(p, sx, base);
  });
  return canvas;
}

/** Солнце темы: долька апельсина / жаркое солнце / мятный листик. */
export function sunCanvas(t: Theme): HTMLCanvasElement {
  const S = 26;
  const { canvas, ctx } = createCanvas(S, S);
  const p = new Painter(ctx);
  const c = S / 2;
  if (t.id === 'orange') {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d > 10) continue;
        const ang = Math.atan2(y + 0.5 - c, x + 0.5 - c);
        const seg = Math.abs(Math.sin(ang * 4)) < 0.16 && d > 2;
        p.px(x, y, d > 8.6 ? '#ff8a1f' : d > 7.4 ? '#fff4e0' : seg ? '#fff4e0' : '#ffb24d');
      }
  } else if (t.id === 'fruit') {
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        const ang = Math.atan2(y + 0.5 - c, x + 0.5 - c);
        if (d <= 7) p.px(x, y, d > 5.5 ? '#ffc928' : '#ffe066');
        else if (d > 8.5 && d < 12 && Math.abs(Math.sin(ang * 4)) < 0.22) p.px(x, y, '#ffc928');
      }
  } else {
    // большой мятный лист
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x - 3) / 20;
        const v = y - 13 + (x - 3) * 0.35;
        if (u < 0 || u > 1) continue;
        const half = 6 * Math.sin(Math.PI * u);
        if (Math.abs(v) > half) continue;
        p.px(x, y, Math.abs(v) < 0.8 ? '#58b56e' : v < 0 ? '#9fe0b0' : '#7fd394');
      }
    outlineRegion(ctx, 0, 0, S, S, '#58b56e');
    return canvas;
  }
  outlineRegion(ctx, 0, 0, S, S, t.id === 'orange' ? '#d9620c' : '#e0a512');
  return canvas;
}
