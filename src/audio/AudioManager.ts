/**
 * Procedural Web Audio engine. Owns the AudioContext and mix buses, routes game events to sound
 * effects, and drives the music and ambience engines from the current game mode and region.
 * Every public entry point is safe to call before unlock() and never throws.
 */
import { bus } from '../core/EventBus';
import { settings } from '../core/Settings';
import type { RegionId } from '../core/types';
import { Ambience } from './ambience';
import { Music } from './music';
import { type Bus, SFX, createNoise, createReverb, sweep } from './sfx';

const MAX_VOICES = 12;
/** Music sits well below effects: the music bus is trimmed on top of the musicVolume setting. */
const MUSIC_TRIM = 1.6;
const AMBIENCE_TRIM = 0.6;
const CAST_SOUNDS = new Set(['bolt', 'whirlwind', 'nova', 'bloom']);
const REGION_IDS: readonly RegionId[] = ['forest', 'plains', 'valley', 'swamp', 'castle'];

interface Scene {
  region: string | null;
  inCombat: boolean;
  bossActive: boolean;
  mode: string;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private ambBus: GainNode | null = null;
  private sfx: Bus | null = null;
  private music: Music | null = null;
  private ambience: Ambience | null = null;
  /** End times of currently sounding one-shot voices. */
  private voiceEnds: number[] = [];
  private lastAt = new Map<string, number>();
  private lastRegion: RegionId = 'forest';
  /** World position of the listener (the player), set by Game; used for distance attenuation. */
  listener: { x: number; y: number; z: number } | null = null;

  private distVol(p: { x: number; z: number }, maxDist: number): number {
    if (!this.listener) return 1;
    const d = Math.hypot(p.x - this.listener.x, p.z - this.listener.z);
    return d >= maxDist ? 0 : 1 - d / maxDist;
  }
  private sceneKey = '';

  constructor() {
    bus.on('settings:changed', () => this.applyVolumes());

    bus.on('player:footstep', ({ surface }) => this.play('footstep', 0.2, false, (b, t) => SFX.footstep(b, t, surface)));
    bus.on('player:jump', () => this.play('jump', 0.2, false, (b, t) => SFX.jump(b, t)));
    bus.on('player:land', () => this.play('land', 0.15, false, (b, t) => SFX.land(b, t)));
    bus.on('player:dodge', () => this.play('dodge', 0.3, false, (b, t) => SFX.dodge(b, t)));
    bus.on('player:attack', ({ kind }) => this.play('attack', 0.1, false, (b, t) => SFX.attack(b, t, kind)));
    bus.on('player:cast', ({ spell }) => {
      if (CAST_SOUNDS.has(spell)) this.play('cast', 0.15, false, (b, t) => SFX.cast(b, t, spell));
    });
    bus.on('enemy:damaged', ({ crit }) => this.play('hit', 0.05, false, (b, t) => SFX.enemyHit(b, t, crit)));
    bus.on('enemy:windup', ({ type, position }) => {
      const v = this.distVol(position, 30);
      if (v > 0.05) this.play(`windup:${type}`, 0.25, false, (b, t) => SFX.enemyWindup(b, t, type, v));
    });
    bus.on('enemy:telegraph', ({ position, radius }) => {
      const v = this.distVol(position, 45);
      if (v > 0.05) this.play('telegraph', 0.2, false, (b, t) => SFX.telegraph(b, t, radius, v));
    });
    bus.on('player:respawned', () => this.play('respawn', 0, true, (b, t) => SFX.respawn(b, t)));
    bus.on('enemy:killed', () => this.play('kill', 0.1, false, (b, t) => SFX.enemyKilled(b, t)));
    bus.on('player:damaged', () => this.play('hurt', 0.3, false, (b, t) => SFX.playerHurt(b, t)));
    bus.on('player:died', () => this.play('died', 0, true, (b, t) => SFX.playerDied(b, t)));
    bus.on('player:levelup', () => this.play('levelup', 0, true, (b, t) => SFX.levelUp(b, t)));
    bus.on('player:healed', () => this.play('heal', 0.3, false, (b, t) => SFX.heal(b, t)));
    bus.on('item:added', () => this.play('item', 0.15, false, (b, t) => SFX.item(b, t)));
    bus.on('item:equipped', () => this.play('equipped', 0.2, false, (b, t) => SFX.ui(b, t, 'equip')));
    bus.on('coins:changed', ({ delta }) => {
      if (delta > 0) this.play('coins', 0.12, false, (b, t) => SFX.coins(b, t, delta));
    });
    bus.on('chest:opened', () => this.play('chest', 0.5, false, (b, t) => SFX.chest(b, t)));
    bus.on('switch:activated', () => this.play('switch', 0.5, false, (b, t) => SFX.switchOn(b, t)));
    bus.on('quest:started', () => this.play('questStart', 0, true, (b, t) => SFX.questStart(b, t)));
    bus.on('quest:completed', () => this.play('questDone', 0, true, (b, t) => SFX.questDone(b, t)));
    bus.on('notify', ({ kind }) => {
      if (kind === 'warning') this.play('warning', 0.3, false, (b, t) => SFX.warning(b, t));
    });
    bus.on('boss:started', () => this.play('bossStart', 0, true, (b, t) => SFX.bossStart(b, t)));
    bus.on('boss:defeated', () => this.play('bossDefeated', 0, true, (b, t) => SFX.bossDefeated(b, t)));
    bus.on('game:victory', () => this.play('victory', 0, true, (b, t) => SFX.victory(b, t)));
    bus.on('ui:sfx', ({ name }) => this.play(`ui:${name}`, name === 'hover' ? 0.12 : 0.04, false, (b, t) => SFX.ui(b, t, name)));
    bus.on('dialogue:open', () => this.play('dialogue', 0.4, false, (b, t) => SFX.dialogue(b, t)));
    bus.on('flag:set', ({ flag }) => {
      if (flag.startsWith('gate_')) this.play('gate', 0, true, (b, t) => SFX.gateOpen(b, t));
    });
  }

