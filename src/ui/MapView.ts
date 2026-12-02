import { REGIONS, WORLD_HALF_SIZE } from '../core/types';
import { hasFlag } from '../game/GameState';
import type { GameApi } from '../game/GameApi';
import { BOSSES, DOORS, LOCATIONS, NPCS } from '../world/WorldData';
import { h } from './dom';
import { terrainCanvas } from './mapart';

const LABEL_AT: Record<string, [number, number]> = { forest: [-80, 172], plains: [0, -70], valley: [270, -85], swamp: [-270, -85], castle: [0, -372] };

interface Marker { x: number; z: number; sx: number; sy: number; label: string; sub?: string; r: number }

/** Interactive parchment world map (pan: drag, zoom: wheel / buttons). */
export class MapView {
  readonly el: HTMLElement;
  private cv: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tip: HTMLElement;
  private cx = 0;
  private cz = 0;
  private zoom = 1;
  private markers: Marker[] = [];
  private drag: { x: number; y: number; cx: number; cz: number } | null = null;
  private w = 0;
  private hgt = 0;
  private dpr = 1;
  private fogKey = '';
  private fogCv: HTMLCanvasElement | null = null;
  private t = 0;
  private ro: ResizeObserver;
  private hoverPos: [number, number] | null = null;

  constructor(private game: GameApi) {
    this.el = h('div', 'map-view');
    this.cv = h('canvas', 'map-canvas');
    this.ctx = this.cv.getContext('2d')!;
    this.tip = h('div', 'map-tip');
    const zoomBox = h('div', 'map-zoom');
    const mk = (label: string, title: string, fn: () => void) => {
      const b = h('button', 'btn small', `<span>${label}</span>`);
      b.type = 'button';
      b.title = title;
      b.addEventListener('click', fn);
      return b;
    };
    zoomBox.append(mk('+', 'Zoom in', () => this.setZoom(this.zoom * 1.4)), mk('−', 'Zoom out', () => this.setZoom(this.zoom / 1.4)), mk('◎', 'Centre on player', () => this.center()));
    this.el.append(this.cv, this.tip, zoomBox, h('div', 'map-compass', '<span>N</span>'));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.el);

    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.setZoom(this.zoom * (e.deltaY < 0 ? 1.18 : 1 / 1.18), e); }, { passive: false });
    this.cv.addEventListener('pointerdown', (e) => { this.drag = { x: e.clientX, y: e.clientY, cx: this.cx, cz: this.cz }; this.cv.setPointerCapture(e.pointerId); this.cv.classList.add('drag'); });
    this.cv.addEventListener('pointerup', () => { this.drag = null; this.cv.classList.remove('drag'); });
    this.cv.addEventListener('pointermove', (e) => {
      const r = this.cv.getBoundingClientRect();
      this.hoverPos = [e.clientX - r.left, e.clientY - r.top];
      if (this.drag) {
        const s = this.scale();
        this.cx = this.drag.cx - (e.clientX - this.drag.x) / s;
        this.cz = this.drag.cz - (e.clientY - this.drag.y) / s;
        this.clampView();
      }
      this.updateTip();
    });
    this.cv.addEventListener('pointerleave', () => { this.hoverPos = null; this.tip.style.display = 'none'; });
  }

  private baseScale(): number {
    return Math.min(this.w, this.hgt) / (WORLD_HALF_SIZE * 2 + 40);
  }
  private scale(): number {
    return this.baseScale() * this.zoom;
  }

  private resize(): void {
    const r = this.el.getBoundingClientRect();
    this.w = Math.max(10, r.width);
    this.hgt = Math.max(10, r.height);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cv.width = Math.round(this.w * this.dpr);
    this.cv.height = Math.round(this.hgt * this.dpr);
    this.cv.style.width = this.w + 'px';
    this.cv.style.height = this.hgt + 'px';
    this.draw();
  }

  private clampView(): void {
    const lim = WORLD_HALF_SIZE;
    this.cx = Math.max(-lim, Math.min(lim, this.cx));
    this.cz = Math.max(-lim, Math.min(lim, this.cz));
  }

  private setZoom(z: number, e?: WheelEvent): void {
    const nz = Math.max(1, Math.min(5, z));
    if (e) {
      const r = this.cv.getBoundingClientRect();
      const mx = e.clientX - r.left - this.w / 2;
      const my = e.clientY - r.top - this.hgt / 2;
      const wx = this.cx + mx / this.scale();
      const wz = this.cz + my / this.scale();
      this.zoom = nz;
      this.cx = wx - mx / this.scale();
      this.cz = wz - my / this.scale();
    } else this.zoom = nz;
    if (this.zoom === 1) { this.cx = 0; this.cz = 0; }
    this.clampView();
    this.updateTip();
  }

  center(): void {
    const p = this.game.player.position;
    this.zoom = Math.max(this.zoom, 2);
    this.cx = p.x;
    this.cz = p.z;
    this.clampView();
  }

  /** Called when the panel opens. */
  open(): void {
    this.zoom = 1;
    this.cx = 0;
    this.cz = 0;
    requestAnimationFrame(() => this.resize());
  }

  private fog(): HTMLCanvasElement {
    const base = terrainCanvas(this.game.world.physics, 'parchment');
    const visited = Object.values(REGIONS).filter((r) => hasFlag(`region_${r.id}`) || this.game.world.currentRegion === r.id).map((r) => r.id);
    const key = visited.join(',');
    if (this.fogCv && key === this.fogKey) return this.fogCv;
    const c = this.fogCv ?? document.createElement('canvas');
    c.width = base.width;
    c.height = base.height;
    const x = c.getContext('2d')!;
    x.clearRect(0, 0, c.width, c.height);
    x.drawImage(base, 0, 0);
    x.globalCompositeOperation = 'source-atop';
    const px = (v: number) => (v + WORLD_HALF_SIZE) / this.game.world.physics.res;
    for (const r of Object.values(REGIONS)) {
      if (visited.includes(r.id)) continue;
      const g = x.createRadialGradient(px(r.center[0]), px(r.center[1]), r.radius * 0.35 / 2, px(r.center[0]), px(r.center[1]), r.radius * 1.12 / 2);
      g.addColorStop(0, 'rgba(78,58,34,0.72)');
      g.addColorStop(0.8, 'rgba(78,58,34,0.66)');
      g.addColorStop(1, 'rgba(70,52,30,0.1)');
      x.fillStyle = g;
      x.fillRect(0, 0, c.width, c.height);
    }
    this.fogCv = c;
    this.fogKey = key;
    return c;
  }

  update(dt: number): void {
    this.t += dt;
    this.draw();
  }

  private sxy(x: number, z: number): [number, number] {
    const s = this.scale();
    return [this.w / 2 + (x - this.cx) * s, this.hgt / 2 + (z - this.cz) * s];
  }

  private draw(): void {
    if (this.w < 20) return;
    const g = this.game;
    const ctx = this.ctx;
    const s = this.scale();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.w, this.hgt);
    // terrain
    const tex = this.fog();
    const size = g.world.physics.size * g.world.physics.res;
    const [tx, ty] = this.sxy(-WORLD_HALF_SIZE - 1, -WORLD_HALF_SIZE - 1);
    ctx.save();
    ctx.shadowColor = 'rgba(60,40,15,.45)';
    ctx.shadowBlur = 14;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tex, tx, ty, size * s, size * s);
    ctx.restore();

    this.markers.length = 0;
    const visited = (r: string) => hasFlag(`region_${r}`) || g.world.currentRegion === r;
    // region labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const r of Object.values(REGIONS)) {
      const a = LABEL_AT[r.id];
      const [x, y] = this.sxy(a[0], a[1]);
      const fs = Math.max(10, Math.min(24, 13 * Math.sqrt(this.zoom) * (this.w / 700)));
      ctx.font = `700 ${fs}px Cinzel, serif`;
      const on = visited(r.id);
      ctx.lineWidth = 4;
      ctx.strokeStyle = on ? 'rgba(255,244,214,.75)' : 'rgba(40,28,14,.55)';
      ctx.fillStyle = on ? 'rgba(70,40,12,.85)' : 'rgba(255,236,190,.8)';
      const words = r.name.replace(/^The /, '').toUpperCase().split(' ');
      const lines = words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]] : words;
      (ctx as any).letterSpacing = `${Math.round(fs * 0.1)}px`;
      lines.forEach((ln, i) => {
        const ly = y + (i - (lines.length - 1) / 2) * fs * 1.15;
        ctx.strokeText(ln, x, ly);
        ctx.fillText(ln, x, ly);
      });
      (ctx as any).letterSpacing = '0px';
      if (!on) {
        ctx.font = `800 ${fs * 1.6}px Cinzel, serif`;
        ctx.fillStyle = 'rgba(255,236,190,.55)';
        const [qx, qy] = this.sxy(r.center[0], r.center[1]);
        ctx.fillText('?', qx, qy);
      }
    }

    // locations
    const used: [number, number, number, number][] = [];
    for (const l of LOCATIONS) {
      if (!hasFlag(`loc_${l.id}`)) continue;
      const [x, y] = this.sxy(l.pos[0], l.pos[1]);
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fbeec6';
      ctx.fill();
      ctx.strokeStyle = '#5a3a14';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 3.8); ctx.lineTo(x + 3.4, y); ctx.lineTo(x, y + 3.8); ctx.lineTo(x - 3.4, y); ctx.closePath();
      ctx.fillStyle = l.checkpoint ? '#d0412c' : '#8a5a1c';
      ctx.fill();
      this.markers.push({ x: l.pos[0], z: l.pos[1], sx: x, sy: y, label: l.name, sub: l.checkpoint ? 'Checkpoint' : 'Location', r: 9 });
      ctx.font = '700 11px Cinzel, serif';
      const tw = ctx.measureText(l.name).width;
      const box: [number, number, number, number] = [x - tw / 2 - 2, y + 9, x + tw / 2 + 2, y + 22];
      if (!used.some((u) => box[0] < u[2] && box[2] > u[0] && box[1] < u[3] && box[3] > u[1])) {
        used.push(box);
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = 'rgba(255,244,214,.9)';
        ctx.fillStyle = '#3d2410';
        ctx.strokeText(l.name, x, y + 16);
        ctx.fillText(l.name, x, y + 16);
      }
    }

    // gates
    for (const d of DOORS) {
      if (!visited(d.region) && d.region !== 'plains') continue;
      const open = hasFlag(d.openFlag);
      const [x, y] = this.sxy(d.pos[0], d.pos[1]);
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = open ? '#4a9a46' : '#b8322c';
      ctx.strokeStyle = '#2a1608';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-6, -5, 12, 10, 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#fff4d6';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (open) { ctx.moveTo(-3, 0); ctx.lineTo(-1, 2.5); ctx.lineTo(3.5, -2.5); } else { ctx.moveTo(-3, -2.5); ctx.lineTo(3, 2.5); ctx.moveTo(3, -2.5); ctx.lineTo(-3, 2.5); }
      ctx.stroke();
      ctx.restore();
      this.markers.push({ x: d.pos[0], z: d.pos[1], sx: x, sy: y, label: d.name, sub: open ? 'Open' : 'Sealed', r: 9 });
    }

    // boss lairs
    for (const b of BOSSES) {
      if (!visited(b.region)) continue;
      const done = hasFlag(b.defeatedFlag);
      const [x, y] = this.sxy(b.arena[0], b.arena[1]);
      ctx.save();
      ctx.translate(x, y);
      ctx.globalAlpha = done ? 0.55 : 1;
      ctx.fillStyle = done ? '#5a5a5a' : '#8c1f2b';
      ctx.strokeStyle = '#2a0c10';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(0, -1, 7.5, Math.PI, 0);
      ctx.lineTo(5, 7);
      ctx.lineTo(-5, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff4d6';
      ctx.beginPath();
      ctx.arc(-2.8, -1, 1.8, 0, Math.PI * 2);
      ctx.arc(2.8, -1, 1.8, 0, Math.PI * 2);
      ctx.fill();
      if (done) {
        ctx.strokeStyle = '#2a0c10';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-9, -9); ctx.lineTo(9, 9); ctx.moveTo(9, -9); ctx.lineTo(-9, 9);
        ctx.stroke();
      }
      ctx.restore();
      this.markers.push({ x: b.arena[0], z: b.arena[1], sx: x, sy: y, label: `${b.name} ${b.title}`, sub: done ? 'Defeated' : 'Boss lair', r: 11 });
    }

    // npcs
    for (const n of NPCS) {
      if (!visited(n.region)) continue;
      const [x, y] = this.sxy(n.pos[0], n.pos[1]);
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = '#3f8cff';
      ctx.fill();
      ctx.strokeStyle = '#fff4d6';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      this.markers.push({ x: n.pos[0], z: n.pos[1], sx: x, sy: y, label: n.name, sub: n.title, r: 7 });
    }

    // tracked objective
    const tq = g.quests.trackedQuest();
    const tgt = tq ? g.quests.objectiveTarget(tq.id) : null;
    if (tgt && tq) {
      const [x, y] = this.sxy(tgt[0], tgt[1]);
      const pulse = (this.t * 1.2) % 1;
      ctx.beginPath();
      ctx.arc(x, y, 8 + pulse * 14, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,190,40,${0.8 - pulse * 0.8})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y - 10); ctx.lineTo(x + 8, y); ctx.lineTo(x, y + 10); ctx.lineTo(x - 8, y);
      ctx.closePath();
      ctx.fillStyle = '#ffd024';
      ctx.strokeStyle = '#6b3d00';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      this.markers.push({ x: tgt[0], z: tgt[1], sx: x, sy: y, label: 'Objective', sub: g.quests.objectiveText(tq.id), r: 12 });
    }

    // player
    const p = g.player.position;
    const [px, py] = this.sxy(p.x, p.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Math.PI - g.player.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -11); ctx.lineTo(8, 8); ctx.lineTo(0, 4); ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1b2a66';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    this.markers.push({ x: p.x, z: p.z, sx: px, sy: py, label: 'You', r: 10 });
  }

  private updateTip(): void {
    if (!this.hoverPos || this.drag) { this.tip.style.display = 'none'; return; }
    const [mx, my] = this.hoverPos;
    let best: Marker | null = null;
    let bd = Infinity;
    for (const m of this.markers) {
      const d = Math.hypot(m.sx - mx, m.sy - my);
      if (d < m.r + 3 && d < bd) { bd = d; best = m; }
    }
    if (!best) { this.tip.style.display = 'none'; return; }
    this.tip.innerHTML = `<b>${best.label}</b>${best.sub ? `<span>${best.sub}</span>` : ''}`;
    this.tip.style.display = 'block';
    const tw = this.tip.offsetWidth;
    this.tip.style.left = Math.min(this.w - tw - 6, Math.max(6, mx + 14)) + 'px';
    this.tip.style.top = Math.max(6, my - 14 - this.tip.offsetHeight) + 'px';
  }
}
