/**
 * Region ambience: a continuous bed per region (filtered noise and drones with slow drift)
 * plus occasional procedural events (birds, insects, chimes, frogs, distant echoes).
 * Beds crossfade on region change and are released a few seconds after they go silent.
 */
import type { RegionId } from '../core/types';
import { type Bus, type FilterOpts, type PendingNode, bell, mtof, noise, pick, rand, sweep, tone, voice } from './sfx';

type Sound = (b: Bus, t: number) => void;

interface EventSlot {
  fn: Sound;
  gap: [number, number];
  next: number;
}

interface Bed {
  out: GainNode;
  bus: Bus;
  sources: AudioScheduledSourceNode[];
  events: EventSlot[];
  target: number;
  fadedAt: number;
}

/** Looping noise through a filter, optionally with a slow gain drift (gusts, rustles). */
function loopNoise(
  b: Bus,
  out: GainNode,
  sources: AudioScheduledSourceNode[],
  color: 'white' | 'brown',
  f: FilterOpts,
  gain: number,
  drift?: [rate: number, depth: number],
): void {
  const ctx = b.ctx;
  const src = ctx.createBufferSource();
  src.buffer = color === 'brown' ? b.brown : b.white;
  src.loop = true;
  const flt = ctx.createBiquadFilter();
  flt.type = f.type;
  flt.frequency.value = f.freq;
  flt.Q.value = f.q ?? 0.7;
  const g = ctx.createGain();
  g.gain.value = gain;
  src.connect(flt);
  flt.connect(g);
  g.connect(out);
  src.start(ctx.currentTime, Math.random());
  sources.push(src);
  if (drift) lfo(b, g.gain, sources, drift[0], drift[1]);
}

/** Steady sine or sawtooth drone. */
function drone(
  b: Bus,
  out: GainNode,
  sources: AudioScheduledSourceNode[],
  type: OscillatorType,
  freq: number,
  gain: number,
  lowpass = 20000,
  drift?: [rate: number, depth: number],
): void {
  const ctx = b.ctx;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = lowpass;
  const g = ctx.createGain();
  g.gain.value = gain;
  osc.connect(lp);
  lp.connect(g);
  g.connect(out);
  osc.start();
  sources.push(osc);
  if (drift) lfo(b, g.gain, sources, drift[0], drift[1]);
}

/** Slow sine LFO modulating an AudioParam. */
function lfo(b: Bus, param: AudioParam, sources: AudioScheduledSourceNode[], rate: number, depth: number): void {
  const ctx = b.ctx;
  const osc = ctx.createOscillator();
  osc.frequency.value = rate;
  const d = ctx.createGain();
  d.gain.value = depth;
  osc.connect(d);
  d.connect(param);
  osc.start();
  sources.push(osc);
}

// Event recipes. Each schedules one short occurrence starting at `t`.

function birds(b: Bus, t: number): void {
  const n = 2 + ((Math.random() * 3) | 0);
  const base = rand(2600, 4000);
  for (let i = 0; i < n; i++) {
    const tt = t + i * rand(0.1, 0.16);
    const f = base * rand(0.95, 1.08);
    const g = voice(b, tt, 0.2, 0.3);
    tone(g, b, 'sine', f, tt, 0.12, 0.022, { glide: f * rand(1.2, 1.5), attack: 0.012 });
  }
}

function leaves(b: Bus, t: number): void {
  const g = voice(b, t, 0.9, 0.2);
  noise(g, b, t, 0.6, 0.02, { type: 'bandpass', freq: rand(2200, 3600), q: 1.3 }, 0.25);
}

function insects(b: Bus, t: number): void {
  const g = voice(b, t, 0.8, 0.15);
  const n = 6 + ((Math.random() * 6) | 0);
  const f = rand(4000, 4800);
  for (let i = 0; i < n; i++) tone(g, b, 'sine', f * rand(0.98, 1.02), t + i * 0.055, 0.03, 0.01, { attack: 0.004 });
}

function chime(b: Bus, t: number): void {
  const notes = [79, 81, 84, 86, 88, 91, 93];
  const g = voice(b, t, 3.5, 0.6);
  bell(g, b, t, mtof(pick(notes)), 0.035, 2.6);
  if (Math.random() < 0.5) bell(g, b, t + rand(0.3, 0.6), mtof(pick(notes)), 0.025, 2.4);
}

function drip(b: Bus, t: number): void {
  const g = voice(b, t, 0.4, 0.5);
  tone(g, b, 'sine', rand(1800, 2600), t, 0.15, 0.035, { glide: rand(700, 900), attack: 0.003 });
}

function burble(b: Bus, t: number): void {
  const g = voice(b, t, 0.8, 0.3);
  const n = 4 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    tone(g, b, 'sine', rand(300, 600), t + i * rand(0.06, 0.1), 0.07, 0.02, { glide: rand(800, 1200), attack: 0.01 });
  }
}

function frogs(b: Bus, t: number): void {
  const g = voice(b, t, 1.4, 0.2);
  const n = 3 + ((Math.random() * 4) | 0);
  const f = rand(110, 160);
  for (let i = 0; i < n; i++) {
    tone(g, b, 'triangle', f * rand(0.97, 1.03), t + i * rand(0.09, 0.12), 0.08, 0.04, {
      glide: f * 0.8,
      attack: 0.012,
      filter: { type: 'bandpass', freq: 520, q: 1.6 },
    });
  }
}

