import Phaser from 'phaser';
import { buildCharacterSheet, FRAME, FRAME_ANCHOR_X, FRAME_H, FRAME_W, type Outfit } from '../art/character';
import { cloudCanvas, HILLS_H, hillsCanvas, sunCanvas, THEME_IDS, THEMES, type ThemeId } from '../art/themes';
import { drageeSheet, GROUND_TOP, groundCanvas, obstacleCanvas, PAD } from '../art/world';
import { sfx } from '../audio';
import { DT, GROUND_Y, HERO_X, VIEW_H } from '../core/constants';
import { DRAGEE_H, DRAGEE_W, RunSim, type ObstacleKind, type SimEvent } from '../core/sim';
import type { Controls } from './controls';

export interface RunResult {
  score: number;
  byFlavor: number[];
  seconds: number;
  level: number;
  seed: number;
}

export interface SceneHooks {
  onTick(sim: RunSim): void;
  onEvent(e: SimEvent): void;
  onEnd(result: RunResult): void;
}

type Mode = 'idle' | 'running' | 'paused' | 'over';

const OBSTACLE_KINDS: ObstacleKind[] = ['crate', 'crateDouble', 'crateTall', 'barrier', 'stack'];
const LINE_COLOR = 0x8fcca0;

function addSheet(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement, fw: number, fh: number) {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.addCanvas(key, canvas)!;
  const n = Math.round(canvas.width / fw);
  for (let i = 0; i < n; i++) tex.add(i, 0, i * fw, 0, fw, fh);
}

export class RunScene extends Phaser.Scene {
  readonly ready: Promise<void>;
  private resolveReady!: () => void;

  private sim: RunSim | null = null;
  private mode: Mode = 'idle';
  private acc = 0;
  private idleDist = 0;
  private texVersion = 0;
  private heroKey = '';

  private ground!: Phaser.GameObjects.TileSprite;
  private hero!: Phaser.GameObjects.Sprite;
  private speedLines!: Phaser.GameObjects.Graphics;
  private hills!: Phaser.GameObjects.TileSprite;
  private sun!: Phaser.GameObjects.Image;
  private clouds: { img: Phaser.GameObjects.Image; base: number; y: number; v: number }[] = [];
  private obsSprites = new Map<number, Phaser.GameObjects.Image>();
  private drageeSprites = new Map<number, Phaser.GameObjects.Sprite>();

  constructor(
    private hooks: SceneHooks,
    private controls: Controls,
    private outfit: Outfit,
    private theme: ThemeId,
  ) {
    super('run');
    this.ready = new Promise((r) => (this.resolveReady = r));
  }

  create(): void {
    this.textures.addCanvas('ground', groundCanvas());
    for (const id of THEME_IDS) {
      const t = THEMES[id];
      this.textures.addCanvas(`cloud0-${id}`, cloudCanvas(0, t));
      this.textures.addCanvas(`cloud1-${id}`, cloudCanvas(1, t));
      this.textures.addCanvas(`hills-${id}`, hillsCanvas(t));
      this.textures.addCanvas(`sun-${id}`, sunCanvas(t));
    }
    for (const kind of OBSTACLE_KINDS) this.textures.addCanvas('obs-' + kind, obstacleCanvas(kind));
    const d = drageeSheet();
    addSheet(this, 'dragee', d.canvas, d.fw, d.fh);

    this.sun = this.add.image(0, 30, 'sun-mint').setOrigin(0, 0).setDepth(0);
    [[40, 34, 1], [150, 18, 0], [250, 44, 1], [330, 26, 0]].forEach(([base, y, v]) => {
      this.clouds.push({ img: this.add.image(base, y, 'cloud0-mint').setOrigin(0, 0).setDepth(1), base, y, v });
    });
    this.hills = this.add
      .tileSprite(0, GROUND_Y - HILLS_H + 1, this.scale.width, HILLS_H, 'hills-mint')
      .setOrigin(0, 0)
      .setDepth(1.5);
    this.ground = this.add
      .tileSprite(0, GROUND_Y - GROUND_TOP, this.scale.width, VIEW_H - GROUND_Y + GROUND_TOP, 'ground')
      .setOrigin(0, 0)
      .setDepth(2);
    this.speedLines = this.add.graphics().setDepth(7);
    this.hero = this.add.sprite(0, GROUND_Y, 'dragee', 0).setOrigin(0, 1).setDepth(8);
    this.setOutfit(this.outfit);
    this.setTheme(this.theme);
    // Ширина мира подстраивается под пропорции экрана (высота фиксирована).
    this.scale.on('resize', (size: Phaser.Structs.Size) => {
      this.ground.setSize(size.width, this.ground.height);
      this.hills.setSize(size.width, HILLS_H);
    });
    this.resolveReady();
  }

