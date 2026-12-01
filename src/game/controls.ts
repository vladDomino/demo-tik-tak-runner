import type { TickInput } from '../core/sim';

/**
 * Тап / клик в любом месте — прыжок, удержание — прыжок выше.
 * Клавиатура: Пробел / ↑ / W.
 */
export class Controls {
  enabled = false;
  private pointers = new Set<number>();
  private keyHeld = false;
  private pressed = false;

  constructor(el: HTMLElement) {
    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.pointers.add(e.pointerId);
      this.pressed = true;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* не критично */
      }
    });
    const release = (e: PointerEvent) => this.pointers.delete(e.pointerId);
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
    el.addEventListener('contextmenu', (e) => e.preventDefault());

    const isJump = (code: string) => code === 'Space' || code === 'ArrowUp' || code === 'KeyW';
    window.addEventListener('keydown', (e) => {
      if (!this.enabled || !isJump(e.code)) return;
      e.preventDefault();
      if (!e.repeat) this.pressed = true;
      this.keyHeld = true;
    });
    window.addEventListener('keyup', (e) => {
      if (isJump(e.code)) this.keyHeld = false;
    });
    window.addEventListener('blur', () => this.reset());
  }

  consume(): TickInput {
    const input: TickInput = { jumpPressed: this.pressed, jumpHeld: this.keyHeld || this.pointers.size > 0 };
    this.pressed = false;
    return input;
  }

  reset(): void {
    this.pointers.clear();
    this.keyHeld = false;
    this.pressed = false;
  }
}
