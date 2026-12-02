import type { Action, Input } from './Input';

/**
 * Optional on-screen touch controls (virtual stick + buttons + drag-to-look).
 * Feeds the same Input actions as keyboard/mouse, so gameplay code is unchanged.
 * Only enabled on touch-first devices.
 */
export class TouchControls {
  private root: HTMLDivElement;
  private stickId: number | null = null;
  private lookId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private lastLook = { x: 0, y: 0 };
  private knob: HTMLDivElement;
  private base: HTMLDivElement;

  static supported(): boolean {
    return typeof window !== 'undefined' && (window.matchMedia?.('(pointer: coarse)').matches ?? false) && 'ontouchstart' in window;
  }

  constructor(private input: Input) {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.innerHTML = `
      <style>
        #touch-controls { position: fixed; inset: 0; pointer-events: none; z-index: 5; display: none; }
        #touch-controls.on { display: block; }
        .tc-zone { position: absolute; top: 0; bottom: 0; pointer-events: auto; touch-action: none; }
        .tc-left { left: 0; width: 45%; }
        .tc-right { right: 0; width: 55%; }
        .tc-base { position: absolute; width: 120px; height: 120px; margin: -60px 0 0 -60px; border-radius: 50%;
          background: rgba(20,30,60,.35); border: 2px solid rgba(255,215,120,.6); display: none; }
        .tc-knob { position: absolute; left: 50%; top: 50%; width: 52px; height: 52px; margin: -26px 0 0 -26px; border-radius: 50%;
          background: radial-gradient(circle at 35% 35%, #ffe7a8, #c9922e); box-shadow: 0 0 12px rgba(255,200,90,.6); }
        .tc-btns { position: absolute; right: 18px; bottom: 18px; display: grid; grid-template-columns: repeat(3, 64px); gap: 10px; pointer-events: auto; }
        .tc-btn { width: 64px; height: 64px; border-radius: 50%; border: 2px solid rgba(255,215,120,.8); color: #fff3d0;
          background: rgba(25,35,75,.65); font: 700 12px Nunito, sans-serif; touch-action: none; user-select: none; }
        .tc-btn:active { background: rgba(255,200,90,.5); }
        .tc-top { position: absolute; top: 12px; left: 50%; transform: translateX(-50%); display: flex; gap: 8px; pointer-events: auto; }
        .tc-top .tc-btn { width: 52px; height: 40px; border-radius: 10px; }
      </style>
      <div class="tc-zone tc-left"></div>
      <div class="tc-zone tc-right"></div>
      <div class="tc-base"><div class="tc-knob"></div></div>
      <div class="tc-btns">
        <button class="tc-btn" data-a="ability2">2</button>
        <button class="tc-btn" data-a="ability3">3</button>
        <button class="tc-btn" data-a="ability4">4</button>
        <button class="tc-btn" data-a="interact">Use</button>
        <button class="tc-btn" data-a="cast">Bolt</button>
        <button class="tc-btn" data-a="potionHealth">Heal</button>
        <button class="tc-btn" data-a="dodge">Roll</button>
        <button class="tc-btn" data-a="attack">Attack</button>
        <button class="tc-btn" data-a="jump">Jump</button>
      </div>
      <div class="tc-top">
        <button class="tc-btn" data-a="inventory">Bag</button>
        <button class="tc-btn" data-a="quests">Quests</button>
        <button class="tc-btn" data-a="map">Map</button>
        <button class="tc-btn" data-a="pause">Menu</button>
      </div>`;
    document.body.appendChild(this.root);
    this.base = this.root.querySelector('.tc-base')!;
    this.knob = this.root.querySelector('.tc-knob')!;

    const left = this.root.querySelector('.tc-left') as HTMLElement;
    const right = this.root.querySelector('.tc-right') as HTMLElement;
    left.addEventListener('pointerdown', (e) => {
      this.stickId = e.pointerId;
      this.stickOrigin = { x: e.clientX, y: e.clientY };
      this.base.style.display = 'block';
      this.base.style.left = `${e.clientX}px`;
      this.base.style.top = `${e.clientY}px`;
      left.setPointerCapture(e.pointerId);
    });
    left.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stickId) return;
      const dx = e.clientX - this.stickOrigin.x;
      const dy = e.clientY - this.stickOrigin.y;
      const len = Math.min(50, Math.hypot(dx, dy));
      const a = Math.atan2(dy, dx);
      this.knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
      this.input.setVirtualAxis({ x: (Math.cos(a) * len) / 50, y: -(Math.sin(a) * len) / 50 });
    });
    const endStick = (e: PointerEvent) => {
      if (e.pointerId !== this.stickId) return;
      this.stickId = null;
      this.base.style.display = 'none';
      this.knob.style.transform = '';
      this.input.setVirtualAxis(null);
    };
    left.addEventListener('pointerup', endStick);
    left.addEventListener('pointercancel', endStick);

    right.addEventListener('pointerdown', (e) => {
      this.lookId = e.pointerId;
      this.lastLook = { x: e.clientX, y: e.clientY };
      right.setPointerCapture(e.pointerId);
    });
    right.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.lookId) return;
      this.input.addLook((e.clientX - this.lastLook.x) * 2, (e.clientY - this.lastLook.y) * 2);
      this.lastLook = { x: e.clientX, y: e.clientY };
    });
    const endLook = (e: PointerEvent) => {
      if (e.pointerId === this.lookId) this.lookId = null;
    };
    right.addEventListener('pointerup', endLook);
    right.addEventListener('pointercancel', endLook);

    this.root.querySelectorAll<HTMLButtonElement>('.tc-btn').forEach((b) => {
      const a = b.dataset.a as Action;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.input.pressVirtual(a, true);
      });
      const up = () => this.input.pressVirtual(a, false);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      b.addEventListener('pointerleave', up);
    });
  }

  /** Show only while playing. */
  setVisible(v: boolean): void {
    this.root.classList.toggle('on', v);
    if (!v) this.input.setVirtualAxis(null);
  }
}
