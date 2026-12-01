import { createCanvas, outlineRegion, Painter } from './painter';

/*
 * Герой рисуется кодом по слоям (как «бумажная кукла»): кожа, причёска, обувь, костюм.
 * Любая комбинация собирается в спрайт-лист без единого файла.
 * Когда дизайнер нарисует настоящие спрайты, они заменят эти функции по тем же ключам.
 */

export interface Outfit {
  /** 0 — мальчик, 1 — девочка. */
  gender: number;
  skin: number;
  hair: number;
  shoes: number;
  costume: number;
}

type CostumeKind = 'track' | 'polo' | 'dress' | 'hawaii';

export interface Costume {
  name: string;
  /** Подпись коллекции: спорт / лето. */
  tag: string;
  /** Вкус (индекс FLAVORS), чья пачка изображена рядом. */
  flavor: number;
  kind: CostumeKind;
  main: string;
  dark: string;
  accent: string;
  stripe: string;
  pants: string;
  pantsDark: string;
}

export const COSTUMES: Costume[] = [
  {
    name: 'Апельсиновое настроение', tag: 'Спорт', flavor: 1, kind: 'track',
    main: '#ff8a1f', dark: '#d9620c', accent: '#2e9e3a', stripe: '#ffffff', pants: '#ff8a1f', pantsDark: '#d9620c',
  },
  {
    name: 'Мятное настроение', tag: 'Спорт', flavor: 0, kind: 'track',
    main: '#f7f9f5', dark: '#c8d8cc', accent: '#2fa04a', stripe: '#2fa04a', pants: '#f7f9f5', pantsDark: '#c8d8cc',
  },
  {
    name: 'Фруктовое настроение', tag: 'Спорт', flavor: 4, kind: 'track',
    main: '#ffd23a', dark: '#dba60f', accent: '#e53935', stripe: '#ffffff', pants: '#e53935', pantsDark: '#b3241f',
  },
  {
    name: 'Апельсиновое настроение', tag: 'Лето', flavor: 1, kind: 'polo',
    main: '#ff8a1f', dark: '#d9620c', accent: '#ffffff', stripe: '#ffffff', pants: '#ff8a1f', pantsDark: '#d9620c',
  },
  {
    name: 'Мятное настроение', tag: 'Лето', flavor: 0, kind: 'dress',
    main: '#a9e8ba', dark: '#71c68b', accent: '#2fa04a', stripe: '#ffffff', pants: '#a9e8ba', pantsDark: '#71c68b',
  },
  {
    name: 'Фруктовое настроение', tag: 'Лето', flavor: 4, kind: 'hawaii',
    main: '#ffd23a', dark: '#dba60f', accent: '#ff7a1a', stripe: '#e53935', pants: '#e53935', pantsDark: '#b3241f',
  },
];

export const SKINS = [
  { c: '#f9d7bb', s: '#e3b08d' },
  { c: '#d99c68', s: '#b97b48' },
  { c: '#8c5a3b', s: '#6a3f27' },
];

export const GENDERS = ['Мальчик', 'Девочка'];

/** Причёски по полу: индекс причёски общий, рисунок — свой. */
export const HAIRS = [
  ['Шапка', 'Волнистые', 'Кудри'],
  ['Шапка и косы', 'Длинные', 'Пышные кудри'],
];

export const SHOES = [
  { c: '#3dbb4f', d: '#24883a' },
  { c: '#ff8a1f', d: '#d9620c' },
  { c: '#ff9fc2', d: '#e06b96' },
];

export const DEFAULT_OUTFIT: Outfit = { gender: 0, skin: 1, hair: 1, shoes: 0, costume: 0 };

export function sanitizeOutfit(v: unknown): Outfit {
  const o = (v ?? {}) as Partial<Record<keyof Outfit, unknown>>;
  const pick = (x: unknown, n: number, d: number) =>
    typeof x === 'number' && Number.isInteger(x) && x >= 0 && x < n ? x : d;
  return {
    gender: pick(o.gender, GENDERS.length, DEFAULT_OUTFIT.gender),
    skin: pick(o.skin, SKINS.length, DEFAULT_OUTFIT.skin),
    hair: pick(o.hair, HAIRS[0].length, DEFAULT_OUTFIT.hair),
    shoes: pick(o.shoes, SHOES.length, DEFAULT_OUTFIT.shoes),
    costume: pick(o.costume, COSTUMES.length, DEFAULT_OUTFIT.costume),
  };
}