function bubbles(b: Bus, t: number): void {
  const g = voice(b, t, 0.6, 0.2);
  const n = 2 + ((Math.random() * 3) | 0);
  for (let i = 0; i < n; i++) {
    tone(g, b, 'sine', rand(380, 700), t + i * rand(0.08, 0.14), 0.07, 0.025, { glide: rand(900, 1300), attack: 0.01 });
  }
}

/** Heavily reverberated distant bell, as if from another hall. */
function echo(b: Bus, t: number): void {
  const g = voice(b, t, 5, 0.9);
  bell(g, b, t, mtof(pick([57, 60, 62, 64, 67])), 0.03, 3.2);
}

function clank(b: Bus, t: number): void {
  const g = voice(b, t, 2.5, 0.9);
  noise(g, b, t, 0.04, 0.05, { type: 'bandpass', freq: 1500, q: 1.5 }, 0.002);
  tone(g, b, 'triangle', rand(230, 300), t, 0.6, 0.035, { attack: 0.003 });
}

function createBed(base: Bus, region: RegionId): Bed {
  const ctx = base.ctx;
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(base.dest);
  const bus: Bus = { ...base, dest: out };
  const sources: AudioScheduledSourceNode[] = [];
  const now = ctx.currentTime;
  const slot = (fn: Sound, gap: [number, number]): EventSlot => ({ fn, gap, next: now + rand(0.5, gap[1]) });
  let events: EventSlot[] = [];

  switch (region) {
    case 'forest':
      loopNoise(bus, out, sources, 'brown', { type: 'lowpass', freq: 520 }, 0.05, [0.06, 0.02]);
      loopNoise(bus, out, sources, 'white', { type: 'bandpass', freq: 2300, q: 0.6 }, 0.006, [0.19, 0.004]);
      events = [slot(birds, [2.5, 6]), slot(leaves, [5, 12])];
      break;
    case 'plains':
      loopNoise(bus, out, sources, 'brown', { type: 'bandpass', freq: 600, q: 0.6 }, 0.06, [0.09, 0.035]);
      events = [slot(insects, [2.5, 6]), slot(birds, [10, 20])];
      break;
    case 'valley':
      drone(bus, out, sources, 'sine', 220, 0.012, 2000, [0.2, 0.006]);
      drone(bus, out, sources, 'sine', 330, 0.01, 2000, [0.13, 0.005]);
      drone(bus, out, sources, 'sine', 441, 0.006, 2000, [0.27, 0.003]);
      loopNoise(bus, out, sources, 'white', { type: 'bandpass', freq: 1400, q: 0.5 }, 0.02, [0.05, 0.008]);
      events = [slot(chime, [3, 8]), slot(drip, [4, 9]), slot(burble, [6, 12])];
      break;
    case 'swamp':
      drone(bus, out, sources, 'sawtooth', 55, 0.03, 160, [0.05, 0.01]);
      drone(bus, out, sources, 'sine', 82.4, 0.02, 20000, [0.07, 0.008]);
      loopNoise(bus, out, sources, 'brown', { type: 'lowpass', freq: 300 }, 0.02, [0.04, 0.01]);
      events = [slot(frogs, [2, 5]), slot(bubbles, [2, 5])];
      break;
    case 'castle':
      loopNoise(bus, out, sources, 'brown', { type: 'bandpass', freq: 260, q: 1.2 }, 0.05, [0.05, 0.03]);
      drone(bus, out, sources, 'sine', 1100, 0.004, 20000, [0.07, 0.003]);
      events = [slot(echo, [8, 16]), slot(clank, [10, 22])];
      break;
  }
  return { out, bus, sources, events, target: 0, fadedAt: now };
}

export class Ambience {
  private readonly beds = new Map<RegionId, Bed>();
  private readonly pending: PendingNode[] = [];
  private readonly base: Bus;

  constructor(ctx: AudioContext, dest: AudioNode, reverb: AudioNode, white: AudioBuffer, brown: AudioBuffer) {
    this.base = { ctx, dest, reverb, white, brown, pending: this.pending };
  }

  /** Crossfades to `region` at `level` (0 silences everything). */
  setRegion(region: RegionId | null, level: number): void {
    const now = this.base.ctx.currentTime;
    for (const [r, bed] of this.beds) {
      if (r !== region || level <= 0) this.fade(bed, 0, now);
    }
    if (region && level > 0) {
      let bed = this.beds.get(region);
      if (!bed) {
        bed = createBed(this.base, region);
        this.beds.set(region, bed);
      }
      this.fade(bed, level, now);
    }
  }

  private fade(bed: Bed, level: number, now: number): void {
    if (bed.target === level) return;
    bed.target = level;
    if (level <= 0) bed.fadedAt = now;
    const g = bed.out.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(level, now, 1.2);
  }

  update(now: number): void {
    for (const [r, bed] of this.beds) {
      if (bed.target > 0) {
        for (const ev of bed.events) {
          if (now >= ev.next) {
            ev.next = now + rand(ev.gap[0], ev.gap[1]);
            try {
              ev.fn(bed.bus, now + 0.02);
            } catch {
              /* ambience is optional */
            }
          }
        }
      } else if (now - bed.fadedAt > 8) {
        for (const s of bed.sources) {
          try {
            s.stop();
          } catch {
            /* already stopped */
          }
        }
        try {
          bed.out.disconnect();
        } catch {
          /* already gone */
        }
        this.beds.delete(r);
      }
    }
    sweep(this.pending, now);
  }
}
