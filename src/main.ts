import { Game } from './core/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
if (!canvas) {
  throw new Error('Canvas #game-canvas não encontrado');
}

const game = new Game(canvas);
void game.init().catch((err) => {
  console.error(err);
  const loadingText = document.getElementById('loading-text');
  if (loadingText) loadingText.textContent = `Erro ao iniciar: ${String(err)}`;
});