// ---------------------------------------------------------------- кадры

export const FRAME_W = 32;
export const FRAME_H = 44;
/** X левого края туловища в кадре — совпадает с левым краем хитбокса. */
export const FRAME_ANCHOR_X = 10;
export const FRAME = { run: [0, 1, 2, 3], jump: 4, hit: 5, stand: 6 } as const;
const FRAME_COUNT = 7;

const OUTLINE = '#1c2b21';
const EYE = '#1d1d1f';
const MOUTH = '#8a2d2d';
const BLUSH = '#f4a0a0';
const SOCK = '#ffffff';

interface LegPose {
  dx: number;
  lift: number;
}

interface Pose {
  bob: number;
  legF: LegPose;
  legB: LegPose;
  armF: number;
  armB: number;
  armsUp?: boolean;
  face: 'open' | 'happy' | 'hit';
}

const POSES: Pose[] = [
  { bob: 0, legF: { dx: 4, lift: 0 }, legB: { dx: -4, lift: 2 }, armF: -3, armB: 3, face: 'open' },
  { bob: 1, legF: { dx: 1, lift: 0 }, legB: { dx: 0, lift: 3 }, armF: -1, armB: 1, face: 'open' },
  { bob: 0, legF: { dx: -4, lift: 2 }, legB: { dx: 4, lift: 0 }, armF: 3, armB: -3, face: 'open' },
  { bob: 1, legF: { dx: 0, lift: 3 }, legB: { dx: 1, lift: 0 }, armF: 1, armB: -1, face: 'open' },
  { bob: 0, legF: { dx: 4, lift: 3 }, legB: { dx: -3, lift: 1 }, armF: 3, armB: -3, armsUp: true, face: 'happy' },
  { bob: 0, legF: { dx: 2, lift: 1 }, legB: { dx: -2, lift: 1 }, armF: 0, armB: 0, armsUp: true, face: 'hit' },
  { bob: 0, legF: { dx: 2, lift: 0 }, legB: { dx: -2, lift: 0 }, armF: 0, armB: 0, face: 'happy' },
];

/** Заливка «скруглённого» прямоугольника: profile — отступы для крайних строк. */
function blob(p: Painter, x: number, y: number, w: number, h: number, c: string, profile: number[] = [1]): void {
  for (let r = 0; r < h; r++) {
    const k = Math.min(r, h - 1 - r);
    const ins = k < profile.length ? profile[k] : 0;
    p.rect(x + ins, y + r, w - 2 * ins, 1, c);
  }
}

function drawLeg(p: Painter, x: number, leg: LegPose, o: Outfit, back: boolean): void {
  const cos = COSTUMES[o.costume];
  const skin = SKINS[o.skin];
  const shoe = SHOES[o.shoes];
  const bare = cos.kind !== 'track';
  const thigh = bare ? (back ? skin.s : skin.c) : back ? cos.pantsDark : cos.pants;
  const shin = thigh;
  const half = Math.round(leg.dx / 2);
  p.rect(x, 34, 4, 3, thigh);
  const shinTop = 37 - leg.lift;
  p.rect(x + half, shinTop, 4, Math.max(1, 41 - leg.lift - shinTop), shin);
  if (bare) p.rect(x + half, 39 - leg.lift, 4, 2, SOCK);
  else p.rect(x + half, 40 - leg.lift, 4, 1, back ? cos.dark : cos.stripe === '#ffffff' ? cos.pantsDark : cos.stripe);
  // кроссовок носком вперёд (вправо)
  const sx = x + leg.dx;
  const sy = 41 - leg.lift;
  p.rect(sx, sy, 5, 1, back ? shoe.d : shoe.c);
  p.rect(sx, sy + 1, 6, 1, back ? shoe.d : shoe.c);
  p.px(sx + 3, sy + 1, '#ffffff');
  p.rect(sx, sy + 2, 6, 1, '#ffffff');
}

