/**
 * Synthesis recipes and DSP helpers for the procedural audio engine.
 * Everything is built from oscillators, filtered noise and exponential envelopes.
 *
 * Recipes take a Bus (where to schedule, shared noise buffers, shared reverb input) and a start
 * time, and return how long the sound lasts so the manager can cap simultaneous voices.
 * Each sound is routed through a `voice()` gain node that is disconnected once it has finished,
 * so long sessions do not accumulate dead graph nodes.
 */

export interface PendingNode {
  node: AudioNode;
  end: number;
}

export interface Bus {
  ctx: AudioContext;
  /** Where voices are summed: a group bus, or a track bus used by the music engine. */
  dest: AudioNode;
  /** Shared reverb input (feedback delay network). */
  reverb: AudioNode;
  white: AudioBuffer;
  brown: AudioBuffer;
  /** Voice nodes waiting to be disconnected. Shared by every bus of one subsystem. */
  pending: PendingNode[];
}

export interface FilterOpts {
  type: BiquadFilterType;
  freq: number;
  q?: number;
  sweepTo?: number;
}

export interface ToneOpts {
  attack?: number;
  glide?: number;
  detune?: number;
  filter?: FilterOpts;
}

export type NoiseColor = 'white' | 'brown';

export function mtof(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function rand(a: number, b: number): number {
  return a + Math.random() * (b - a);
}

export function pick<T>(arr: readonly T[]): T {
  return arr[(Math.random() * arr.length) | 0];
}

/** Two seconds of white and brown noise, created once and reused by every noise voice. */
export function createNoise(ctx: AudioContext): { white: AudioBuffer; brown: AudioBuffer } {
  const len = ctx.sampleRate * 2;
  const white = ctx.createBuffer(1, len, ctx.sampleRate);
  const wd = white.getChannelData(0);
  for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;

  const brown = ctx.createBuffer(1, len, ctx.sampleRate);
  const bd = brown.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    bd[i] = last * 3.5;
  }
  return { white, brown };
}

/** Small feedback-delay "room". Returns the input node; the output is summed into `dest`. */
export function createReverb(ctx: AudioContext, dest: AudioNode): AudioNode {
  const input = ctx.createGain();
  const out = ctx.createGain();
  out.gain.value = 0.55;
  out.connect(dest);
  for (const [time, feedback] of [
    [0.173, 0.42],
    [0.257, 0.36],
  ] as const) {
    const delay = ctx.createDelay(1);
    delay.delayTime.value = time;
    const fb = ctx.createGain();
    fb.gain.value = feedback;
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2800;
    input.connect(delay);
    delay.connect(damp);
    damp.connect(fb);
    fb.connect(delay);
    damp.connect(out);
  }
  return input;
}

/** Disconnects voice nodes whose sound has ended. */
export function sweep(pending: PendingNode[], now: number): void {
  for (let i = pending.length - 1; i >= 0; i--) {
    const p = pending[i];
    if (p.end <= now) {
      try {
        p.node.disconnect();
      } catch {
        /* already disconnected */
      }
      pending.splice(i, 1);
    }
  }
}

/**
 * A per-sound output gain connected to the bus and (optionally) a wet send into the reverb.
 * `dur` must cover the sound; the node is released `0.3 s` after it.
 */
export function voice(b: Bus, t: number, dur: number, wet = 0.2): GainNode {
  const g = b.ctx.createGain();
  g.connect(b.dest);
  if (wet > 0) {
    const w = b.ctx.createGain();
    w.gain.value = wet;
    g.connect(w);
    w.connect(b.reverb);
    b.pending.push({ node: w, end: t + dur + 3 });
  }
  b.pending.push({ node: g, end: t + dur + 0.3 });
  return g;
}

function envelope(p: AudioParam, t: number, peak: number, attack: number, dur: number): void {
  const a = Math.max(attack, 0.002);
  const end = Math.max(dur, a + 0.01);
  p.setValueAtTime(0.0001, t);
  p.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  p.exponentialRampToValueAtTime(0.0001, t + end);
}

