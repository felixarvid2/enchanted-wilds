/**
 * Generative background music. Each mood is a "track" that runs its own lookahead sequencer on
 * AudioContext time: chords (pads), a melody that random-walks over a scale, a bass line and
 * light percussion. Tracks fade in and out against each other, so moods crossfade smoothly.
 */
import { type Bus, bell, hat, kick, mtof, padTone, pluck, pick, rand, rim, snare, sweep, tom, tone, voice, type PendingNode } from './sfx';

const LOOKAHEAD = 0.15;
const SILENT_DISPOSE_AFTER = 6;

type Drums = 'none' | 'light' | 'bounce' | 'drive' | 'tribal' | 'boss';

interface Spec {
  /** MIDI note of the scale tonic in the melody register. */
  root: number;
  scale: number[];
  bpm: number;
  /** Chord root (scale degree) for each of four bars. */
  prog: number[];
  /** Chance of a melody note on each eighth. */
  density: number;
  lead: { type: OscillatorType; cutoff: number; decay: number; peak: number; bell: boolean };
  pad: { type: OscillatorType; cutoff: number; peak: number } | null;
  bass: 'none' | 'slow' | 'pulse';
  drums: Drums;
}

const MAJ_PENT = [0, 2, 4, 7, 9];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const LYDIAN = [0, 2, 4, 6, 7, 9, 11];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const HARM_MINOR = [0, 2, 3, 5, 7, 8, 11];
const NAT_MINOR = [0, 2, 3, 5, 7, 8, 10];

const SPECS: Record<string, Spec> = {
  menu: {
    root: 62, scale: MAJ_PENT, bpm: 64, prog: [0, 3, 1, 4], density: 0.22,
    lead: { type: 'triangle', cutoff: 3000, decay: 2.2, peak: 0.08, bell: true },
    pad: { type: 'triangle', cutoff: 1000, peak: 0.022 }, bass: 'none', drums: 'none',
  },
  // Gentle pastoral pentatonic.
  forest: {
    root: 62, scale: MAJ_PENT, bpm: 84, prog: [0, 2, 3, 1], density: 0.32,
    lead: { type: 'triangle', cutoff: 2600, decay: 1.4, peak: 0.1, bell: false },
    pad: { type: 'triangle', cutoff: 900, peak: 0.02 }, bass: 'none', drums: 'none',
  },
  // Cheerful folk with a bouncy rhythm.
  plains: {
    root: 62, scale: MAJOR, bpm: 112, prog: [0, 4, 5, 3], density: 0.5,
    lead: { type: 'sawtooth', cutoff: 1700, decay: 0.45, peak: 0.1, bell: false },
    pad: { type: 'triangle', cutoff: 1100, peak: 0.016 }, bass: 'pulse', drums: 'bounce',
  },
  // Dreamy lydian with bell tones.
  valley: {
    root: 60, scale: LYDIAN, bpm: 70, prog: [0, 1, 3, 1], density: 0.25,
    lead: { type: 'sine', cutoff: 2000, decay: 2.2, peak: 0.09, bell: true },
    pad: { type: 'sine', cutoff: 1400, peak: 0.02 }, bass: 'none', drums: 'none',
  },
  // Mysterious dorian, slow.
  swamp: {
    root: 50, scale: DORIAN, bpm: 66, prog: [0, 0, 3, 6], density: 0.2,
    lead: { type: 'triangle', cutoff: 800, decay: 1.0, peak: 0.1, bell: false },
    pad: { type: 'sawtooth', cutoff: 380, peak: 0.012 }, bass: 'slow', drums: 'tribal',
  },
  // Majestic but tense harmonic minor.
  castle: {
    root: 57, scale: HARM_MINOR, bpm: 96, prog: [0, 5, 3, 4], density: 0.3,
    lead: { type: 'sawtooth', cutoff: 1200, decay: 0.8, peak: 0.09, bell: false },
    pad: { type: 'sawtooth', cutoff: 700, peak: 0.014 }, bass: 'slow', drums: 'light',
  },
  dead: {
    root: 50, scale: NAT_MINOR, bpm: 50, prog: [0, 0, 5, 4], density: 0.12,
    lead: { type: 'sine', cutoff: 800, decay: 2.8, peak: 0.06, bell: true },
    pad: { type: 'sine', cutoff: 500, peak: 0.016 }, bass: 'slow', drums: 'none',
  },
  victory: {
    root: 60, scale: MAJOR, bpm: 118, prog: [0, 3, 4, 0], density: 0.45,
    lead: { type: 'triangle', cutoff: 2600, decay: 0.9, peak: 0.1, bell: false },
    pad: { type: 'triangle', cutoff: 1200, peak: 0.018 }, bass: 'slow', drums: 'light',
  },
  boss: {
    root: 57, scale: HARM_MINOR, bpm: 128, prog: [0, 5, 3, 4], density: 0.4,
    lead: { type: 'sawtooth', cutoff: 1500, decay: 0.35, peak: 0.08, bell: false },
    pad: { type: 'sawtooth', cutoff: 600, peak: 0.012 }, bass: 'pulse', drums: 'boss',
  },
};