function drawArm(p: Painter, x: number, swing: number, up: boolean, o: Outfit, back: boolean, bob: number): void {
  const cos = COSTUMES[o.costume];
  const skin = SKINS[o.skin];
  const sleeve = back ? cos.dark : cos.main;
  const longSleeve = cos.kind === 'track';
  const hand = back ? skin.s : skin.c;
  if (up) {
    // рука вверх-вперёд (прыжок) или вверх (удар)
    const hx = x + Math.sign(swing) * 2;
    p.rect(x, 22 + bob, 3, 4, sleeve);
    p.rect(hx, 19 + bob, 3, 3, longSleeve ? sleeve : hand);
    if (longSleeve) p.rect(hx, 19 + bob, 3, 1, cos.accent);
    p.rect(hx, 17 + bob, 3, 2, hand);
    return;
  }
  const mid = Math.round(swing / 2);
  p.rect(x, 25 + bob, 3, 3, sleeve);
  p.rect(x + mid, 28 + bob, 3, 3, longSleeve ? sleeve : hand);
  if (longSleeve) p.rect(x + mid, 30 + bob, 3, 1, back ? cos.dark : cos.accent);
  p.rect(x + swing, 31 + bob, 3, 2, hand);
}

function drawTorso(p: Painter, o: Outfit, bob: number): void {
  const c = COSTUMES[o.costume];
  const y = 24 + bob;
  switch (c.kind) {
    case 'track':
      p.rect(10, y, 12, 10 - bob, c.main);
      p.rect(10, y, 1, 10 - bob, c.dark);
      p.rect(12, y, 8, 1, c.accent);
      p.rect(14, y + 1, 4, 1, c.accent);
      p.rect(16, y + 1, 1, 8 - bob, c.stripe === '#2fa04a' ? c.accent : c.stripe);
      p.rect(19, y + 3, 2, 2, c.stripe === '#2fa04a' ? c.accent : '#ffffff');
      p.rect(10, 33, 12, 1, c.accent);
      break;
    case 'polo':
      p.rect(10, y, 12, 8, c.main);
      p.rect(10, y, 1, 8, c.dark);
      p.rect(12, y, 8, 1, '#ffffff');
      p.rect(14, y + 1, 4, 1, '#ffffff');
      p.px(16, y + 2, c.dark);
      break;
    case 'dress':
      p.rect(10, y, 12, 7, c.main);
      p.rect(12, y, 8, 1, '#ffffff');
      p.rect(10, y + 6, 12, 1, c.accent);
      break;
    case 'hawaii':
      p.rect(10, y, 12, 9, c.main);
      p.rect(10, y, 1, 9, c.dark);
      p.rect(13, y, 6, 1, '#ffffff');
      p.rect(16, y + 1, 1, 8, c.dark);
      for (const [dx, dy, col] of [[12, 2, c.accent], [19, 3, c.stripe], [14, 5, '#3dbb4f'], [20, 6, c.accent], [12, 7, c.stripe]] as const)
        p.rect(dx, y + dy, 2, 2, col);
      break;
  }
}

/** Юбка, платье или шорты — поверх бёдер. */
function drawLower(p: Painter, o: Outfit, bob: number): void {
  const c = COSTUMES[o.costume];
  if (c.kind === 'polo') {
    for (let r = 0; r < 6; r++) {
      const ins = -Math.floor(r / 2);
      p.rect(10 + ins, 32 + r, 12 - 2 * ins, 1, r === 4 ? '#ffffff' : c.main);
    }
    p.rect(13, 33, 1, 3, c.dark);
    p.rect(18, 33, 1, 3, c.dark);
  } else if (c.kind === 'dress') {
    for (let r = 0; r < 7; r++) {
      const ins = -Math.floor(r / 2);
      p.rect(10 + ins, 31 + bob + r, 12 - 2 * ins, 1, r === 5 ? c.dark : c.main);
    }
  } else if (c.kind === 'hawaii') {
    p.rect(10, 33, 12, 4, c.pants);
    p.rect(15, 35, 2, 2, c.pantsDark);
  }
}

