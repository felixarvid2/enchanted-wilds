/**
 * Action-based input layer. Gameplay code only reads actions/axes from here,
 * never raw keys, so touch controls can later feed the same InputState
 * (see `setVirtualAxis` / `pressVirtual`).
 */
export type Action =
  | 'jump'
  | 'sprint'
  | 'dodge'
  | 'attack'
  | 'cast'
  | 'interact'
  | 'ability1'
  | 'ability2'
  | 'ability3'
  | 'ability4'
  | 'potionHealth'
  | 'potionMana'
  | 'inventory'
  | 'quests'
  | 'map'
  | 'pause'
  | 'lockOn';

const KEY_BINDINGS: Record<string, Action> = {
  Space: 'jump',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyC: 'dodge',
  AltLeft: 'dodge',
  KeyE: 'interact',
  KeyF: 'interact',
  Digit1: 'ability1',
  Digit2: 'ability2',
  Digit3: 'ability3',
  Digit4: 'ability4',
  KeyQ: 'potionHealth',
  KeyR: 'potionMana',
  KeyI: 'inventory',
  Tab: 'inventory',
  KeyJ: 'quests',
  KeyL: 'quests',
  KeyM: 'map',
  Escape: 'pause',
  KeyP: 'pause',
  KeyT: 'lockOn',
};

export class Input {
  /** Movement axis, x = strafe right, y = forward. Normalised to length <= 1. */
  readonly move = { x: 0, y: 0 };
  /** Accumulated look delta since last frame (pixels). */
  readonly look = { x: 0, y: 0 };

  private down = new Set<Action>();
  private pressed = new Set<Action>();
  private released = new Set<Action>();
  private keys = new Set<string>();
  private virtualMove: { x: number; y: number } | null = null;
  private canvas: HTMLElement;
  mouseSensitivity = 1;
  invertY = false;
  /** When false, gameplay input is ignored (menus open). */
  enabled = true;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.clearAll());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      if (document.pointerLockElement !== canvas) {
        this.requestPointerLock();
        return;
      }
      if (e.button === 0) this.setAction('attack', true);
      if (e.button === 2) this.setAction('cast', true);
      if (e.button === 1) this.setAction('lockOn', true);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.setAction('attack', false);
      if (e.button === 2) this.setAction('cast', false);
      if (e.button === 1) this.setAction('lockOn', false);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas && this.enabled) {
        this.look.x += e.movementX * this.mouseSensitivity;
        this.look.y += e.movementY * this.mouseSensitivity * (this.invertY ? -1 : 1);
      }
    });
  }

  requestPointerLock(): void {
    try {
      const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      /* pointer lock unsupported (e.g. headless tests) */
    }
  }

  exitPointerLock(): void {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  get pointerLocked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  private onKey(e: KeyboardEvent, isDown: boolean): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (isDown) this.keys.add(e.code);
    else this.keys.delete(e.code);
    const action = KEY_BINDINGS[e.code];
    if (action) {
      if (e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Alt')) e.preventDefault();
      if (isDown && e.repeat) return;
      this.setAction(action, isDown);
    }
  }

  private setAction(action: Action, isDown: boolean): void {
    if (isDown) {
      if (!this.down.has(action)) this.pressed.add(action);
      this.down.add(action);
    } else {
      if (this.down.has(action)) this.released.add(action);
      this.down.delete(action);
    }
  }

  /** For touch controls: press/release a virtual button. */
  pressVirtual(action: Action, isDown: boolean): void {
    this.setAction(action, isDown);
  }

  /** For touch controls: drive the movement stick (null to release). */
  setVirtualAxis(axis: { x: number; y: number } | null): void {
    this.virtualMove = axis;
  }

  /** For touch controls: add camera look delta. */
  addLook(dx: number, dy: number): void {
    this.look.x += dx;
    this.look.y += dy;
  }

  isDown(a: Action): boolean {
    return this.down.has(a);
  }
  wasPressed(a: Action): boolean {
    return this.pressed.has(a);
  }
  wasReleased(a: Action): boolean {
    return this.released.has(a);
  }

  /** Call at the start of each frame to compute the move axis. */
  update(): void {
    let x = 0;
    let y = 0;
    if (this.virtualMove) {
      x = this.virtualMove.x;
      y = this.virtualMove.y;
    } else {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    }
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    this.move.x = this.enabled ? x : 0;
    this.move.y = this.enabled ? y : 0;
  }

  /** Call at the end of each frame. */
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
    this.look.x = 0;
    this.look.y = 0;
  }

  /** Consume a pressed action so later systems in the same frame don't also react to it. */
  consume(a: Action): void {
    this.pressed.delete(a);
  }

  clearAll(): void {
    this.down.clear();
    this.keys.clear();
    this.pressed.clear();
    this.released.clear();
  }
}
