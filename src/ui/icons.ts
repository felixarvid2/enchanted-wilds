import { getItem, type ItemDef } from '../items/ItemDB';

/** Procedural SVG icons (item icons are tinted by ItemDef.color). */

export function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  r = Math.round(r + (t - r) * p);
  g = Math.round(g + (t - g) * p);
  b = Math.round(b + (t - b) * p);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

let uid = 0;
const cache = new Map<string, string>();

function svg(body: string, vb = 48): string {
  return `<svg viewBox="0 0 ${vb} ${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">${body}</svg>`;
}

function lg(id: string, c1: string, c2: string, vertical = true): string {
  return `<linearGradient id="${id}" x1="0" y1="0" x2="${vertical ? 0 : 1}" y2="${vertical ? 1 : 1}"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`;
}

const GOLD = '#f0c04a';
const GOLD_D = '#a8741c';
const WOOD = '#8a5a2b';

export function itemIconSvg(key: string, color: string): string {
  const ck = key + color;
  const hit = cache.get(ck);
  if (hit) return hit;
  const id = `ig${uid++}`;
  const hi = shade(color, 0.55);
  const lo = shade(color, -0.45);
  const defs = `<defs>${lg(id, hi, lo)}${lg(id + 'g', '#ffe9a0', GOLD_D)}${lg(id + 'w', '#b57a3c', '#5c3a18')}</defs>`;
  const F = `url(#${id})`;
  const G = `url(#${id}g)`;
  const W = `url(#${id}w)`;
  let b = '';
  switch (key) {
    case 'sword':
      b = `<g transform="rotate(42 24 24) translate(0 -1)"><path d="M24 1 L28.5 7 V30 H19.5 V7Z" fill="${F}" stroke="${lo}" stroke-width="1"/><path d="M24 3 V30" stroke="${shade(color, 0.8)}" stroke-width="1.2" opacity=".7"/><rect x="13" y="30" width="22" height="4.5" rx="2.2" fill="${G}" stroke="${GOLD_D}" stroke-width=".8"/><rect x="21.7" y="34.5" width="4.6" height="8" rx="1.5" fill="${W}"/><circle cx="24" cy="45" r="3.2" fill="${G}" stroke="${GOLD_D}" stroke-width=".8"/></g>`;
      break;
    case 'axe':
      b = `<g transform="rotate(35 24 24)"><rect x="21.8" y="5" width="4.4" height="40" rx="2" fill="${W}"/><path d="M26 6 C43 4 46 24 26 29 Z" fill="${F}" stroke="${lo}" stroke-width="1"/><path d="M22 10 L14 15 L22 20Z" fill="${F}" stroke="${lo}" stroke-width="1"/><path d="M30 10 C38 11 40 19 31 23" fill="none" stroke="${shade(color, 0.8)}" stroke-width="1.4" opacity=".7"/><rect x="20" y="28" width="8" height="3" rx="1.5" fill="${G}"/></g>`;
      break;
    case 'armor':
      b = `<path d="M13 6 L20 10 Q24 13 28 10 L35 6 L44 14 L39 23 L35 21 V41 Q24 45 13 41 V21 L9 23 L4 14Z" fill="${F}" stroke="${lo}" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 14 V42" stroke="${lo}" stroke-width="1" opacity=".6"/><rect x="13" y="29" width="22" height="3.6" fill="${G}" stroke="${GOLD_D}" stroke-width=".7"/><circle cx="24" cy="30.8" r="2.4" fill="${shade(color, 0.7)}" stroke="${GOLD_D}" stroke-width=".7"/><path d="M16 12 L11 17" stroke="#fff" stroke-width="1.4" opacity=".4" stroke-linecap="round"/>`;
      break;
    case 'charm':
      b = `<path d="M11 5 Q24 27 37 5" fill="none" stroke="${GOLD_D}" stroke-width="2.2"/><circle cx="24" cy="30" r="13" fill="${G}" stroke="${GOLD_D}" stroke-width="1.2"/><circle cx="24" cy="30" r="8.6" fill="${F}" stroke="${lo}" stroke-width="1"/><ellipse cx="21" cy="26.5" rx="3" ry="2" fill="#fff" opacity=".55" transform="rotate(-30 21 26.5)"/>`;
      break;
    case 'ring':
      b = `<ellipse cx="24" cy="31" rx="13" ry="11" fill="none" stroke="${GOLD_D}" stroke-width="6"/><ellipse cx="24" cy="31" rx="13" ry="11" fill="none" stroke="${G}" stroke-width="3.6"/><path d="M24 5 L32 13 L24 22 L16 13Z" fill="${F}" stroke="${lo}" stroke-width="1.1" stroke-linejoin="round"/><path d="M16 13 H32 M24 5 V22" stroke="#fff" stroke-width=".8" opacity=".45"/>`;
      break;
    case 'amulet':
      b = `<path d="M8 4 L24 24 L40 4" fill="none" stroke="${GOLD_D}" stroke-width="2.4" stroke-dasharray="3 1.6"/><path d="M24 20 L35 26 V38 L24 45 L13 38 V26Z" fill="${G}" stroke="${GOLD_D}" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 25 L31 29 V36 L24 40.5 L17 36 V29Z" fill="${F}" stroke="${lo}" stroke-width="1"/><path d="M17 29 L24 33 L31 29 M24 33 V40" stroke="#fff" stroke-width=".8" opacity=".4" fill="none"/>`;
      break;
    case 'potion':
      b = `<path d="M18 13 V21 L8 35 Q6 44 15 44 H33 Q42 44 40 35 L30 21 V13Z" fill="rgba(210,235,255,.18)" stroke="#dbe9ff" stroke-width="1.6" stroke-linejoin="round"/><path d="M12 31 Q24 27 36 31 L40 35 Q42 44 33 44 H15 Q6 44 8 35Z" fill="${F}"/><path d="M12 31 Q24 27 36 31" stroke="${hi}" stroke-width="1.4" fill="none"/><circle cx="20" cy="37" r="1.8" fill="#fff" opacity=".55"/><circle cx="28" cy="39" r="1.2" fill="#fff" opacity=".5"/><rect x="17" y="7" width="14" height="7" rx="2" fill="${W}" stroke="#4a2c10" stroke-width=".8"/><path d="M20 15 V22 L13 32" stroke="#fff" stroke-width="1.6" opacity=".4" fill="none" stroke-linecap="round"/>`;
      break;
    case 'heart':
      b = `<path d="M24 43 C6 30 4 18 10 11 C16 5 22 8 24 14 C26 8 32 5 38 11 C44 18 42 30 24 43Z" fill="${F}" stroke="${GOLD}" stroke-width="2" stroke-linejoin="round"/><path d="M24 14 V41 M10 14 L24 24 L38 14" stroke="#fff" stroke-width=".9" opacity=".3" fill="none"/><ellipse cx="15" cy="15" rx="3.6" ry="2.2" fill="#fff" opacity=".6" transform="rotate(-35 15 15)"/>`;
      break;
    case 'flower': {
      let petals = '';
      for (let i = 0; i < 6; i++) petals += `<ellipse cx="24" cy="12" rx="5.2" ry="9" fill="${F}" stroke="${lo}" stroke-width=".8" transform="rotate(${i * 60} 24 24)"/>`;
      b = `${petals}<circle cx="24" cy="24" r="6" fill="${G}" stroke="${GOLD_D}" stroke-width="1"/><circle cx="22.5" cy="22.5" r="1.8" fill="#fff" opacity=".6"/>`;
      break;
    }
    case 'mushroom':
      b = `<path d="M19 28 H29 L30 43 Q24 46 18 43Z" fill="#f4e9d3" stroke="#b9a583" stroke-width="1"/><path d="M5 28 C5 11 43 11 43 28 Q24 33 5 28Z" fill="${F}" stroke="${lo}" stroke-width="1.2"/><circle cx="15" cy="21" r="2.6" fill="#fff" opacity=".75"/><circle cx="26" cy="17" r="2" fill="#fff" opacity=".75"/><circle cx="34" cy="23" r="2.6" fill="#fff" opacity=".75"/>`;
      break;
    case 'ore':
      b = `<path d="M6 36 L10 22 L20 14 L32 16 L42 26 L40 38 L28 43 L12 42Z" fill="${F}" stroke="${lo}" stroke-width="1.4" stroke-linejoin="round"/><path d="M10 22 L22 26 L20 14 M22 26 L32 16 M22 26 L28 43 M22 26 L42 26 M22 26 L12 42" stroke="${lo}" stroke-width=".9" fill="none" opacity=".6"/><path d="M20 14 L32 16 L22 26Z" fill="#fff" opacity=".25"/><circle cx="33" cy="32" r="2" fill="#ffd36b"/><circle cx="14" cy="34" r="1.4" fill="#ffd36b"/>`;
      break;
    case 'crystal':
      b = `<path d="M24 3 L33 13 L31 40 L24 45 L17 40 L15 13Z" fill="${F}" stroke="${lo}" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 3 L24 45 M15 13 L33 13 M17 40 L24 22 L31 40" stroke="#fff" stroke-width=".9" opacity=".4" fill="none"/><path d="M15 13 L24 3 L24 22Z" fill="#fff" opacity=".3"/><path d="M12 26 L7 20 L7 36 L12 40Z M36 28 L41 22 L41 37 L36 41Z" fill="${F}" stroke="${lo}" stroke-width="1"/>`;
      break;
    case 'pelt':
      b = `<path d="M8 12 Q24 4 40 12 L44 26 Q38 30 40 38 Q30 44 24 40 Q18 44 8 38 Q10 30 4 26Z" fill="${F}" stroke="${lo}" stroke-width="1.3" stroke-linejoin="round"/><path d="M12 16 L16 22 M20 12 L22 20 M30 12 L28 20 M36 16 L32 22 M14 30 L18 34 M34 30 L30 34" stroke="${lo}" stroke-width="1.4" stroke-linecap="round" opacity=".6"/><path d="M12 14 Q24 9 36 14" stroke="#fff" stroke-width="1.4" opacity=".35" fill="none"/>`;
      break;
    case 'moss':
      b = `<path d="M24 44 C22 34 12 30 8 18 C16 18 22 24 24 32 C24 22 20 12 24 4 C28 12 26 22 26 32 C28 24 34 18 42 18 C38 30 28 34 26 44Z" fill="${F}" stroke="${lo}" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 42 V10 M24 34 L14 22 M26 34 L36 22" stroke="${lo}" stroke-width=".9" fill="none" opacity=".55"/><circle cx="14" cy="14" r="2" fill="${hi}" opacity=".8"/><circle cx="35" cy="12" r="1.6" fill="${hi}" opacity=".8"/>`;
      break;
    case 'lantern':
      b = `<path d="M17 10 Q24 -1 31 10" fill="none" stroke="${GOLD_D}" stroke-width="2"/><rect x="15" y="9" width="18" height="5" rx="2" fill="${G}" stroke="${GOLD_D}" stroke-width=".8"/><rect x="14" y="14" width="20" height="23" rx="4" fill="rgba(255,240,180,.25)" stroke="${GOLD}" stroke-width="2"/><path d="M24 33 C17 30 20 24 24 18 C28 24 31 30 24 33Z" fill="${F}"/><path d="M24 31 C21 29 23 26 24 23 C26 26 27 29 24 31Z" fill="#fff6c8"/><rect x="13" y="37" width="22" height="6" rx="2" fill="${G}" stroke="${GOLD_D}" stroke-width=".8"/>`;
      break;
    case 'sigil':
      b = `<circle cx="24" cy="24" r="19" fill="rgba(20,30,70,.5)" stroke="${GOLD}" stroke-width="2.4"/><circle cx="24" cy="24" r="14.5" fill="none" stroke="${GOLD_D}" stroke-width="1" stroke-dasharray="2 2.5"/><path d="M24 9 L36 24 L24 39 L12 24Z" fill="${F}" stroke="${lo}" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 9 V39 M12 24 H36" stroke="#fff" stroke-width=".9" opacity=".5"/><circle cx="24" cy="24" r="3" fill="#fff" opacity=".8"/>`;
      break;
    default:
      b = `<circle cx="24" cy="24" r="14" fill="${F}" stroke="${lo}" stroke-width="2"/><text x="24" y="30" text-anchor="middle" font-size="18" fill="#fff" font-family="serif">?</text>`;
  }
  const out = svg(defs + b);
  cache.set(ck, out);
  return out;
}

