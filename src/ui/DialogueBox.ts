import type { GameApi } from '../game/GameApi';
import type { DialogueNode } from '../quests/Dialogue';
import { esc, h } from './dom';

const CPS = 55; // typewriter speed (characters per second)

/** Bottom-centre dialogue box with typewriter text and choice buttons. */
export class DialogueBox {
  readonly el: HTMLElement;
  private plate: HTMLElement;
  private typed: HTMLElement;
  private rest: HTMLElement;
  private choices: HTMLElement;
  private hint: HTMLElement;
  private node: DialogueNode | null = null;
  private chars = 0;
  private total = 0;
  private done = true;

  constructor(private game: GameApi, root: HTMLElement) {
    this.el = h('div', 'dialogue');
    this.el.innerHTML = `<div class="dlg-box panel"><div class="plate"></div><div class="dlg-text"><span class="typed"></span><span class="rest"></span></div><div class="dlg-choices"></div><div class="dlg-hint"></div></div>`;
    root.appendChild(this.el);
    this.plate = this.el.querySelector('.plate')!;
    this.typed = this.el.querySelector('.typed')!;
    this.rest = this.el.querySelector('.rest')!;
    this.choices = this.el.querySelector('.dlg-choices')!;
    this.hint = this.el.querySelector('.dlg-hint')!;
    this.el.querySelector('.dlg-box')!.addEventListener('click', () => this.finish());

    window.addEventListener('keydown', (e) => this.onKey(e), true);
  }

  private onKey(e: KeyboardEvent): void {
    if (this.game.mode !== 'dialogue' || !this.node) return;
    const n = this.node.choices.length;
    const digit = /^Digit([1-9])$/.exec(e.code);
    const go = e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'KeyF';
    if (!digit && !go) return;
    // Swallow the key so the gameplay input layer never sees it (prevents instant re-interaction / jumping).
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (digit) {
      const i = Number(digit[1]) - 1;
      if (i < n) this.choose(i);
      return;
    }
    if (!this.done) this.finish();
    else if (n === 1) this.choose(0);
  }

  private choose(i: number): void {
    this.game.chooseDialogue(i);
  }

  private finish(): void {
    if (this.done) return;
    this.chars = this.total;
    this.render();
  }

  private setNode(node: DialogueNode | null): void {
    this.node = node;
    if (!node) return;
    this.plate.textContent = node.speaker;
    this.chars = 0;
    this.total = node.text.length;
    this.done = false;
    this.choices.innerHTML = '';
    this.choices.classList.remove('show');
    node.choices.forEach((c, i) => {
      const b = h('button', 'btn choice', `<kbd>${i + 1}</kbd><span>${esc(c.label)}</span>`);
      b.type = 'button';
      b.dataset.nosfx = '1';
      b.addEventListener('click', (ev) => { ev.stopPropagation(); this.choose(i); });
      this.choices.appendChild(b);
    });
    this.hint.textContent = '';
    this.render();
  }

  private render(): void {
    const node = this.node;
    if (!node) return;
    const c = Math.floor(this.chars);
    this.typed.textContent = node.text.slice(0, c);
    this.rest.textContent = node.text.slice(c);
    if (c >= this.total && !this.done) {
      this.done = true;
    }
    if (this.done) {
      this.choices.classList.add('show');
      this.hint.innerHTML = node.choices.length === 1 ? '<kbd>Space</kbd> to continue' : `<kbd>1</kbd>–<kbd>${node.choices.length}</kbd> or click to answer`;
    } else this.hint.innerHTML = '<kbd>Space</kbd> skip';
  }

  update(dt: number): void {
    const d = this.game.mode === 'dialogue' ? this.game.dialogue : null;
    if (d !== this.node) this.setNode(d);
    if (!d || this.done) return;
    const before = Math.floor(this.chars);
    this.chars += dt * CPS;
    if (Math.floor(this.chars) !== before) this.render();
  }
}