/** Region tracks, combat layers (drums and pulsing bass over the same harmony) and special themes. */
function specFor(key: string): Spec {
  if (key.startsWith('region:')) return SPECS[key.slice(7)] ?? SPECS.forest;
  if (key.startsWith('combat:')) {
    const s = SPECS[key.slice(7)] ?? SPECS.forest;
    return {
      ...s,
      bpm: s.bpm * 1.15,
      density: 0,
      pad: s.pad ? { ...s.pad, peak: s.pad.peak * 0.5 } : null,
      bass: 'pulse',
      drums: 'drive',
    };
  }
  return SPECS[key] ?? SPECS.forest;
}

/** Pitch of scale degree `deg` (may be negative or above the scale length), relative to `base`. */
function pitchOf(sp: Spec, deg: number, base: number): number {
  const len = sp.scale.length;
  const oct = Math.floor(deg / len);
  return base + sp.scale[deg - oct * len] + 12 * oct;
}

/** Chord tone (root, third or fifth of the chord at degree d) nearest to degree n. */
function nearestChordTone(sp: Spec, d: number, n: number): number {
  const len = sp.scale.length;
  let best = d;
  let bestDist = Infinity;
  for (const k of [0, 2, 4]) {
    for (const oct of [-len, 0, len]) {
      const x = d + k + oct;
      const dist = Math.abs(x - n);
      if (dist < bestDist) {
        bestDist = dist;
        best = x;
      }
    }
  }
  return best;
}

class Track {
  readonly out: GainNode;
  readonly bus: Bus;
  target = 0;
  silentSince = -1;
  private step = 0;
  private next = -1;
  private lead = 1;

  constructor(readonly key: string, readonly spec: Spec, base: Bus, dest: AudioNode) {
    this.out = base.ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
    this.bus = { ...base, dest: this.out };
  }

  setTarget(v: number, fade: number): void {
    this.target = v;
    const now = this.bus.ctx.currentTime;
    const g = this.out.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(v, now, Math.max(0.05, fade / 3));
  }

  get silent(): boolean {
    return this.target <= 0 && this.out.gain.value < 0.002;
  }

  dispose(): void {
    try {
      this.out.disconnect();
    } catch {
      /* already gone */
    }
  }

  schedule(now: number): void {
    if (this.silent) {
      this.next = -1;
      return;
    }
    if (this.next < 0 || this.next < now - 0.2) this.next = now + 0.05;
    const eighth = 30 / this.spec.bpm;
    while (this.next < now + LOOKAHEAD) {
      this.playStep(this.step++, this.next, eighth);
      this.next += eighth;
    }
  }