const CAT_TINT: Record<string, string> = {
  weapon: '#ff8a5c', armor: '#6aa8ff', trinket: '#ffd24a', consumable: '#ff6b9a', material: '#7fd6a4', quest: '#c79bff',
};

/** Gem-like item frame with icon. */
export function itemIcon(def: ItemDef | string, extraCls = ''): string {
  const d = typeof def === 'string' ? getItem(def) : def;
  const tint = CAT_TINT[d.category] ?? '#9fb2ff';
  return `<span class="ficon ${extraCls}" style="--tint:${tint}">${itemIconSvg(d.icon, d.color)}</span>`;
}

// ------------------------------------------------------------------ abilities & UI glyphs

export function abilityIconSvg(key: string, color: string): string {
  const ck = 'ab' + key + color;
  const hit = cache.get(ck);
  if (hit) return hit;
  const id = `ia${uid++}`;
  const hi = shade(color, 0.7);
  const lo = shade(color, -0.4);
  const defs = `<defs><radialGradient id="${id}"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="${hi}"/><stop offset="1" stop-color="${lo}"/></radialGradient></defs>`;
  let b = '';
  switch (key) {
    case 'bolt':
      b = `<circle cx="24" cy="24" r="17" fill="${color}" opacity=".18"/><path d="M28 3 L12 27 H22 L18 45 L37 19 H26Z" fill="url(#${id})" stroke="${lo}" stroke-width="1.4" stroke-linejoin="round"/><circle cx="10" cy="12" r="2" fill="${hi}"/><circle cx="39" cy="34" r="1.8" fill="${hi}"/>`;
      break;
    case 'whirl':
      b = `<g fill="none" stroke-linecap="round"><path d="M24 7 A17 17 0 0 1 41 24" stroke="${lo}" stroke-width="7"/><path d="M24 7 A17 17 0 0 1 41 24" stroke="${color}" stroke-width="4.5"/><path d="M41 28 A17 17 0 0 1 24 41" stroke="${lo}" stroke-width="7"/><path d="M41 28 A17 17 0 0 1 24 41" stroke="${color}" stroke-width="4.5"/><path d="M20 41 A17 17 0 0 1 7 24" stroke="${lo}" stroke-width="7"/><path d="M20 41 A17 17 0 0 1 7 24" stroke="${color}" stroke-width="4.5"/><path d="M7 20 A17 17 0 0 1 20 7" stroke="${hi}" stroke-width="3"/></g><circle cx="24" cy="24" r="4" fill="url(#${id})"/>`;
      break;
    case 'nova': {
      let rays = '';
      for (let i = 0; i < 8; i++) rays += `<path d="M24 24 L21.5 8 L24 3 L26.5 8Z" fill="${i % 2 ? color : hi}" stroke="${lo}" stroke-width=".8" transform="rotate(${i * 45} 24 24)"/>`;
      b = `${rays}<circle cx="24" cy="24" r="7" fill="url(#${id})" stroke="${lo}" stroke-width="1"/>`;
      break;
    }
    case 'bloom': {
      let p = '';
      for (let i = 0; i < 5; i++) p += `<ellipse cx="24" cy="13" rx="6" ry="9.5" fill="${i % 2 ? color : hi}" stroke="${lo}" stroke-width=".9" transform="rotate(${i * 72} 24 24)"/>`;
      b = `${p}<circle cx="24" cy="24" r="6.5" fill="#ffe28a" stroke="#b8862a" stroke-width="1"/><path d="M24 20 V28 M20 24 H28" stroke="#fff" stroke-width="2" stroke-linecap="round"/>`;
      break;
    }
    default:
      b = `<circle cx="24" cy="24" r="16" fill="url(#${id})"/>`;
  }
  const out = svg(defs + b);
  cache.set(ck, out);
  return out;
}

