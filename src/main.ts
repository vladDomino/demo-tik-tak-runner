import './style.css';
import Phaser from 'phaser';
import QRCode from 'qrcode';
import {
  buildCharacterSheet,
  COSTUMES,
  costumeIcon,
  FRAME,
  FRAME_H,
  FRAME_W,
  GENDERS,
  HAIRS,
  headIcon,
  sanitizeOutfit,
  SHOES,
  shoesIcon,
  SKINS,
  type Outfit,
} from './art/character';
import { packEl } from './art/pack';
import { cloudCanvas, THEMES, themeOfCostume, type ThemeId } from './art/themes';
import { drageeCanvas } from './art/world';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { MAX_ATTEMPTS, VIEW_H, VIEW_W, VIEW_W_MAX } from './core/constants';
import { FLAVOR_COUNT, FLAVORS } from './core/flavors';
import type { RunSim, SimEvent } from './core/sim';
import { Controls } from './game/controls';
import { RunScene, type RunResult } from './game/RunScene';
import { getTop, nameKey, prefs, submitScore, TOP_LIMIT } from './storage';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ================================================================ состояние

type Screen = 'menu' | 'hero' | 'board' | 'playing' | 'paused' | 'over';

interface Series {
  used: number;
  best: number;
}

let screen: Screen = 'menu';
let outfit = sanitizeOutfit(prefs.get('hero', null));
let series: Series = prefs.get<Series>('series', { used: 0, best: 0 });
let allTimeBest = prefs.get('best', 0);
let boardReturn: Screen = 'menu';
let overAt = 0;

const saveSeries = () => prefs.set('series', series);
const attemptsLeft = () => Math.max(0, MAX_ATTEMPTS - series.used);

const pad = (n: number, w = 3) => String(Math.max(0, n)).padStart(w, '0');

function plural(n: number, forms: [string, string, string]): string {
  const a = n % 100;
  const b = n % 10;
  if (a >= 11 && a <= 14) return forms[2];
  if (b === 1) return forms[0];
  if (b >= 2 && b <= 4) return forms[1];
  return forms[2];
}

// ================================================================ общая графика

const DRAGEE_ICON = drageeCanvas(1, 4).toDataURL();
const CLOUD_URLS = Object.fromEntries(
  Object.values(THEMES).map((t) => [t.id, `url(${cloudCanvas(0, t).toDataURL()})`]),
) as Record<ThemeId, string>;

/** Фон игры и экранов меняется вместе с «настроением» костюма. */
function applyTheme(): ThemeId {
  const id = themeOfCostume(outfit.costume);
  document.body.dataset.theme = id;
  document.documentElement.style.setProperty('--cloud', CLOUD_URLS[id]);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[id].bg);
  return id;
}
const startTheme = applyTheme();
document.querySelectorAll<HTMLImageElement>('img.dragee-ico').forEach((el) => (el.src = DRAGEE_ICON));

const SEGMENTS = 15;
$('hud-bar').innerHTML = '<i></i>'.repeat(SEGMENTS);
const segs = [...$('hud-bar').children] as HTMLElement[];

// ================================================================ HUD

let hud = { score: -1, seg: -1 };

function resetHud(): void {
  hud = { score: -1, seg: -1 };
  $('hud-score').textContent = '000';
  $('hud-best').textContent = pad(allTimeBest);
  segs.forEach((s) => s.classList.remove('on'));
}

function updateHud(sim: RunSim): void {
  if (sim.score !== hud.score) {
    hud.score = sim.score;
    $('hud-score').textContent = pad(sim.score);
  }
  const seg = Math.max(1, Math.round(sim.speedFactor * SEGMENTS));
  if (seg !== hud.seg) {
    hud.seg = seg;
    segs.forEach((s, i) => s.classList.toggle('on', i < seg));
  }
}

let toastTimer = 0;
function toast(text: string): void {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.add('hidden'), 1600);
}

function onSimEvent(e: SimEvent): void {
  if (e.type === 'level') toast(`Уровень ${e.level + 1} · быстрее!`);
  if (e.type === 'dragee') {
    const el = $('hud-score').parentElement!;
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
  }
}

// ================================================================ игра

const controls = new Controls($('game'));

const scene = new RunScene(
  {
    onTick: updateHud,
    onEvent: onSimEvent,
    onEnd: (r) => void finishRun(r),
  },
  controls,
  outfit,
  startTheme,
);