function makeFilter(ctx: AudioContext, f: FilterOpts, t: number, dur: number): BiquadFilterNode {
  const n = ctx.createBiquadFilter();
  n.type = f.type;
  n.Q.value = f.q ?? 0.7;
  n.frequency.setValueAtTime(f.freq, t);
  if (f.sweepTo) n.frequency.exponentialRampToValueAtTime(f.sweepTo, t + dur);
  return n;
}

/** Single oscillator with an optional filter and a percussive envelope. */
export function tone(
  dst: AudioNode,
  b: Bus,
  type: OscillatorType,
  freq: number,
  t: number,
  dur: number,
  peak: number,
  o: ToneOpts = {},
): void {
  const ctx = b.ctx;
  const attack = o.attack ?? 0.01;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (o.glide) osc.frequency.exponentialRampToValueAtTime(o.glide, t + dur);
  if (o.detune) osc.detune.setValueAtTime(o.detune, t);
  const amp = ctx.createGain();
  envelope(amp.gain, t, peak, attack, dur);
  let last: AudioNode = osc;
  if (o.filter) {
    const f = makeFilter(ctx, o.filter, t, dur);
    osc.connect(f);
    last = f;
  }
  last.connect(amp);
  amp.connect(dst);
  osc.start(t);
  osc.stop(t + Math.max(dur, attack + 0.01) + 0.05);
}

/** Filtered noise burst. */
export function noise(
  dst: AudioNode,
  b: Bus,
  t: number,
  dur: number,
  peak: number,
  f: FilterOpts,
  attack = 0.01,
  color: NoiseColor = 'white',
): void {
  const ctx = b.ctx;
  const src = ctx.createBufferSource();
  src.buffer = color === 'brown' ? b.brown : b.white;
  src.loop = true;
  const flt = makeFilter(ctx, f, t, dur);
  const amp = ctx.createGain();
  envelope(amp.gain, t, peak, attack, dur);
  src.connect(flt);
  flt.connect(amp);
  amp.connect(dst);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.05);
}

/** Plucked string / lute / harp: a detuned pair through a filter that closes as the note decays. */
export function pluck(
  dst: AudioNode,
  b: Bus,
  t: number,
  freq: number,
  o: { type: OscillatorType; cutoff: number; decay: number; peak: number },
): void {
  const ctx = b.ctx;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 0.5;
  lp.frequency.setValueAtTime(o.cutoff * 2.8, t);
  lp.frequency.exponentialRampToValueAtTime(o.cutoff, t + 0.3);
  const amp = ctx.createGain();
  // Two oscillators run into the same filter, so scale the peak down to keep the level steady.
  envelope(amp.gain, t, o.peak * 0.6, 0.006, o.decay);
  for (const detune of [-3, 3]) {
    const osc = ctx.createOscillator();
    osc.type = o.type;
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.setValueAtTime(detune, t);
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + o.decay + 0.05);
  }
  lp.connect(amp);
  amp.connect(dst);
}

/** Glass / metal bell: inharmonic partials with the upper ones dying faster. */
export function bell(dst: AudioNode, b: Bus, t: number, freq: number, peak: number, decay = 1.6): void {
  const ctx = b.ctx;
  const partials: Array<[number, number, number]> = [
    [1, 1, 1],
    [2.76, 0.28, 0.45],
    [5.4, 0.08, 0.2],
  ];
  for (const [ratio, rel, df] of partials) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * ratio, t);
    const amp = ctx.createGain();
    envelope(amp.gain, t, peak * rel, 0.004, decay * df);
    osc.connect(amp);
    amp.connect(dst);
    osc.start(t);
    osc.stop(t + decay * df + 0.05);
  }
}

/** Slow, detuned pad voice with a low-pass filter. */
export function padTone(
  dst: AudioNode,
  b: Bus,
  type: OscillatorType,
  freq: number,
  t: number,
  dur: number,
  peak: number,
  cutoff: number,
): void {
  const ctx = b.ctx;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  lp.Q.value = 0.4;
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + Math.min(1, dur * 0.4));
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const detune of [-7, 7]) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.detune.setValueAtTime(detune, t);
    osc.connect(lp);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }
  lp.connect(amp);
  amp.connect(dst);
}

