/** PLACEHOLDER audio manager – procedural WebAudio implementation goes here. */
export class AudioManager {
  /** Must be called from a user gesture (browser autoplay rules). */
  unlock(): void {}
  update(_dt: number, _ctx: { region: string | null; inCombat: boolean; bossActive: boolean; mode: string }): void {}
}
