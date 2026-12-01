import * as C from './constants';
import { FLAVOR_COUNT } from './flavors';
import { mulberry32 } from './rng';

/*
 * Чистая логика забега: без Phaser, без DOM, без Math.random.
 * Вход — нажатия по тикам, выход — состояние мира. Одинаковые seed и нажатия
 * дают одинаковый результат — пригодится для серверной проверки рекордов.
 *
 * Трасса бесконечна: скорость растёт, каждые 20 секунд — новый уровень сложности
 * (новые препятствия и комбинации, короче промежутки). Финиш — столкновение.
 */

export type ObstacleKind = 'crate' | 'crateDouble' | 'crateTall' | 'barrier' | 'stack';

export const OBSTACLE_SIZE: Record<ObstacleKind, { w: number; h: number }> = {
  crate: { w: 18, h: 18 },
  crateDouble: { w: 34, h: 18 },
  crateTall: { w: 18, h: 34 },
  barrier: { w: 28, h: 22 },
  stack: { w: 26, h: 17 },
};

export const DRAGEE_W = 10;
export const DRAGEE_H = 6;

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  w: number;
  h: number;
}

export interface Dragee {
  id: number;
  flavor: number;
  x: number;
  elev: number; // высота нижнего края над землёй
  taken: boolean;
}

export interface TickInput {
  jumpPressed: boolean;
  jumpHeld: boolean;
}

export const NO_INPUT: TickInput = { jumpPressed: false, jumpHeld: false };

export type SimEvent =
  | { type: 'jump' }
  | { type: 'land' }
  | { type: 'dragee'; id: number; flavor: number }
  | { type: 'hit' }
  | { type: 'level'; level: number };

interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

const overlap = (a: Box, b: Box) => a.x1 > b.x0 && a.x0 < b.x1 && a.y1 > b.y0 && a.y0 < b.y1;

/** Траектория прыжка (высота по тикам) — по ней раскладываются дуги драже. */
function trajectory(hold: boolean): number[] {
  const out: number[] = [];
  let py = 0;
  let vy = C.JUMP_V;
  let held = 0;
  do {
    let g = C.GRAVITY;
    if (hold && vy > 0 && held < C.MAX_HOLD) {
      g *= 0.45;
      held += C.DT;
    }
    vy -= g * C.DT;
    py += vy * C.DT;
    out.push(Math.max(0, py));
  } while (py > 0);
  return out;
}

const JUMP_LOW = trajectory(false);
const JUMP_HIGH = trajectory(true);

interface Pattern {
  minLevel: number;
  weight: number;
  run: (sim: RunSim, x: number) => number; // возвращает ширину занятого участка
}

export class RunSim {
  tick = 0;
  dist = 0;
  speed = C.START_SPEED;

  py = 0;
  vy = 0;
  grounded = true;
  dead = false;
  private lastLevel = 0;

  /** Сколько драже каждого вкуса собрано. */
  readonly byFlavor: number[] = new Array(FLAVOR_COUNT).fill(0);

  obstacles: Obstacle[] = [];
  dragees: Dragee[] = [];

  private events: SimEvent[] = [];
  private rng: () => number;
  private nextId = 1;
  private gapLeft = 120;
  private holdTime = 0;
  private coyote = 0;
  private want = 0;

  constructor(readonly seed: number) {
    this.rng = mulberry32(seed);
    // Пара драже сразу — чтобы с первой секунды было понятно, что собирать.
    this.row(150, 4, 4);
  }

  get over(): boolean {
    return this.dead;
  }

  get score(): number {
    return this.byFlavor.reduce((a, b) => a + b, 0);
  }

  get time(): number {
    return this.tick * C.DT;
  }

  /** 0..1 — насколько скорость близка к максимальной. */
  get speedFactor(): number {
    return (this.speed - C.START_SPEED) / (C.MAX_SPEED - C.START_SPEED);
  }

