import { bus } from '../core/EventBus';

/** Tiny DOM helpers shared by all UI modules. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function sfx(name: 'click' | 'hover' | 'open' | 'close' | 'error' | 'buy' | 'equip'): void {
  bus.emit('ui:sfx', { name });
}

export function btn(label: string, onClick: () => void, cls = '', opts: { disabled?: boolean; title?: string; sfx?: boolean } = {}): HTMLButtonElement {
  const b = h('button', `btn ${cls}`.trim());
  b.type = 'button';
  b.innerHTML = `<span>${label}</span>`;
  if (opts.title) b.title = opts.title;
  b.disabled = !!opts.disabled;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!b.disabled) onClick();
  });
  return b;
}

export function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export function fmtTime(sec: number): string {
  const s = Math.floor(sec);
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  return hh > 0 ? `${hh}h ${String(mm).padStart(2, '0')}m` : `${mm}m ${String(s % 60).padStart(2, '0')}s`;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