function drawHairBack(p: Painter, o: Outfit, bob: number): void {
  const y = bob;
  if (o.gender === 1) {
    if (o.hair === 0) {
      // две косички из-под шапки
      const h = '#6b4026';
      p.rect(5, 11 + y, 6, 10, h);
      p.rect(4, 20 + y, 4, 7, h);
      p.rect(4, 22 + y, 4, 1, '#8a5634');
      p.rect(4, 25 + y, 4, 1, '#8a5634');
      p.rect(4, 27 + y, 4, 2, '#ff9fc2');
    } else if (o.hair === 1) {
      const h = '#2c211d';
      p.rect(4, 8 + y, 7, 19, h);
      p.rect(3, 12 + y, 1, 13, h);
      p.rect(5, 27 + y, 4, 1, h);
      p.rect(5, 12 + y, 1, 12, '#4d3b33');
    } else {
      blob(p, 1, 4 + y, 12, 24, '#6a3e22', [3, 1]);
      for (const [hx, hy] of [[3, 10], [6, 15], [3, 19], [7, 22]] as const) p.rect(hx, hy + y, 2, 1, '#94603a');
    }
    return;
  }
  if (o.hair === 0) {
    p.rect(5, 11 + y, 6, 9, '#6b4026');
  } else if (o.hair === 1) {
    p.rect(5, 9 + y, 6, 12, '#2c211d');
    p.rect(4, 12 + y, 1, 6, '#2c211d');
    p.rect(6, 20 + y, 3, 2, '#2c211d');
  } else {
    blob(p, 3, 6 + y, 9, 15, '#6a3e22', [2, 1]);
  }
}

function drawHead(p: Painter, o: Outfit, bob: number, face: Pose['face'], withHair = true): void {
  const skin = SKINS[o.skin];
  const y = bob;
  blob(p, 7, 8 + y, 18, 16, skin.c, [3, 1, 1]);
  p.rect(7, 12 + y, 1, 8, skin.s);
  p.rect(9, 16 + y, 2, 3, skin.s); // ухо

  // лицо (смотрит вправо)
  if (face === 'hit') {
    for (const ex of [16, 21]) {
      p.px(ex, 15 + y, EYE);
      p.px(ex + 2, 15 + y, EYE);
      p.px(ex + 1, 16 + y, EYE);
      p.px(ex, 17 + y, EYE);
      p.px(ex + 2, 17 + y, EYE);
    }
    p.rect(18, 20 + y, 3, 1, MOUTH);
  } else {
    for (const ex of [16, 21]) {
      p.rect(ex, 15 + y, 2, 3, EYE);
      p.px(ex + 1, 15 + y, '#ffffff');
      if (o.gender === 1) {
        p.px(ex + 2, 15 + y, EYE);
        p.px(ex + 2, 14 + y, EYE);
      }
    }
    if (face === 'happy') {
      p.px(18, 19 + y, MOUTH);
      p.rect(19, 20 + y, 2, 1, MOUTH);
      p.px(21, 19 + y, MOUTH);
    } else {
      p.rect(19, 20 + y, 2, 1, MOUTH);
    }
  }
  p.rect(14, 19 + y, 2, 1, BLUSH);
  p.px(23, 19 + y, BLUSH);
  if (o.gender === 1) {
    p.rect(13, 18 + y, 3, 1, BLUSH);
  }

  if (withHair) drawHairFront(p, o, bob);
}

