import { FLAVORS } from '../core/flavors';
import { createCanvas, outlineRegion, Painter } from './painter';

/*
 * Пиксельная пачка драже. Рисунок — canvas, надписи — HTML поверх
 * (мелкий текст в пиксель-арте не читается). Заменяется картинкой дизайнера 1:1.
 */

const W = 40;
const H = 58;

/** Драже внутри пачки: смешанные вкусы показывают несколько цветов. */
const MIX: Record<string, string[]> = {
  strawberry: ['#f2709c', '#e2234f'],
  berry: ['#9447d8', '#4f5fd6', '#e2477f'],
  fruit: ['#ffd23a', '#ff8a1f', '#e53935'],
  passion: ['#ffd23a', '#9447d8', '#5fc93b'],
};

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('');
}

function packCanvas(flavor: number): HTMLCanvasElement {
  const f = FLAVORS[flavor];
  const { canvas, ctx } = createCanvas(W, H);
  const p = new Painter(ctx);

  // корпус
  p.rect(3, 8, 34, 49, f.pack);
  p.rect(3, 54, 34, 3, shade(f.pack, 0.92));
  p.rect(5, 10, 2, 42, '#ffffff');
  // крышка
  p.rect(3, 1, 34, 7, '#fdfdf8');
  p.rect(4, 0, 32, 1, '#fdfdf8');
  p.rect(3, 6, 34, 2, '#d6dbd4');
  p.rect(8, 2, 10, 1, '#ffffff');
  // овал логотипа
  for (let y = -7; y <= 7; y++) {
    const half = Math.round(13 * Math.sqrt(1 - (y * y) / 56));
    p.rect(20 - half, 17 + y, half * 2, 1, '#ffffff');
    if (Math.abs(y) < 7) {
      const inner = Math.max(0, half - 1);
      p.rect(20 - inner, 17 + y, inner * 2, 1, '#1f8a3c');
    }
  }
  // лента с названием
  p.rect(3, 26, 34, 6, f.band);
  p.rect(3, 31, 34, 1, shade(f.band, 0.82));

  // драже
  const colors = MIX[f.id] ?? [f.c];
  let k = 0;
  for (let row = 0; row < 4; row++) {
    const y = 36 + row * 5;
    const off = row % 2 ? 4 : 0;
    for (let x = 5 + off; x + 8 <= 36; x += 8) {
      const c = colors[k++ % colors.length];
      p.rect(x + 1, y, 6, 1, '#1c2b21');
      p.rect(x, y + 1, 8, 2, '#1c2b21');
      p.rect(x + 1, y + 3, 6, 1, '#1c2b21');
      p.rect(x + 1, y + 1, 6, 2, c);
      p.rect(x + 2, y + 1, 3, 1, shade(c, 1.25));
    }
  }
  outlineRegion(ctx, 0, 0, W, H, '#1c4d2e');
  return canvas;
}

const cache = new Map<number, string>();

/** DOM-элемент пачки с надписями. */
export function packEl(flavor: number): HTMLElement {
  if (!cache.has(flavor)) cache.set(flavor, packCanvas(flavor).toDataURL());
  const f = FLAVORS[flavor];
  const el = document.createElement('div');
  el.className = 'pack';
  el.innerHTML = `<img alt="" src="${cache.get(flavor)}"><span class="pack-logo">tic<br>tac</span><span class="pack-name"></span>`;
  const name = el.querySelector<HTMLElement>('.pack-name')!;
  name.textContent = f.label;
  name.style.color = f.bandText;
  if (f.label.length > 10) name.classList.add('long');
  return el;
}