  private playStep(s: number, t: number, eighth: number): void {
    const sp = this.spec;
    const b = this.bus;
    const len = sp.scale.length;
    const bar = Math.floor(s / 8) % sp.prog.length;
    const beat = s % 8;
    const d = sp.prog[bar];

    // Pads: one chord per bar.
    if (beat === 0 && sp.pad) {
      const dur = eighth * 8 + 1;
      for (const k of [0, 2, 4]) {
        const f = mtof(pitchOf(sp, d + k, sp.root - 12));
        padTone(voice(b, t, dur + 0.5, 0.3), b, sp.pad.type, f, t, dur, sp.pad.peak, sp.pad.cutoff);
      }
    }

    // Melody: a small random walk, snapping to chord tones on strong beats.
    if (sp.density > 0 && sp.lead.peak > 0) {
      const strong = beat === 0 || beat === 4;
      const chance = sp.density * (strong ? 1 : beat % 2 === 0 ? 0.6 : 0.3);
      if (Math.random() < chance) {
        const cand =
          strong || Math.random() < 0.35
            ? nearestChordTone(sp, d, this.lead)
            : this.lead + pick([-2, -1, -1, 1, 1, 2]);
        this.lead = Math.max(-1, Math.min(len + 1, cand));
        const f = mtof(pitchOf(sp, this.lead, sp.root));
        const v = sp.lead.peak * rand(0.75, 1.2);
        const dur = sp.lead.decay + 0.3;
        const g = voice(b, t, dur, 0.35);
        if (sp.lead.bell) bell(g, b, t, f, v, sp.lead.decay);
        else pluck(g, b, t, f, { type: sp.lead.type, cutoff: sp.lead.cutoff, decay: sp.lead.decay, peak: v });
      }
    }

    // Bass.
    if (sp.bass === 'slow' && (beat === 0 || beat === 4)) {
      const g = voice(b, t, eighth * 4, 0.05);
      tone(g, b, 'triangle', mtof(pitchOf(sp, d, sp.root - 24)), t, eighth * 3.5, 0.14, {
        attack: 0.01,
        filter: { type: 'lowpass', freq: 420, q: 0.7 },
      });
    } else if (sp.bass === 'pulse') {
      const g = voice(b, t, eighth, 0);
      const octave = beat % 2 === 1 ? 12 : 0;
      tone(g, b, 'triangle', mtof(pitchOf(sp, d, sp.root - 24) + octave), t, eighth * 0.9, 0.09, {
        attack: 0.006,
        filter: { type: 'lowpass', freq: 500, q: 0.7 },
      });
    }

    // Percussion.
    switch (sp.drums) {
      case 'light':
        if (beat === 0 || beat === 4) kick(voice(b, t, 0.4, 0.05), b, t, 0.12);
        if (beat % 2 === 1) hat(voice(b, t, 0.1, 0), b, t, 0.02);
        break;
      case 'bounce':
        if (beat === 0 || beat === 4) kick(voice(b, t, 0.4, 0.05), b, t, 0.2);
        if (beat === 2 || beat === 6) rim(voice(b, t, 0.1, 0.05), b, t, 0.05);
        if (beat % 2 === 1) hat(voice(b, t, 0.1, 0), b, t, 0.025);
        break;
      case 'drive':
        if (beat === 0 || beat === 4) kick(voice(b, t, 0.4, 0.08), b, t, 0.22);
        if (beat === 2 || beat === 6) snare(voice(b, t, 0.3, 0.12), b, t, 0.1);
        if (beat % 2 === 1) hat(voice(b, t, 0.1, 0), b, t, 0.03);
        break;
      case 'boss':
        if (beat % 2 === 0) kick(voice(b, t, 0.4, 0.08), b, t, 0.2);
        if (beat === 2 || beat === 6) snare(voice(b, t, 0.3, 0.12), b, t, 0.14);
        hat(voice(b, t, 0.1, 0), b, t, 0.028);
        break;
      case 'tribal':
        if (beat === 0 || beat === 6) tom(voice(b, t, 0.5, 0.25), b, t, 0.12);
        if (beat === 3) rim(voice(b, t, 0.1, 0.1), b, t, 0.03);
        break;
      default:
        break;
    }
  }
}

export class Music {
  private readonly tracks = new Map<string, Track>();
  private readonly pending: PendingNode[] = [];
  private readonly base: Bus;
  private readonly duck: GainNode;

  constructor(ctx: AudioContext, dest: AudioNode, reverb: AudioNode, white: AudioBuffer, brown: AudioBuffer) {
    this.duck = ctx.createGain();
    this.duck.connect(dest);
    this.base = { ctx, dest: this.duck, reverb, white, brown, pending: this.pending };
  }

  /** Ducks the whole music bus (used while paused, in panels and in dialogue). */
  setDuck(level: number): void {
    const now = this.base.ctx.currentTime;
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setValueAtTime(this.duck.gain.value, now);
    this.duck.gain.setTargetAtTime(level, now, 0.35);
  }

  /** Sets the level of each named track; tracks not listed fade out. */
  setTargets(targets: Record<string, number>, fade: number): void {
    for (const [key, track] of this.tracks) {
      if (!(key in targets)) track.setTarget(0, fade);
    }
    for (const [key, level] of Object.entries(targets)) {
      let track = this.tracks.get(key);
      if (!track) {
        if (level <= 0) continue;
        track = new Track(key, specFor(key), this.base, this.duck);
        this.tracks.set(key, track);
      }
      track.setTarget(level, fade);
    }
  }

  update(now: number): void {
    for (const [key, track] of this.tracks) {
      if (track.silent) {
        if (track.silentSince < 0) track.silentSince = now;
        else if (now - track.silentSince > SILENT_DISPOSE_AFTER) {
          track.dispose();
          this.tracks.delete(key);
          continue;
        }
      } else track.silentSince = -1;
      track.schedule(now);
    }
    sweep(this.pending, now);
  }
}
