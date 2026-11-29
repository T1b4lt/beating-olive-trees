/** Entry point: a thin bootstrap that mounts the game on the page and starts it (see `game.ts`). */
import './style.css';
import { createGame } from './game.ts';
import { parseLaunchOptions } from './launch-options.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('index.html must contain <canvas id="game"> and <div id="ui">');

const game = createGame({ canvas, uiRoot, launch: parseLaunchOptions(window.location.search) });
game.start();

// Vite hot reload: release the old game before the module is replaced.
import.meta.hot?.dispose(() => game.dispose());
