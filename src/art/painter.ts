export const OUTLINE = '#1d1a26';

export function createCanvas(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

/** Рисование «по пикселям» со смещением — удобно для покадровых спрайтов. */
export class Painter {
  ox = 0;
  oy = 0;
  constructor(readonly ctx: CanvasRenderingContext2D) {}

  at(ox: number, oy: number): this {
    this.ox = ox;
    this.oy = oy;
    return this;
  }

  px(x: number, y: number, c: string): void {
    this.rect(x, y, 1, 1, c);
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    if (w <= 0 || h <= 0) return;
    this.ctx.fillStyle = c;
    this.ctx.fillRect(this.ox + x, this.oy + y, w, h);
  }

  clear(x: number, y: number, w = 1, h = 1): void {
    this.ctx.clearRect(this.ox + x, this.oy + y, w, h);
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Обводка силуэта в 1px — спрайты читаются на любом фоне. */
export function outlineRegion(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  w: number,
  h: number,
  color = OUTLINE,
): void {
  const img = ctx.getImageData(x0, y0, w, h);
  const src = img.data;
  const out = new Uint8ClampedArray(src);
  const [r, g, b] = hexToRgb(color);
  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < w && y < h && src[(y * w + x) * 4 + 3] > 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (src[i + 3] > 0) continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
        out[i] = r;
        out[i + 1] = g;
        out[i + 2] = b;
        out[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(new ImageData(out, w, h), x0, y0);
}