  /** Must be called from a user gesture (browser autoplay rules). Safe to call repeatedly. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.build(new Ctor());
      }
      if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {});
    } catch {
      /* audio is optional */
    }
  }

  update(_dt: number, scene: Scene): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfx || !this.music || !this.ambience || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      if (scene.region && (REGION_IDS as readonly string[]).includes(scene.region)) {
        this.lastRegion = scene.region as RegionId;
      }
      const r = this.lastRegion;
      const m = scene.mode;

      let targets: Record<string, number>;
      let duck = 1;
      let amb = 1;
      let ambRegion: RegionId | null = r;
      if (m === 'menu' || m === 'loading') {
        targets = { menu: 1 };
        ambRegion = null;
      } else if (m === 'dead') {
        targets = { dead: 1 };
        ambRegion = null;
        duck = 1;
      } else if (m === 'victory') {
        targets = { victory: 1 };
        ambRegion = null;
      } else {
        if (scene.bossActive) targets = { boss: 1 };
        else if (scene.inCombat) targets = { [`region:${r}`]: 0.5, [`combat:${r}`]: 1 };
        else targets = { [`region:${r}`]: 1 };
        duck = m === 'paused' ? 0.35 : m === 'panel' ? 0.45 : m === 'dialogue' ? 0.55 : 1;
        amb = m === 'paused' ? 0.4 : m === 'panel' ? 0.5 : m === 'dialogue' ? 0.6 : 1;
      }

      const key = JSON.stringify([targets, duck, amb, ambRegion]);
      if (key !== this.sceneKey) {
        this.sceneKey = key;
        this.music.setTargets(targets, 2.5);
        this.music.setDuck(duck);
        this.ambience.setRegion(ambRegion, amb);
      }
      this.music.update(now);
      this.ambience.update(now);
      if (this.sfx) sweep(this.sfx.pending, now);
    } catch {
      /* never let audio break the frame */
    }
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 10;
    comp.ratio.value = 3;
    comp.attack.value = 0.004;
    comp.release.value = 0.25;
    comp.connect(ctx.destination);

    const master = ctx.createGain();
    master.connect(comp);
    this.master = master;
    this.musicBus = this.group(master);
    this.sfxBus = this.group(master);
    this.ambBus = this.group(master);

    const reverb = createReverb(ctx, master);
    const { white, brown } = createNoise(ctx);
    this.sfx = { ctx, dest: this.sfxBus, reverb, white, brown, pending: [] };
    this.music = new Music(ctx, this.musicBus, reverb, white, brown);
    this.ambience = new Ambience(ctx, this.ambBus, reverb, white, brown);
    this.applyVolumes();
  }

  private group(dest: AudioNode): GainNode {
    const g = this.ctx!.createGain();
    g.connect(dest);
    return g;
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.master || !this.musicBus || !this.sfxBus || !this.ambBus) return;
    const t = this.ctx.currentTime;
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    this.master.gain.setTargetAtTime(clamp(settings.masterVolume), t, 0.05);
    this.musicBus.gain.setTargetAtTime(clamp(settings.musicVolume) * MUSIC_TRIM, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(clamp(settings.sfxVolume), t, 0.05);
    this.ambBus.gain.setTargetAtTime(clamp(settings.sfxVolume) * AMBIENCE_TRIM, t, 0.05);
  }

  /**
   * Plays a one-shot. `gap` throttles repeats of the same key; non-priority sounds are dropped
   * when MAX_VOICES are already sounding. `fn` returns the sound's length (0 if it played nothing).
   */
  private play(key: string, gap: number, priority: boolean, fn: (b: Bus, t: number) => number): void {
    const ctx = this.ctx;
    const b = this.sfx;
    if (!ctx || !b || ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      const last = this.lastAt.get(key);
      if (last !== undefined && now - last < gap) return;
      this.voiceEnds = this.voiceEnds.filter((e) => e > now);
      if (!priority && this.voiceEnds.length >= MAX_VOICES) return;
      this.lastAt.set(key, now);
      const dur = fn(b, now + 0.01);
      if (dur > 0) this.voiceEnds.push(now + dur);
    } catch {
      /* a failed sound must never break gameplay */
    }
  }
}