  get level(): number {
    return Math.min(C.MAX_LEVEL, Math.floor(this.time / C.LEVEL_SECONDS));
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  step(input: TickInput): void {
    if (this.over) return;
    this.tick++;

    this.speed += (C.MAX_SPEED - this.speed) / C.SPEED_RAMP_TICKS;
    const dx = this.speed * C.DT;
    this.dist += dx;

    this.updateHero(input);
    this.scroll(dx);

    this.gapLeft -= dx;
    if (this.gapLeft <= 0) this.spawn();

    this.collide();

    if (this.level !== this.lastLevel) {
      this.lastLevel = this.level;
      this.events.push({ type: 'level', level: this.level });
    }
  }

  // --- герой ---------------------------------------------------------------

  private updateHero(inp: TickInput): void {
    if (inp.jumpPressed) this.want = C.JUMP_BUFFER_TICKS;
    else if (this.want > 0) this.want--;

    this.coyote = this.grounded ? C.COYOTE_TICKS : Math.max(0, this.coyote - 1);

    if (this.coyote > 0 && this.want > 0) {
      this.vy = C.JUMP_V;
      this.grounded = false;
      this.coyote = 0;
      this.want = 0;
      this.holdTime = 0;
      this.events.push({ type: 'jump' });
    }

    if (!this.grounded) {
      let g = C.GRAVITY;
      if (!inp.jumpHeld) this.holdTime = C.MAX_HOLD;
      if (inp.jumpHeld && this.vy > 0 && this.holdTime < C.MAX_HOLD) {
        g *= 0.45; // держишь — летишь выше
        this.holdTime += C.DT;
      }
      this.vy -= g * C.DT;
      this.py += this.vy * C.DT;
      if (this.py <= 0) {
        this.py = 0;
        this.vy = 0;
        this.grounded = true;
        this.events.push({ type: 'land' });
      }
    }
  }

  heroBox(): Box {
    return { x0: C.HERO_X, x1: C.HERO_X + C.HERO_W, y0: this.py, y1: this.py + C.HERO_H };
  }

  // --- мир -----------------------------------------------------------------

  private scroll(dx: number): void {
    for (const o of this.obstacles) o.x -= dx;
    for (const d of this.dragees) d.x -= dx;
    this.obstacles = this.obstacles.filter((o) => o.x + o.w > -30);
    this.dragees = this.dragees.filter((d) => d.x + DRAGEE_W > -30);
  }

  private collide(): void {
    const hero = this.heroBox();
    for (const o of this.obstacles) {
      const ob = { x0: o.x + 3, x1: o.x + o.w - 3, y0: 0, y1: o.h - 2 };
      if (overlap(hero, ob)) {
        this.dead = true;
        this.events.push({ type: 'hit' });
        return;
      }
    }
    // Собирать драже чуть проще, чем врезаться.
    const grab = { x0: hero.x0 - 3, x1: hero.x1 + 4, y0: hero.y0 - 2, y1: hero.y1 + 4 };
    for (const d of this.dragees) {
      if (d.taken) continue;
      if (overlap(grab, { x0: d.x, x1: d.x + DRAGEE_W, y0: d.elev, y1: d.elev + DRAGEE_H })) {
        d.taken = true;
        this.byFlavor[d.flavor]++;
        this.events.push({ type: 'dragee', id: d.id, flavor: d.flavor });
      }
    }
  }

  // --- генерация -----------------------------------------------------------

  private addDragee(x: number, elev: number): void {
    this.dragees.push({
      id: this.nextId++,
      flavor: Math.floor(this.rng() * FLAVOR_COUNT),
      x: Math.round(x),
      elev: Math.round(elev),
      taken: false,
    });
  }

  private addObstacle(kind: ObstacleKind, x: number): number {
    const s = OBSTACLE_SIZE[kind];
    this.obstacles.push({ id: this.nextId++, kind, x: Math.round(x), w: s.w, h: s.h });
    return s.w;
  }

  /** Ряд драже на одной высоте. */
  row(x: number, count: number, elev: number, step = 14): number {
    for (let i = 0; i < count; i++) this.addDragee(x + i * step, elev);
    return (count - 1) * step + DRAGEE_W;
  }

  /**
   * Дуга по траектории прыжка, начатого в точке startX: если прыгнуть вовремя,
   * герой соберёт её целиком.
   */
  arc(startX: number, high: boolean, count: number): number {
    const path = high ? JUMP_HIGH : JUMP_LOW;
    const pxPerTick = this.speed * C.DT;
    const heroMid = C.HERO_W / 2 - DRAGEE_W / 2;
    let last = 0;
    for (let i = 0; i < count; i++) {
      const t = Math.round(((i + 1) / (count + 1)) * path.length);
      const dx = t * pxPerTick;
      this.addDragee(startX + heroMid + dx, path[t] + 12);
      last = dx;
    }
    return last + DRAGEE_W;
  }

  /** Где начать прыжок, чтобы перелететь препятствие шириной w по центру дуги. */
  private takeoff(x: number, w: number, high: boolean): number {
    const path = high ? JUMP_HIGH : JUMP_LOW;
    const air = path.length * this.speed * C.DT;
    return x + w / 2 - air / 2 - C.HERO_W / 2;
  }

  /** Расстояние, на котором герой гарантированно успевает приземлиться и прыгнуть снова. */
  rejump(): number {
    return Math.round(this.speed * 0.6 + 30);
  }

  private readonly patterns: Pattern[] = [
    // одиночное препятствие + дуга драже над ним
    {
      minLevel: 0,
      weight: 6,
      run: (s, x) => {
        const kinds: ObstacleKind[] =
          s.level >= 2 ? ['crate', 'barrier', 'stack', 'crateDouble', 'crateTall'] : ['crate', 'barrier', 'stack'];
        const kind = kinds[Math.floor(s.rng() * kinds.length)];
        const w = s.addObstacle(kind, x);
        if (s.rng() < 0.75) {
          const high = kind === 'crateTall' || s.rng() < 0.25;
          s.arc(s.takeoff(x, w, high), high, high ? 7 : 5);
        }
        return w;
      },
    },
    // ряд у земли — просто пробежать
    {
      minLevel: 0,
      weight: 3,
      run: (s, x) => s.row(x, 4 + Math.floor(s.rng() * 3), 4),
    },
    // высокая дуга без препятствия — прыгнуть и держать
    {
      minLevel: 0,
      weight: 3,
      run: (s, x) => s.arc(x, true, 8),
    },
    // «лесенка», как на макете: три ряда на разной высоте
    {
      minLevel: 1,
      weight: 2,
      run: (s, x) => {
        s.row(x, 4, 4, 13);
        s.row(x + 60, 5, 30, 13);
        s.row(x + 130, 4, 56, 13);
        return 130 + 3 * 13 + DRAGEE_W;
      },
    },
    // два препятствия подряд
    {
      minLevel: 2,
      weight: 3,
      run: (s, x) => {
        const a = s.addObstacle(s.rng() < 0.5 ? 'crate' : 'stack', x);
        const gap = s.rejump();
        const b = s.addObstacle('barrier', x + a + gap);
        if (s.rng() < 0.6) s.row(x + a + 10, 3, 4, 14);
        return a + gap + b;
      },
    },
    // три препятствия подряд
    {
      minLevel: 4,
      weight: 3,
      run: (s, x) => {
        const gap = s.rejump();
        const kinds: ObstacleKind[] = ['crate', 'stack', 'barrier', 'crateDouble'];
        let w = 0;
        for (let i = 0; i < 3; i++) {
          w += s.addObstacle(kinds[Math.floor(s.rng() * kinds.length)], x + w);
          if (i < 2) w += gap;
        }
        if (s.rng() < 0.5) s.row(x + 20, 3, 46, 14);
        return w;
      },
    },
    // высокий ящик и сразу барьер
    {
      minLevel: 5,
      weight: 3,
      run: (s, x) => {
        const a = s.addObstacle('crateTall', x);
        s.arc(s.takeoff(x, a, true), true, 6);
        const gap = s.rejump() + 6;
        const b = s.addObstacle('barrier', x + a + gap);
        return a + gap + b;
      },
    },
    // ящик, а над ним ряд для высокого прыжка
    {
      minLevel: 3,
      weight: 2,
      run: (s, x) => {
        const w = s.addObstacle('crateDouble', x);
        s.row(x - 10, 4, 62, 14);
        return w;
      },
    },
  ];

  private spawn(): void {
    // Спавним с запасом за правым краем: дуги начинаются раньше препятствия.
    const baseX = C.VIEW_W_MAX + 20;
    const avail = this.patterns.filter((p) => p.minLevel <= this.level);
    const total = avail.reduce((s, p) => s + p.weight, 0);
    let r = this.rng() * total;
    let pick = avail[avail.length - 1];
    for (const p of avail) {
      r -= p.weight;
      if (r <= 0) {
        pick = p;
        break;
      }
    }
    const width = pick.run(this, baseX);
    // Промежуток сокращается с уровнем, но не меньше безопасного.
    const gap = this.rejump() + 10 + this.rng() * this.speed * Math.max(0.2, 1.1 - this.level * 0.12);
    this.gapLeft = width + gap;
  }
}
