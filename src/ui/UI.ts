import type { GameApi } from '../game/GameApi';

/** PLACEHOLDER UI – menus, HUD and panels are implemented here. */
export class UI {
  constructor(private game: GameApi) {}
  /** Loading screen progress (0..1). */
  setLoading(_p: number, _label: string): void {}
  update(_dt: number): void {}
}
