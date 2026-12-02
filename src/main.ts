import './ui/styles.css';
import { Game } from './game/Game';

async function boot(): Promise<void> {
  const container = document.getElementById('app')!;
  try {
    const game = new Game(container);
    (window as any).__game = game; // handy for debugging & automated tests
    await game.init();
  } catch (err) {
    console.error(err);
    const el = document.getElementById('boot-error');
    if (el) {
      el.style.display = 'flex';
      el.textContent = 'The Enchanted Wilds could not start: ' + (err instanceof Error ? err.message : String(err)) + '. Your browser may not support WebGL.';
    }
  }
}

boot();