// Drum voices, shared by the music engine.
export function kick(dst: AudioNode, b: Bus, t: number, peak: number): void {
  tone(dst, b, 'sine', 118, t, 0.22, peak, { glide: 42, attack: 0.002 });
}
export function snare(dst: AudioNode, b: Bus, t: number, peak: number): void {
  noise(dst, b, t, 0.14, peak, { type: 'bandpass', freq: 1800, q: 0.8 }, 0.002);
  tone(dst, b, 'triangle', 190, t, 0.08, peak * 0.45, { glide: 160, attack: 0.002 });
}
export function hat(dst: AudioNode, b: Bus, t: number, peak: number): void {
  noise(dst, b, t, 0.04, peak, { type: 'highpass', freq: 7000, q: 0.7 }, 0.002);
}
export function rim(dst: AudioNode, b: Bus, t: number, peak: number): void {
  tone(dst, b, 'triangle', 1400, t, 0.03, peak, { attack: 0.002 });
}
export function tom(dst: AudioNode, b: Bus, t: number, peak: number): void {
  tone(dst, b, 'sine', 120, t, 0.35, peak, { glide: 60, attack: 0.003 });
}

/** One-shot sound effects. Each returns its approximate length in seconds. */
export const SFX = {
  footstep(b: Bus, t: number, surface: 'grass' | 'stone' | 'wood' | 'water'): number {
    const p = rand(0.92, 1.1);
    const g = voice(b, t, 0.3, 0.04);
    switch (surface) {
      case 'stone':
        tone(g, b, 'sine', 260 * p, t, 0.07, 0.14, { glide: 150 * p, attack: 0.003 });
        noise(g, b, t, 0.025, 0.09, { type: 'highpass', freq: 2600 * p, q: 0.7 }, 0.002);
        return 0.09;
      case 'wood':
        tone(g, b, 'triangle', 330 * p, t, 0.1, 0.12, { glide: 230 * p, attack: 0.003 });
        noise(g, b, t, 0.04, 0.04, { type: 'bandpass', freq: 900 * p, q: 2.5 }, 0.002);
        return 0.12;
      case 'water':
        noise(g, b, t, 0.2, 0.14, { type: 'lowpass', freq: 1300 * p, q: 0.6, sweepTo: 380 }, 0.03);
        tone(g, b, 'sine', 800 * p, t + 0.05, 0.12, 0.02, { glide: 1300 * p, attack: 0.02 });
        return 0.25;
      default:
        noise(g, b, t, 0.1, 0.13, { type: 'bandpass', freq: 1500 * p, q: 0.9, sweepTo: 900 }, 0.02);
        return 0.12;
    }
  },

  jump(b: Bus, t: number): number {
    const g = voice(b, t, 0.5, 0.15);
    noise(g, b, t, 0.28, 0.1, { type: 'bandpass', freq: 500, q: 1, sweepTo: 1600 }, 0.06);
    tone(g, b, 'sine', 330, t, 0.22, 0.04, { glide: 520, attack: 0.02 });
    return 0.3;
  },

  land(b: Bus, t: number): number {
    const g = voice(b, t, 0.4, 0.1);
    tone(g, b, 'sine', 130, t, 0.2, 0.22, { glide: 55, attack: 0.003 });
    noise(g, b, t, 0.12, 0.07, { type: 'lowpass', freq: 500, q: 0.7 }, 0.004);
    return 0.25;
  },

  dodge(b: Bus, t: number): number {
    const g = voice(b, t, 0.5, 0.2);
    noise(g, b, t, 0.35, 0.16, { type: 'bandpass', freq: 700, q: 1.2, sweepTo: 2600 }, 0.07);
    tone(g, b, 'sine', 420, t, 0.3, 0.03, { glide: 760, attack: 0.05 });
    return 0.35;
  },

  attack(b: Bus, t: number, kind: 'light' | 'heavy' | 'combo3'): number {
    if (kind === 'heavy') {
      const g = voice(b, t, 0.6, 0.15);
      noise(g, b, t, 0.32, 0.22, { type: 'bandpass', freq: 400, q: 1, sweepTo: 1400 }, 0.05);
      tone(g, b, 'sine', 120, t, 0.3, 0.24, { glide: 55, attack: 0.004 });
      return 0.4;
    }
    const big = kind === 'combo3';
    const g = voice(b, t, 0.4, 0.12);
    noise(g, b, t, big ? 0.24 : 0.16, big ? 0.18 : 0.12, { type: 'bandpass', freq: big ? 900 : 1500, q: 1.1, sweepTo: big ? 3200 : 3000 }, 0.02);
    tone(g, b, 'triangle', big ? 900 : 700, t, big ? 0.2 : 0.13, big ? 0.05 : 0.035, { glide: big ? 500 : 450, attack: 0.005 });
    return 0.3;
  },

  /** Returns 0 (and plays nothing) for spells without a sound. */
  cast(b: Bus, t: number, spell: string): number {
    switch (spell) {
      case 'bolt': {
        const g = voice(b, t, 0.7, 0.3);
        tone(g, b, 'triangle', 1100, t, 0.2, 0.07, { glide: 2300, attack: 0.005 });
        [1568, 2093, 2637].forEach((f, i) => bell(g, b, t + 0.03 + i * 0.05, f, 0.035, 0.5));
        noise(g, b, t, 0.1, 0.03, { type: 'highpass', freq: 6000 }, 0.005);
        return 0.6;
      }
      case 'whirlwind': {
        const g = voice(b, t, 1.2, 0.25);
        noise(g, b, t, 0.9, 0.18, { type: 'bandpass', freq: 300, q: 2.2, sweepTo: 1300 }, 0.2);
        noise(g, b, t + 0.3, 0.8, 0.1, { type: 'bandpass', freq: 1800, q: 3, sweepTo: 500 }, 0.2);
        tone(g, b, 'sine', 220, t, 0.9, 0.04, { glide: 340, attack: 0.2 });
        return 1.0;
      }
      case 'nova': {
        const g = voice(b, t, 1.4, 0.35);
        for (const f of [1800, 2700, 3600, 4700, 5900]) {
          bell(g, b, t + rand(0, 0.04), f * rand(0.98, 1.02), 0.025, rand(0.4, 0.9));
        }
        noise(g, b, t, 0.12, 0.05, { type: 'highpass', freq: 4000 }, 0.002);
        return 1.0;
      }
      case 'bloom': {
        const g = voice(b, t, 2.2, 0.5);
        bell(g, b, t, mtof(72), 0.07, 2.0);
        bell(g, b, t + 0.12, mtof(79), 0.05, 2.0);
        tone(g, b, 'sine', mtof(84), t + 0.1, 1.6, 0.02, { attack: 0.2 });
        return 2.2;
      }
      default:
        return 0;
    }
  },

  /** Enemy wind-up: a short growl/whoosh so attacks are audible as well as visible. vol 0..1 by distance. */
  enemyWindup(b: Bus, t: number, type: string, vol: number): number {
    const g = voice(b, t, 0.7, 0.15);
    const low = type === 'guardian' || type === 'knight' || type === 'lurker';
    const airy = type === 'dragonfly' || type === 'sprite';
    if (airy) {
      noise(g, b, t, 0.35, 0.09 * vol, { type: 'bandpass', freq: 1800, q: 3, sweepTo: 4200 }, 0.08);
      tone(g, b, 'sine', 880, t, 0.3, 0.03 * vol, { glide: 1500, attack: 0.08 });
    } else {
      tone(g, b, 'sawtooth', low ? rand(70, 85) : rand(150, 190), t, 0.32, 0.07 * vol, { glide: low ? 55 : 110, attack: 0.05, filter: { type: 'lowpass', freq: low ? 400 : 900, q: 2 } });
      noise(g, b, t + 0.1, 0.25, 0.07 * vol, { type: 'bandpass', freq: low ? 300 : 700, q: 1.2, sweepTo: low ? 900 : 2000 }, 0.12);
    }
    return 0.5;
  },

  /** Ground telegraph warning: rising magical swell; bigger radius = deeper and louder. */
  telegraph(b: Bus, t: number, radius: number, vol: number): number {
    const big = Math.min(1, radius / 8);
    const g = voice(b, t, 1.0, 0.35);
    tone(g, b, 'triangle', 300 - big * 140, t, 0.6, (0.035 + 0.04 * big) * vol, { glide: 620 - big * 200, attack: 0.25 });
    noise(g, b, t, 0.6, (0.04 + 0.05 * big) * vol, { type: 'bandpass', freq: 500, q: 2, sweepTo: 1600 }, 0.3);
    return 0.7;
  },

  respawn(b: Bus, t: number): number {
    const g = voice(b, t, 1.5, 0.4);
    [523, 659, 784].forEach((f, i) => bell(g, b, t + i * 0.09, f, 0.05, 1.2));
    return 1.2;
  },

  enemyHit(b: Bus, t: number, crit: boolean): number {
    const k = crit ? 1.35 : 1;
    const g = voice(b, t, 0.4, 0.1);
    tone(g, b, 'sine', 190, t, 0.14, 0.26, { glide: 70, attack: 0.002 });
    noise(g, b, t, 0.07, 0.14 * k, { type: 'bandpass', freq: 1500, q: 1 }, 0.002);
    tone(g, b, 'triangle', crit ? 2600 : 2100, t, 0.06, 0.035 * k, { glide: 1500, attack: 0.002 });
    return 0.2;
  },

  enemyKilled(b: Bus, t: number): number {
    const g = voice(b, t, 1.0, 0.3);
    noise(g, b, t, 0.5, 0.16, { type: 'lowpass', freq: 2200, q: 0.7, sweepTo: 300 }, 0.02);
    tone(g, b, 'sine', 420, t, 0.45, 0.09, { glide: 140, attack: 0.01 });
    tone(g, b, 'sine', 600, t + 0.15, 0.2, 0.03, { glide: 1200, attack: 0.01 });
    return 0.6;
  },

  playerHurt(b: Bus, t: number): number {
    const g = voice(b, t, 0.5, 0.1);
    tone(g, b, 'sawtooth', rand(200, 230), t, 0.22, 0.09, { glide: 120, attack: 0.005, filter: { type: 'lowpass', freq: 600, q: 0.8 } });
    noise(g, b, t, 0.12, 0.09, { type: 'lowpass', freq: 700, q: 0.7 }, 0.004);
    return 0.3;
  },

  playerDied(b: Bus, t: number): number {
    const g = voice(b, t, 3, 0.5);
    tone(g, b, 'triangle', 330, t, 1.4, 0.16, { glide: 110, attack: 0.02, filter: { type: 'lowpass', freq: 1200, q: 0.7 } });
    for (const f of [220, 262, 330]) tone(g, b, 'sine', f, t + 0.1, 2.2, 0.035, { attack: 0.5 });
    return 2.6;
  },

  levelUp(b: Bus, t: number): number {
    const g = voice(b, t, 2.5, 0.35);
    [72, 76, 79, 84].forEach((m, i) => bell(g, b, t + i * 0.1, mtof(m), 0.09, 1.6));
    bell(g, b, t + 0.42, mtof(88), 0.09, 2.2);
    tone(g, b, 'sine', mtof(84), t + 0.4, 1.8, 0.03, { attack: 0.25 });
    return 2.2;
  },

  heal(b: Bus, t: number): number {
    const g = voice(b, t, 1.2, 0.4);
    tone(g, b, 'sine', 660, t, 0.5, 0.06, { glide: 990, attack: 0.03 });
    bell(g, b, t + 0.12, mtof(88), 0.04, 1.4);
    bell(g, b, t + 0.24, mtof(91), 0.035, 1.6);
    return 1.2;
  },

  item(b: Bus, t: number): number {
    const g = voice(b, t, 1.0, 0.3);
    bell(g, b, t, mtof(84), 0.08, 1.1);
    bell(g, b, t + 0.08, mtof(91), 0.07, 1.3);
    return 1.0;
  },

  coins(b: Bus, t: number, delta: number): number {
    const n = Math.min(5, 2 + Math.floor(Math.log2(Math.max(1, delta))));
    const g = voice(b, t, 1.0, 0.2);
    noise(g, b, t, 0.03, 0.05, { type: 'highpass', freq: 5500, q: 0.7 }, 0.002);
    const notes = [88, 91, 95, 96, 100];
    for (let i = 0; i < n; i++) bell(g, b, t + 0.02 + i * 0.055, mtof(notes[i]), 0.06, 0.45);
    return 0.9;
  },

  chest(b: Bus, t: number): number {
    const g = voice(b, t, 1.6, 0.3);
    noise(g, b, t, 0.5, 0.07, { type: 'bandpass', freq: 400, q: 3, sweepTo: 900 }, 0.2);
    tone(g, b, 'sawtooth', 120, t, 0.5, 0.03, { glide: 200, attack: 0.2, filter: { type: 'lowpass', freq: 400 } });
    [79, 84, 88].forEach((m, i) => bell(g, b, t + 0.45 + i * 0.07, mtof(m), 0.06, 1.4));
    return 1.6;
  },

  switchOn(b: Bus, t: number): number {
    const g = voice(b, t, 2.2, 0.4);
    tone(g, b, 'sine', 220, t, 1.6, 0.1, { glide: 440, attack: 0.35 });
    [57, 61, 64].forEach((m) => tone(g, b, 'triangle', mtof(m), t + 0.3, 1.5, 0.025, { attack: 0.25 }));
    noise(g, b, t, 1.2, 0.03, { type: 'highpass', freq: 3500, sweepTo: 9000 }, 0.4);
    bell(g, b, t + 1.0, mtof(76), 0.05, 1.6);
    return 2.0;
  },

  questStart(b: Bus, t: number): number {
    const g = voice(b, t, 1.2, 0.3);
    [67, 72, 76].forEach((m, i) => bell(g, b, t + i * 0.11, mtof(m), 0.08, 1.2));
    return 1.1;
  },

  questDone(b: Bus, t: number): number {
    const g = voice(b, t, 2.5, 0.35);
    [67, 72, 76, 79].forEach((m, i) => tone(g, b, 'triangle', mtof(m), t + i * 0.1, 0.5, 0.06, { attack: 0.01 }));
    [72, 76, 79, 84].forEach((m) => bell(g, b, t + 0.45, mtof(m), 0.05, 2.0));
    return 2.4;
  },

  /** Soft error / warning. */
  warning(b: Bus, t: number): number {
    const g = voice(b, t, 0.4, 0.1);
    tone(g, b, 'triangle', 330, t, 0.14, 0.07, { glide: 310, attack: 0.01 });
    tone(g, b, 'triangle', 277, t + 0.12, 0.2, 0.06, { glide: 250, attack: 0.01 });
    return 0.35;
  },

  bossStart(b: Bus, t: number): number {
    const g = voice(b, t, 3.0, 0.6);
    tone(g, b, 'sine', 95, t, 1.3, 0.32, { glide: 48, attack: 0.005 });
    tone(g, b, 'sine', 95, t + 0.6, 1.2, 0.28, { glide: 48, attack: 0.005 });
    noise(g, b, t, 2.2, 0.2, { type: 'lowpass', freq: 260, q: 0.7, sweepTo: 120 }, 0.4, 'brown');
    for (const m of [50, 57, 62, 65]) {
      tone(g, b, 'sawtooth', mtof(m), t + 0.25, 2.4, 0.02, { attack: 0.25, filter: { type: 'lowpass', freq: 900, q: 0.7 } });
    }
    return 2.6;
  },

  bossDefeated(b: Bus, t: number): number {
    const g = voice(b, t, 4.0, 0.5);
    for (const m of [62, 66, 69, 74]) {
      tone(g, b, 'sawtooth', mtof(m), t, 1.8, 0.018, { attack: 0.06, filter: { type: 'lowpass', freq: 1100, q: 0.7 } });
    }
    tone(g, b, 'sine', 110, t, 1.0, 0.25, { glide: 55 });
    [74, 78, 81, 86].forEach((m, i) => bell(g, b, t + 0.3 + i * 0.12, mtof(m), 0.06, 2.0));
    return 2.8;
  },

  victory(b: Bus, t: number): number {
    const g = voice(b, t, 6, 0.5);
    const chords = [
      [48, 60, 67, 76],
      [53, 60, 69, 77],
      [55, 62, 67, 79],
      [48, 60, 67, 76],
    ];
    chords.forEach((c, i) => {
      for (const m of c) {
        tone(g, b, 'sawtooth', mtof(m), t + i * 0.7, 0.85, 0.012, { attack: 0.04, filter: { type: 'lowpass', freq: 1400, q: 0.8 } });
      }
    });
    [72, 76, 79, 84, 79, 84].forEach((m, i) => bell(g, b, t + 0.2 + i * 0.35, mtof(m), 0.07, 1.6));
    return 4.8;
  },

  ui(b: Bus, t: number, name: 'click' | 'hover' | 'open' | 'close' | 'error' | 'buy' | 'equip'): number {
    switch (name) {
      case 'click': {
        const g = voice(b, t, 0.1, 0.02);
        tone(g, b, 'sine', 1320, t, 0.05, 0.07, { glide: 880, attack: 0.002 });
        noise(g, b, t, 0.012, 0.03, { type: 'highpass', freq: 4000 }, 0.002);
        return 0.1;
      }
      case 'hover': {
        const g = voice(b, t, 0.05, 0);
        tone(g, b, 'sine', 2200, t, 0.03, 0.012, { attack: 0.003 });
        return 0.05;
      }
      case 'open': {
        const g = voice(b, t, 0.2, 0.1);
        tone(g, b, 'triangle', 440, t, 0.12, 0.06, { glide: 660, attack: 0.01 });
        noise(g, b, t, 0.1, 0.02, { type: 'bandpass', freq: 1800, q: 1, sweepTo: 3000 }, 0.01);
        return 0.15;
      }
      case 'close': {
        const g = voice(b, t, 0.2, 0.1);
        tone(g, b, 'triangle', 660, t, 0.1, 0.05, { glide: 420, attack: 0.01 });
        return 0.12;
      }
      case 'error': {
        const g = voice(b, t, 0.4, 0.1);
        tone(g, b, 'triangle', 220, t, 0.18, 0.09, { glide: 180, attack: 0.01 });
        tone(g, b, 'triangle', 185, t + 0.09, 0.2, 0.07, { glide: 150, attack: 0.01 });
        return 0.3;
      }
      case 'buy': {
        const g = voice(b, t, 0.7, 0.2);
        noise(g, b, t, 0.02, 0.05, { type: 'highpass', freq: 5500 }, 0.002);
        bell(g, b, t, mtof(88), 0.1, 0.5);
        bell(g, b, t + 0.07, mtof(95), 0.08, 0.6);
        return 0.6;
      }
      case 'equip': {
        const g = voice(b, t, 0.4, 0.15);
        tone(g, b, 'sine', 2400, t, 0.18, 0.05, { attack: 0.002 });
        tone(g, b, 'sine', 3700, t, 0.1, 0.02, { attack: 0.002 });
        noise(g, b, t, 0.015, 0.06, { type: 'highpass', freq: 6000 }, 0.002);
        return 0.25;
      }
    }
  },

  dialogue(b: Bus, t: number): number {
    const g = voice(b, t, 0.4, 0.2);
    noise(g, b, t, 0.3, 0.07, { type: 'bandpass', freq: 1200, q: 0.8, sweepTo: 2200 }, 0.12);
    tone(g, b, 'sine', 660, t + 0.05, 0.1, 0.02, { attack: 0.02 });
    return 0.35;
  },

  gateOpen(b: Bus, t: number): number {
    const g = voice(b, t, 5, 0.6);
    noise(g, b, t, 2.8, 0.4, { type: 'lowpass', freq: 120, q: 0.7, sweepTo: 300 }, 0.5, 'brown');
    tone(g, b, 'sine', 48, t, 3, 0.35, { glide: 34, attack: 0.05 });
    noise(g, b, t + 0.1, 2.0, 0.06, { type: 'bandpass', freq: 220, q: 4, sweepTo: 260 }, 0.3);
    [72, 79, 84].forEach((m, i) => bell(g, b, t + 1.6 + i * 0.15, mtof(m), 0.06, 2.5));
    return 4.0;
  },
};