const viewWidth = () =>
  Math.max(VIEW_W, Math.min(VIEW_W_MAX, Math.round((VIEW_H * innerWidth) / Math.max(1, innerHeight))));

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: viewWidth(),
  height: VIEW_H,
  pixelArt: true,
  backgroundColor: THEMES[startTheme].bg,
  banner: false,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  input: { keyboard: false, mouse: false, touch: false, gamepad: false },
  audio: { noAudio: true },
  scene: [scene],
});
window.addEventListener('resize', () => {
  const w = viewWidth();
  if (w !== game.scale.width) game.scale.setGameSize(w, VIEW_H);
});

// ================================================================ навигация

const SCREEN_IDS: Partial<Record<Screen, string>> = {
  menu: 'scr-menu',
  hero: 'scr-hero',
  board: 'scr-board',
  paused: 'scr-pause',
  over: 'scr-over',
};

function show(next: Screen): void {
  screen = next;
  for (const [key, id] of Object.entries(SCREEN_IDS)) $(id).classList.toggle('hidden', key !== next);
  $('hud').classList.toggle('hidden', !(next === 'playing' || next === 'paused'));
  if (next !== 'playing') {
    $('hint').classList.add('hidden');
    $('toast').classList.add('hidden');
  }
}

function nickname(): string {
  return $<HTMLInputElement>('nick').value.trim().slice(0, 14) || 'Игрок';
}

function refreshMenu(): void {
  $('btn-mute').textContent = isMuted() ? '🔇' : '🔊';
  const left = series.used >= MAX_ATTEMPTS ? MAX_ATTEMPTS : attemptsLeft();
  const bestTxt = series.best > 0 && series.used < MAX_ATTEMPTS ? ` · лучшая: ${series.best}` : '';
  $('menu-attempts').textContent = `Попыток: ${left} из ${MAX_ATTEMPTS}${bestTxt}`;
}

// ================================================================ экран героя

class Preview {
  private sheet: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(
    private canvas: HTMLCanvasElement,
    o: Outfit,
  ) {
    canvas.width = FRAME_W;
    canvas.height = FRAME_H;
    this.ctx = canvas.getContext('2d')!;
    this.sheet = buildCharacterSheet(o);
  }

  set(o: Outfit): void {
    this.sheet = buildCharacterSheet(o);
  }

  draw(t: number): void {
    if (!this.canvas.offsetParent) return;
    // Бежит, иногда останавливается и улыбается.
    const phase = Math.floor(t / 110) % 24;
    const f = phase < 16 ? FRAME.run[phase % 4] : FRAME.stand;
    this.ctx.clearRect(0, 0, FRAME_W, FRAME_H);
    this.ctx.drawImage(this.sheet, f * FRAME_W, 0, FRAME_W, FRAME_H, 0, 0, FRAME_W, FRAME_H);
  }
}

const preview = new Preview($<HTMLCanvasElement>('hero-preview'), outfit);
const tick = (t: number) => {
  preview.draw(t);
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);

const img = (c: HTMLCanvasElement) => {
  const el = document.createElement('img');
  el.alt = '';
  el.src = c.toDataURL();
  return el;
};

interface OptItem {
  el: HTMLElement;
  on: boolean;
  pick: () => void;
  title: string;
}

function renderGender(): void {
  GENDERS.forEach((_, i) => {
    const b = $('g-' + i);
    b.classList.toggle('on', outfit.gender === i);
    b.setAttribute('aria-pressed', String(outfit.gender === i));
  });
}

function renderOptions(): void {
  renderGender();
  const box = $('hero-options');
  box.replaceChildren();
  const row = (label: string, items: OptItem[]) => {
    const r = document.createElement('div');
    r.className = 'opt-row';
    r.setAttribute('role', 'group');
    r.setAttribute('aria-label', label);
    for (const it of items) {
      const b = document.createElement('button');
      b.className = 'opt' + (it.on ? ' on' : '');
      b.title = it.title;
      b.setAttribute('aria-label', it.title);
      b.setAttribute('aria-pressed', String(it.on));
      b.append(it.el);
      b.addEventListener('click', () => {
        it.pick();
        sfx.click();
      });
      r.append(b);
    }
    box.append(r);
  };
  row(
    'Кожа',
    SKINS.map((_, i) => ({
      el: img(headIcon({ ...outfit, skin: i }, false)),
      on: outfit.skin === i,
      pick: () => setOutfit({ ...outfit, skin: i }),
      title: 'Тон кожи ' + (i + 1),
    })),
  );
  row(
    'Причёска',
    HAIRS[outfit.gender].map((name, i) => ({
      el: img(headIcon({ ...outfit, hair: i }, true)),
      on: outfit.hair === i,
      pick: () => setOutfit({ ...outfit, hair: i }),
      title: name,
    })),
  );
  row(
    'Обувь',
    SHOES.map((_, i) => ({
      el: img(shoesIcon(i)),
      on: outfit.shoes === i,
      pick: () => setOutfit({ ...outfit, shoes: i }),
      title: 'Кроссовки ' + (i + 1),
    })),
  );
}