function drawHairFront(p: Painter, o: Outfit, bob: number): void {
  const y = bob;
  if (o.hair === 0) {
    // шапка-бини с помпоном
    const m = '#a6dcb2';
    const md = '#7cc28f';
    p.rect(11, 13 + y, 5, 2, '#6b4026');
    blob(p, 6, 2 + y, 20, 11, m, [3, 1]);
    for (let x = 9; x < 24; x += 3) p.rect(x, 4 + y, 1, 6, md);
    p.rect(5, 10 + y, 22, 4, md);
    for (let x = 6; x < 26; x += 2) p.rect(x, 10 + y, 1, 4, m);
    blob(p, 13, 0 + y, 6, 4, '#ffffff', [1]);
    p.rect(14, 3 + y, 4, 1, '#dfe8e2');
    if (o.gender === 1) {
      p.rect(22, 6 + y, 3, 3, '#ff9fc2');
      p.px(23, 7 + y, '#ffffff');
    }
  } else if (o.hair === 1) {
    // волнистые тёмные
    const h = '#2c211d';
    const hi = '#4d3b33';
    blob(p, 6, 5 + y, 20, 9, h, [3, 1]);
    p.rect(11, 13 + y, 4, 2, h);
    p.rect(15, 13 + y, 3, 1, h);
    p.rect(18, 13 + y, 5, 2, h);
    p.rect(23, 12 + y, 2, 5, h);
    p.px(19, 15 + y, h);
    p.rect(12, 7 + y, 5, 1, hi);
    p.rect(19, 8 + y, 4, 1, hi);
    p.rect(8, 10 + y, 2, 1, hi);
    if (o.gender === 1) {
      // заколка
      p.rect(19, 6 + y, 4, 2, '#ff9fc2');
      p.px(21, 6 + y, '#ffffff');
    }
  } else {
    // кудри
    const h = '#6a3e22';
    const hi = '#94603a';
    blob(p, 5, 3 + y, 22, 11, h, [3, 1]);
    for (const [bx, by] of [[5, 2], [9, 0], [14, 0], [19, 0], [23, 2], [25, 6], [3, 8], [3, 13]] as const)
      blob(p, bx, by + y, 5, 5, h, [1]);
    for (let x = 11; x < 25; x += 3) blob(p, x, 12 + y, 3, 3, h, [1]);
    for (const [hx, hy] of [[8, 4], [12, 2], [17, 3], [21, 2], [24, 7], [10, 8], [15, 7], [20, 8], [6, 12]] as const)
      p.rect(hx, hy + y, 2, 1, hi);
    if (o.gender === 1) {
      // ободок
      p.rect(9, 5 + y, 14, 1, '#ff9fc2');
      p.rect(22, 6 + y, 2, 6, '#ff9fc2');
    }
  }
}

function drawFrame(p: Painter, o: Outfit, pose: Pose): void {
  const b = pose.bob;
  drawHairBack(p, o, b);
  drawArm(p, 8, pose.armB, !!pose.armsUp, o, true, b);
  drawLeg(p, 11, pose.legB, o, true);
  drawTorso(p, o, b);
  drawLeg(p, 16, pose.legF, o, false);
  drawLower(p, o, b);
  drawArm(p, 20, pose.armF, !!pose.armsUp, o, false, b);
  drawHead(p, o, b, pose.face);
}

export function buildCharacterSheet(o: Outfit): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(FRAME_W * FRAME_COUNT, FRAME_H);
  const p = new Painter(ctx);
  POSES.forEach((pose, i) => {
    p.at(i * FRAME_W, 0);
    drawFrame(p, o, pose);
    outlineRegion(ctx, i * FRAME_W, 0, FRAME_W, FRAME_H, OUTLINE);
  });
  return canvas;
}

// ---------------------------------------------------------------- иконки для экрана героя

/** Голова (с причёской или без) — для выбора кожи и причёски. */
export function headIcon(o: Outfit, withHair: boolean): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(32, 27);
  const p = new Painter(ctx).at(0, 1);
  if (withHair) drawHairBack(p, o, 0);
  drawHead(p, o, 0, 'happy', withHair);
  outlineRegion(ctx, 0, 0, 32, 27, OUTLINE);
  return canvas;
}

export function shoesIcon(i: number): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(20, 10);
  const p = new Painter(ctx);
  const s = SHOES[i];
  for (const [x, y] of [[2, 2], [10, 4]] as const) {
    p.rect(x, y, 6, 2, s.c);
    p.rect(x, y + 2, 8, 1, s.c);
    p.rect(x + 1, y, 3, 1, '#ffffff');
    p.rect(x, y + 3, 8, 1, '#ffffff');
    p.px(x + 5, y + 2, s.d);
  }
  outlineRegion(ctx, 0, 0, 20, 10, OUTLINE);
  return canvas;
}