  // --- API для UI ---------------------------------------------------------

  setOutfit(o: Outfit): void {
    this.outfit = o;
    if (!this.hero) return;
    const old = this.heroKey;
    this.heroKey = 'hero' + ++this.texVersion;
    addSheet(this, this.heroKey, buildCharacterSheet(o), FRAME_W, FRAME_H);
    this.hero.setTexture(this.heroKey, 0);
    if (old) this.textures.remove(old);
  }

  /** Фон по «настроению» костюма. */
  setTheme(id: ThemeId): void {
    this.theme = id;
    if (!this.hills) return;
    this.cameras.main.setBackgroundColor(THEMES[id].bg);
    this.hills.setTexture('hills-' + id);
    this.sun.setTexture('sun-' + id);
    for (const c of this.clouds) c.img.setTexture(`cloud${c.v}-${id}`);
  }

  startRun(seed: number): void {
    this.clearWorld();
    this.sim = new RunSim(seed);
    this.acc = 0;
    this.mode = 'running';
    this.controls.reset();
    this.controls.enabled = true;
  }

  pause(): void {
    if (this.mode !== 'running') return;
    this.mode = 'paused';
    this.controls.enabled = false;
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.controls.reset();
    this.controls.enabled = true;
    this.mode = 'running';
  }

  toIdle(): void {
    this.clearWorld();
    this.sim = null;
    this.mode = 'idle';
    this.controls.enabled = false;
  }

  // --- внутреннее -------------------------------------------------------

  private clearWorld(): void {
    for (const m of [this.obsSprites, this.drageeSprites] as Map<number, Phaser.GameObjects.GameObject>[]) {
      for (const s of m.values()) s.destroy();
      m.clear();
    }
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.1);
    const sim = this.sim;

    if (this.mode === 'running' && sim) {
      this.acc += dt;
      while (this.acc >= DT && !sim.over) {
        sim.step(this.controls.consume());
        this.acc -= DT;
      }
      for (const e of sim.drainEvents()) this.handleEvent(e);
      this.hooks.onTick(sim);
      if (sim.over) {
        this.mode = 'over';
        this.acc = 0;
        this.controls.enabled = false;
        const result = {
          score: sim.score,
          byFlavor: [...sim.byFlavor],
          seconds: Math.floor(sim.time),
          level: sim.level,
          seed: sim.seed,
        };
        this.time.delayedCall(800, () => this.hooks.onEnd(result));
      }
    } else if (this.mode === 'idle') {
      this.idleDist += 80 * dt;
    }

