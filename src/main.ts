/** Entry point: mounts the game on the page and starts the render loop. */
import './style.css';
import { createPlaceholderScene } from './render/placeholder.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
if (!canvas) throw new Error('Missing <canvas id="game"> in index.html');

const placeholder = createPlaceholderScene(canvas);
placeholder.resize();
window.addEventListener('resize', placeholder.resize);

const frame = (timeMs: number): void => {
  placeholder.render(timeMs);
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