/** Костюм «на вешалке» — для карточек. */
export function costumeIcon(i: number): HTMLCanvasElement {
  const c = COSTUMES[i];
  const { canvas, ctx } = createCanvas(30, 32);
  const p = new Painter(ctx);
  const sleeves = (long: boolean) => {
    for (const side of [-1, 1]) {
      const at = (x: number) => (side < 0 ? x : 29 - x - 3);
      p.rect(at(6), 3, 4, 3, c.main);
      if (long) {
        p.rect(at(4), 6, 4, 3, c.main);
        p.rect(at(3), 9, 4, 3, c.main);
        p.rect(at(3), 12, 4, 1, c.accent);
      } else {
        p.rect(at(5), 6, 4, 2, c.main);
        p.rect(at(5), 8, 4, 1, c.kind === 'hawaii' ? c.dark : '#ffffff');
      }
    }
  };
  switch (c.kind) {
    case 'track': {
      sleeves(true);
      p.rect(9, 2, 12, 13, c.main);
      p.rect(9, 2, 1, 13, c.dark);
      p.rect(11, 1, 8, 2, c.accent);
      const z = c.stripe === '#2fa04a' ? c.accent : c.stripe;
      p.rect(15, 3, 1, 12, z);
      p.rect(17, 5, 2, 2, c.stripe === '#2fa04a' ? c.accent : '#ffffff');
      p.rect(9, 14, 12, 1, c.accent);
      p.rect(9, 15, 12, 3, c.pants);
      p.rect(9, 18, 5, 10, c.pants);
      p.rect(16, 18, 5, 10, c.pants);
      p.rect(9, 18, 1, 10, c.pantsDark);
      p.rect(20, 18, 1, 10, c.pantsDark);
      p.rect(9, 28, 5, 1, c.accent);
      p.rect(16, 28, 5, 1, c.accent);
      break;
    }
    case 'polo':
      sleeves(false);
      p.rect(9, 2, 12, 11, c.main);
      p.rect(9, 2, 1, 11, c.dark);
      p.rect(11, 1, 8, 2, '#ffffff');
      p.rect(13, 3, 4, 1, '#ffffff');
      p.rect(14, 4, 1, 3, c.dark);
      for (let r = 0; r < 12; r++) {
        const ins = -Math.floor(r / 2);
        p.rect(9 + ins, 13 + r, 12 - 2 * ins, 1, r === 9 ? '#ffffff' : c.main);
      }
      for (let x = 7; x < 23; x += 3) p.rect(x, 16, 1, 9, c.dark);
      break;
    case 'dress':
      p.rect(10, 1, 2, 3, c.main);
      p.rect(18, 1, 2, 3, c.main);
      p.rect(9, 4, 12, 7, c.main);
      p.rect(9, 10, 12, 1, c.accent);
      for (let r = 0; r < 17; r++) {
        const ins = -Math.floor(r / 2);
        p.rect(9 + ins, 11 + r, 12 - 2 * ins, 1, r === 15 ? c.dark : c.main);
      }
      for (let x = 6; x < 25; x += 4) p.rect(x, 18, 1, 9, c.dark);
      break;
    case 'hawaii':
      sleeves(false);
      p.rect(9, 2, 12, 14, c.main);
      p.rect(11, 1, 8, 2, '#ffffff');
      p.rect(15, 3, 1, 13, c.dark);
      for (const [x, y, col] of [[10, 4, c.accent], [17, 5, c.stripe], [12, 9, '#3dbb4f'], [18, 11, c.accent], [10, 13, c.stripe], [4, 5, c.stripe], [23, 6, '#3dbb4f']] as const)
        p.rect(x, y, 2, 2, col);
      p.rect(9, 17, 12, 4, c.pants);
      p.rect(9, 21, 5, 6, c.pants);
      p.rect(16, 21, 5, 6, c.pants);
      p.rect(14, 18, 2, 3, c.pantsDark);
      p.rect(9, 26, 5, 1, '#ffffff');
      p.rect(16, 26, 5, 1, '#ffffff');
      break;
  }
  outlineRegion(ctx, 0, 0, 30, 32, OUTLINE);
  return canvas;
}