export const UI_ICONS: Record<string, string> = {
  lock: svg('<rect x="11" y="21" width="26" height="20" rx="4" fill="#cfd6ee"/><path d="M16 21 V15 A8 8 0 0 1 32 15 V21" fill="none" stroke="#cfd6ee" stroke-width="4"/><circle cx="24" cy="31" r="3" fill="#2a3566"/>'),
  coin: svg('<circle cx="24" cy="24" r="19" fill="#f2b630" stroke="#a8741c" stroke-width="2.5"/><circle cx="24" cy="24" r="13.5" fill="none" stroke="#fff3b0" stroke-width="1.6" opacity=".8"/><path d="M24 14 L27 21 L34 22 L29 27 L30 34 L24 30.5 L18 34 L19 27 L14 22 L21 21Z" fill="#fff3b0" opacity=".9"/>'),
  crown: svg('<path d="M6 36 L4 14 L15 24 L24 8 L33 24 L44 14 L42 36Z" fill="#f0c04a" stroke="#a8741c" stroke-width="2" stroke-linejoin="round"/><rect x="6" y="36" width="36" height="6" rx="2" fill="#d99a28" stroke="#a8741c" stroke-width="1.6"/><circle cx="24" cy="26" r="3" fill="#e0364a"/><circle cx="14" cy="30" r="2" fill="#4da6ff"/><circle cx="34" cy="30" r="2" fill="#4da6ff"/>'),
  quest: svg('<path d="M10 8 H34 A4 4 0 0 1 38 12 V40 H14 A4 4 0 0 1 10 36Z" fill="#f1dfb0" stroke="#a8741c" stroke-width="2"/><path d="M16 18 H32 M16 25 H32 M16 32 H26" stroke="#7a5a2a" stroke-width="2.4" stroke-linecap="round"/>'),
  info: svg('<circle cx="24" cy="24" r="18" fill="#6aa8ff" stroke="#dbe9ff" stroke-width="2.5"/><circle cx="24" cy="15" r="2.6" fill="#fff"/><rect x="21.6" y="21" width="4.8" height="15" rx="2.4" fill="#fff"/>'),
  warn: svg('<path d="M24 5 L45 41 H3Z" fill="#ff9b3d" stroke="#ffe0a8" stroke-width="2.5" stroke-linejoin="round"/><rect x="22" y="17" width="4" height="13" rx="2" fill="#4a2208"/><circle cx="24" cy="35" r="2.4" fill="#4a2208"/>'),
  level: svg('<path d="M24 3 L29.5 17 L44 18 L33 28 L36.5 43 L24 35 L11.5 43 L15 28 L4 18 L18.5 17Z" fill="#ffd84d" stroke="#a8741c" stroke-width="2" stroke-linejoin="round"/>'),
  item: svg('<path d="M8 20 H40 V40 A3 3 0 0 1 37 43 H11 A3 3 0 0 1 8 40Z" fill="#b9792f" stroke="#5c3a18" stroke-width="2"/><path d="M6 20 V13 A4 4 0 0 1 10 9 H38 A4 4 0 0 1 42 13 V20Z" fill="#d99a4a" stroke="#5c3a18" stroke-width="2"/><rect x="20" y="18" width="8" height="10" rx="2" fill="#f2c14e" stroke="#5c3a18" stroke-width="1.6"/>'),
  poison: svg('<path d="M24 4 C24 4 9 20 9 30 A15 15 0 0 0 39 30 C39 20 24 4 24 4Z" fill="#7dff4d" stroke="#2c7a14" stroke-width="2.2"/><circle cx="19" cy="31" r="3" fill="#2c7a14" opacity=".6"/><ellipse cx="18" cy="22" rx="2.6" ry="4.4" fill="#fff" opacity=".5" transform="rotate(25 18 22)"/>'),
  slow: svg('<g stroke="#bfe6ff" stroke-width="3.2" stroke-linecap="round"><path d="M24 5 V43 M7.5 14.5 L40.5 33.5 M7.5 33.5 L40.5 14.5"/><path d="M19 8 L24 13 L29 8 M19 40 L24 35 L29 40" stroke-width="2.4" fill="none"/></g>'),
  skull: svg('<path d="M24 5 C12 5 7 14 8 23 C9 28 13 29 14 32 V39 H34 V32 C35 29 39 28 40 23 C41 14 36 5 24 5Z" fill="#e8ecf8" stroke="#8a93b8" stroke-width="2"/><circle cx="17" cy="23" r="5" fill="#1a1f3c"/><circle cx="31" cy="23" r="5" fill="#1a1f3c"/><path d="M22 30 L24 34 L26 30Z" fill="#1a1f3c"/><path d="M19 39 V34 M24 39 V35 M29 39 V34" stroke="#8a93b8" stroke-width="2"/>'),
  gate: svg('<path d="M7 42 V20 A17 17 0 0 1 41 20 V42" fill="none" stroke="currentColor" stroke-width="5"/><path d="M16 42 V22 M24 42 V16 M32 42 V22" stroke="currentColor" stroke-width="3.5"/>'),
  chest: svg('<path d="M7 22 H41 V40 H7Z" fill="#b9792f" stroke="#4a2c10" stroke-width="2.4"/><path d="M7 22 V16 A9 9 0 0 1 16 8 H32 A9 9 0 0 1 41 16 V22Z" fill="#d99a4a" stroke="#4a2c10" stroke-width="2.4"/><rect x="20" y="19" width="8" height="10" rx="2" fill="#ffd84d" stroke="#4a2c10" stroke-width="1.8"/>'),
  close: svg('<path d="M12 12 L36 36 M36 12 L12 36" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>'),
  check: svg('<path d="M10 25 L20 35 L39 13" stroke="currentColor" stroke-width="6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'),
  dodge: svg('<g fill="none" stroke="#bfe6ff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 34 A16 16 0 0 1 36 14"/><path d="M36 6 V15 H27"/><path d="M38 24 A16 16 0 0 1 14 38" opacity=".6"/></g>'),
  emblem: svg('<defs><linearGradient id="emg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#f0c04a"/><stop offset="1" stop-color="#a8741c"/></linearGradient></defs><path d="M24 3 L28 14 L40 14 L30 21 L34 33 L24 26 L14 33 L18 21 L8 14 L20 14Z" fill="url(#emg)" stroke="#6b4510" stroke-width="1.2" stroke-linejoin="round"/><path d="M24 30 C16 36 10 44 10 44 M24 30 C32 36 38 44 38 44" stroke="#f0c04a" stroke-width="2.4" fill="none" stroke-linecap="round"/><circle cx="24" cy="18" r="3" fill="#4da6ff"/>', 48),
  hero: svg('<defs><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3a78"/><stop offset="1" stop-color="#101a40"/></linearGradient></defs><rect width="48" height="48" fill="url(#hg)"/><path d="M4 48 C6 38 14 35 24 35 C34 35 42 38 44 48Z" fill="#c8392b"/><path d="M14 48 C14 40 18 37 24 37 C30 37 34 40 34 48Z" fill="#7a5a3a"/><rect x="20.5" y="29" width="7" height="8" rx="2" fill="#e9b98f"/><ellipse cx="24" cy="22" rx="9.6" ry="11" fill="#f1c7a1"/><path d="M13.5 22 C11 10 20 6 26 7 C33 8 37 14 34.5 23 C34 18 31 14 27 14 C22 15 18 14 15 18 C14.5 19 14 20.5 13.5 22Z" fill="#8a4a22"/><path d="M12 24 C10 16 14 10 20 9 C16 12 15 18 15.5 24Z" fill="#6e3a18"/><circle cx="20" cy="23" r="1.5" fill="#2a1a10"/><circle cx="28.5" cy="23" r="1.5" fill="#2a1a10"/><path d="M21.5 29 Q24 31 27 29" stroke="#a0603c" stroke-width="1.2" fill="none" stroke-linecap="round"/>'),
};

export function icon(name: string, cls = ''): string {
  return `<span class="gi ${cls}">${UI_ICONS[name] ?? ''}</span>`;
}