    this.draw();
  }

  private handleEvent(e: SimEvent): void {
    switch (e.type) {
      case 'jump':
        sfx.jump();
        break;
      case 'land':
        this.dust();
        break;
      case 'dragee': {
        sfx.dragee(e.flavor);
        const s = this.drageeSprites.get(e.id);
        if (s) {
          this.drageeSprites.delete(e.id);
          this.tweens.add({
            targets: s,
            y: s.y - 16,
            alpha: 0,
            duration: 280,
            ease: 'Quad.Out',
            onComplete: () => s.destroy(),
          });
        }
        break;
      }
      case 'hit':
        sfx.hit();
        this.cameras.main.shake(180, 0.012);
        break;
      case 'level':
        sfx.level();
        break;
    }
    this.hooks.onEvent(e);
  }

  private dust(): void {
    for (const dir of [-1, 1]) {
      const r = this.add.rectangle(HERO_X + 6 + dir * 5, GROUND_Y - 1, 2, 1, 0x1c4d2e).setDepth(7);
      this.tweens.add({
        targets: r,
        x: r.x + dir * 7 - 5,
        y: r.y - 3,
        alpha: 0,
        duration: 240,
        onComplete: () => r.destroy(),
      });
    }
  }

  private draw(): void {
    const sim = this.sim;
    const running = this.mode === 'running' && !!sim;
    // Сглаживание между тиками симуляции для экранов 90/120 Гц.
    const off = running ? sim!.speed * this.acc : 0;
    const dist = sim ? sim.dist + off : this.idleDist;
    const now = this.time.now;

    this.ground.tilePositionX = Math.round(dist);
    this.hills.tilePositionX = Math.round(dist * 0.25);
    this.sun.x = this.scale.width - 96;
    const viewW = this.scale.width;
    const wrapW = viewW + 60;
    for (const c of this.clouds) {
      const x = ((((c.base - dist * 0.08) % wrapW) + wrapW) % wrapW) - 40;
      c.img.setPosition(Math.round(x), c.y);
    }

    // герой
    const py = sim ? Math.round(sim.py) : 0;
    let frame: number = FRAME.run[Math.floor(dist / 11) % 4];
    if (sim?.dead) frame = FRAME.hit;
    else if (sim && !sim.grounded) frame = FRAME.jump;
    this.hero.setFrame(frame).setPosition(HERO_X - FRAME_ANCHOR_X, GROUND_Y - py + 1);

    // линии скорости за спиной, как на макете
    const g = this.speedLines;
    g.clear();
    if (!sim?.over && (!sim || sim.grounded)) {
      const t = Math.floor(now / 90) % 2;
      g.fillStyle(0x1c4d2e, 1);
      const bx = HERO_X - FRAME_ANCHOR_X - 2;
      g.fillRect(bx - 7 + t, GROUND_Y - 22, 5, 1);
      g.fillRect(bx - 9 - t, GROUND_Y - 19, 6, 1);
      g.fillRect(bx - 6 + t, GROUND_Y - 16, 3, 1);
      // «пыль» из-под ног
      g.fillStyle(LINE_COLOR, 1);
      const dx = HERO_X + 16 + t;
      g.fillRect(dx, GROUND_Y - 4, 1, 2);
      g.fillRect(dx + 1, GROUND_Y - 5, 2, 1);
      g.fillRect(dx + 3, GROUND_Y - 4, 1, 2);
      g.fillRect(dx + 4, GROUND_Y - 5, 2, 1);
    }

    if (!sim) return;

    // препятствия
    const seen = new Set<number>();
    for (const o of sim.obstacles) {
      seen.add(o.id);
      let s = this.obsSprites.get(o.id);
      if (!s) {
        s = this.add.image(0, 0, 'obs-' + o.kind).setOrigin(0, 1).setDepth(5);
        this.obsSprites.set(o.id, s);
      }
      s.setPosition(Math.round(o.x - off) - PAD, GROUND_Y + PAD);
    }
    this.prune(this.obsSprites, seen);

    // драже
    seen.clear();
    for (const d of sim.dragees) {
      if (d.taken) continue;
      seen.add(d.id);
      let s = this.drageeSprites.get(d.id);
      if (!s) {
        s = this.add.sprite(0, 0, 'dragee', d.flavor).setOrigin(0.5, 0.5).setDepth(6);
        this.drageeSprites.set(d.id, s);
      }
      const bob = Math.floor(now / 260 + d.id) % 2;
      s.setPosition(Math.round(d.x - off + DRAGEE_W / 2), Math.round(GROUND_Y - d.elev - DRAGEE_H / 2) - bob);
    }
    this.prune(this.drageeSprites, seen);
  }

  private prune<T extends Phaser.GameObjects.GameObject>(m: Map<number, T>, seen: Set<number>): void {
    for (const [id, s] of m) {
      if (!seen.has(id)) {
        s.destroy();
        m.delete(id);
      }
    }
  }
}
