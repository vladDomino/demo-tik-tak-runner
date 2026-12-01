// Логическое разрешение игры: высота фиксирована, ширина — от 320 до VIEW_W_MAX
// в зависимости от пропорций экрана. Всё новое появляется за VIEW_W_MAX.
export const VIEW_W = 320;
export const VIEW_W_MAX = 440;
export const VIEW_H = 180;
export const GROUND_Y = 152;

/** Левая граница тела героя по X. */
export const HERO_X = 44;
/** Хитбокс героя (меньше рисунка — смерть не кажется нечестной). */
export const HERO_W = 12;
export const HERO_H = 34;

// Фиксированный шаг симуляции — одинаковое поведение на 60/90/120 Гц экранах.
export const DT = 1 / 60;

export const START_SPEED = 140; // px/s
export const MAX_SPEED = 430;
/** Каждый тик скорость приближается к максимуму на 1/SPEED_RAMP_TICKS остатка. */
export const SPEED_RAMP_TICKS = 7200;
/** Каждые LEVEL_SECONDS секунд — новый уровень сложности. */
export const LEVEL_SECONDS = 20;
export const MAX_LEVEL = 8;

export const GRAVITY = 1400;
export const JUMP_V = 380;
export const MAX_HOLD = 0.2; // сек удержания для высокого прыжка
export const COYOTE_TICKS = 5;
export const JUMP_BUFFER_TICKS = 7;

export const MAX_ATTEMPTS = 3;