const costumeIcons = COSTUMES.map((_, i) => costumeIcon(i).toDataURL());

function renderCostumes(): void {
  const box = $('costumes');
  box.replaceChildren();
  COSTUMES.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'cos-card' + (outfit.costume === i ? ' on' : '');
    b.setAttribute('aria-pressed', String(outfit.costume === i));
    const art = document.createElement('div');
    art.className = 'cos-art';
    const suit = document.createElement('img');
    suit.className = 'cos-suit';
    suit.alt = '';
    suit.src = costumeIcons[i];
    art.append(suit, packEl(c.flavor));
    const [w1, ...rest] = c.name.split(' ');
    const name = document.createElement('div');
    name.className = 'cos-name';
    name.innerHTML = `${w1}<br>${rest.join(' ')}`;
    const tag = document.createElement('span');
    tag.className = 'cos-tag';
    tag.textContent = c.tag;
    b.append(tag, art, name);
    b.addEventListener('click', () => {
      setOutfit({ ...outfit, costume: i });
      sfx.click();
    });
    box.append(b);
  });
}

function setOutfit(o: Outfit): void {
  outfit = o;
  prefs.set('hero', o);
  preview.set(o);
  scene.setOutfit(o);
  scene.setTheme(applyTheme());
  renderOptions();
  document.querySelectorAll('.cos-card').forEach((el, i) => {
    el.classList.toggle('on', i === o.costume);
    el.setAttribute('aria-pressed', String(i === o.costume));
  });
}

function openHero(): void {
  renderOptions();
  renderCostumes();
  show('hero');
  $('costumes').children[outfit.costume]?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

// ================================================================ забег

async function startRun(): Promise<void> {
  await scene.ready;
  tryFullscreen();
  if (series.used >= MAX_ATTEMPTS) {
    series = { used: 0, best: 0 };
    saveSeries();
  }
  resetHud();
  const hint = $('hint');
  hint.classList.remove('hidden');
  hint.style.animation = 'none';
  void hint.offsetWidth;
  hint.style.animation = '';
  show('playing');
  scene.startRun((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);
}

function pauseRun(): void {
  if (screen !== 'playing') return;
  scene.pause();
  show('paused');
}

function resumeRun(): void {
  if (screen !== 'paused') return;
  show('playing');
  scene.resume();
}

function toMenu(): void {
  scene.toIdle();
  refreshMenu();
  show('menu');
}

/** Выход посреди забега тоже тратит попытку — иначе можно перезапускать до удачного расклада. */
function quitRun(): void {
  series.used = Math.min(MAX_ATTEMPTS, series.used + 1);
  saveSeries();
  toMenu();
}

async function finishRun(r: RunResult): Promise<void> {
  if (screen !== 'playing') return;
  series.used = Math.min(MAX_ATTEMPTS, series.used + 1);
  const seriesRecord = r.score > series.best;
  series.best = Math.max(series.best, r.score);
  saveSeries();
  if (r.score > allTimeBest) {
    allTimeBest = r.score;
    prefs.set('best', r.score);
  }

  const friends = Math.floor(r.score / 2);
  $('over-count').textContent = pad(r.score);
  $('over-attempt').textContent = `${series.used}/${MAX_ATTEMPTS}`;
  const time = `${Math.floor(r.seconds / 60)}:${String(r.seconds % 60).padStart(2, '0')}`;
  $('over-badge').textContent = seriesRecord
    ? `Новый рекорд! · ${time} · уровень ${r.level + 1}`
    : `Забег окончен · ${time} · уровень ${r.level + 1}`;
  $('over-badge').classList.toggle('win', seriesRecord);
  $('over-title').textContent = `Собрано ${r.score} драже`;
  $('over-sub').textContent =
    friends > 0
      ? `Хватит угостить ${friends} ${plural(friends, ['друга', 'друзей', 'друзей'])} — по 2 драже каждому`
      : 'Собери хотя бы 2 драже, чтобы угостить друга';

  const packs = $('over-packs');
  packs.replaceChildren();
  for (let i = 0; i < FLAVOR_COUNT; i++) {
    const cell = document.createElement('div');
    cell.className = 'over-pack';
    const n = document.createElement('b');
    n.textContent = String(r.byFlavor[i]);
    cell.append(packEl(i), n);
    cell.title = FLAVORS[i].label;
    cell.style.animationDelay = `${i * 70}ms`;
    packs.append(cell);
  }

  const done = series.used >= MAX_ATTEMPTS;
  $('btn-again').textContent = done ? 'Новая серия' : 'Сыграть ещё';
  const note = $('over-note');
  const left = attemptsLeft();
  note.textContent = done
    ? `Попытки закончились. В зачёт идёт лучшая: ${series.best} драже.`
    : seriesRecord && series.used > 1
      ? `Это твоя лучшая попытка! Осталось ${left} ${plural(left, ['попытка', 'попытки', 'попыток'])}.`
      : `Осталось ${left} ${plural(left, ['попытка', 'попытки', 'попыток'])}.`;

  overAt = performance.now();
  show('over');

  const res = await submitScore({ name: nickname(), score: r.score, byFlavor: r.byFlavor, date: Date.now(), outfit });
  if ((screen as Screen) === 'over' && res.improved && res.rank) {
    note.textContent += ` ${res.rank}-е место в топ-${TOP_LIMIT}!`;
  }
}

// ================================================================ рейтинг

async function openBoard(from: Screen): Promise<void> {
  boardReturn = from;
  const list = $('board-list');
  list.replaceChildren();
  show('board');
  const top = await getTop();
  if (!top.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Пока пусто — стань первым!';
    list.append(li);
    return;
  }
  const me = nameKey(nickname());
  top.forEach((e, i) => {
    const li = document.createElement('li');
    if (e.key === me) li.classList.add('me');
    const rank = document.createElement('span');
    rank.className = 'rank';
    rank.textContent = String(i + 1);
    const av = img(headIcon(sanitizeOutfit(e.outfit), true));
    av.className = 'av';
    const nm = document.createElement('span');
    nm.className = 'nm';
    nm.textContent = e.name;
    const sc = document.createElement('span');
    sc.className = 'sc';
    const ico = document.createElement('img');
    ico.className = 'dragee-ico';
    ico.alt = '';
    ico.src = DRAGEE_ICON;
    sc.append(String(e.score), ico);
    li.append(rank, av, nm, sc);
    list.append(li);
  });
  list.querySelector('.me')?.scrollIntoView({ block: 'center' });
}

// ================================================================ прочее

function tryFullscreen(): void {
  // Только для тач-устройств: на Android даёт полный экран и альбомную ориентацию.
  if (!matchMedia('(pointer: coarse)').matches || document.fullscreenElement) return;
  const el = document.documentElement;
  if (!el.requestFullscreen) return;
  type Lockable = { lock?: (o: string) => Promise<void> };
  el.requestFullscreen({ navigationUI: 'hide' })
    .then(() => (window.screen.orientation as unknown as Lockable).lock?.('landscape'))
    .catch(() => {});
}

const portraitPhone = matchMedia('(orientation: portrait) and (max-width: 700px) and (pointer: coarse)');
portraitPhone.addEventListener('change', () => {
  if (portraitPhone.matches) pauseRun();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun();
});

window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (screen === 'playing') pauseRun();
    else if (screen === 'paused') resumeRun();
  } else if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    if (screen === 'over' && performance.now() - overAt > 600) {
      e.preventDefault();
      void startRun();
    } else if (screen === 'hero' && e.code === 'Enter') {
      e.preventDefault();
      void startRun();
    }
  }
});

// QR-код на десктопе: открыть игру на телефоне.
if (!matchMedia('(pointer: coarse)').matches) {
  const url = location.href.split('#')[0];
  QRCode.toCanvas($<HTMLCanvasElement>('qr'), url, {
    margin: 1,
    scale: 3,
    color: { dark: '#1c4d2e', light: '#ffffff' },
  })
    .then(() => $('desk-qr').classList.remove('hidden'))
    .catch(() => {});
}

// ================================================================ кнопки

const nick = $<HTMLInputElement>('nick');
nick.value = prefs.get('name', '');
nick.addEventListener('input', () => prefs.set('name', nick.value.trim().slice(0, 14)));
nick.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') nick.blur();
});

const on = (id: string, fn: () => void) =>
  $(id).addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).blur();
    fn();
  });

on('btn-play', () => {
  sfx.click();
  openHero();
});
on('btn-start', () => void startRun());
GENDERS.forEach((_, i) =>
  on('g-' + i, () => {
    if (outfit.gender !== i) setOutfit({ ...outfit, gender: i });
    sfx.click();
  }),
);
on('btn-hero-back', toMenu);
on('btn-board', () => void openBoard('menu'));
on('btn-board-back', () => show(boardReturn));
on('btn-pause', pauseRun);
on('btn-resume', resumeRun);
on('btn-quit', quitRun);
on('btn-again', () => void startRun());
on('btn-over-menu', toMenu);
on('btn-over-board', () => void openBoard('over'));
on('btn-mute', () => {
  setMuted(!isMuted());
  refreshMenu();
});

refreshMenu();
show('menu');
