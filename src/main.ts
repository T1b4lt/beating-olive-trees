/**
 * Entry point: a thin bootstrap. It shows the loading screen, builds the grove layout (in a worker), then mounts the
 * game on the page and starts it (see `game.ts`).
 */
import './style.css';
import { TOTAL_TREES, ZONES } from './config/zones.ts';
import { createGame, type Game } from './game.ts';
import { loadLayout } from './layout-client.ts';
import { parseLaunchOptions } from './launch-options.ts';
import { GRANDPAS_TREE } from './render/base-layout.ts';
import { createLoadingScreen } from './ui/loading.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('index.html must contain <canvas id="game"> and <div id="ui">');

const launch = parseLaunchOptions(window.location.search);
const loading = createLoadingScreen(document.body, TOTAL_TREES);
let game: Game | null = null;
let disposed = false;

void loadLayout({ seed: launch.seed, zones: ZONES, zone0: { x: GRANDPAS_TREE.x, z: GRANDPAS_TREE.z } })
  .then((loaded) => {
    if (disposed) return;
    console.info(
      `Grove layout: ${loaded.layout.treeCount.toLocaleString()} trees in ${loaded.buildMs.toFixed(0)} ms ` +
        `(${loaded.totalMs.toFixed(0)} ms total, ${loaded.inWorker ? 'worker' : 'main thread'})`,
    );
    game = createGame({ canvas, uiRoot, launch, layout: loaded.layout, layoutMs: loaded.totalMs });
    loading.dispose();
    game.start();
  })
  .catch((error: unknown) => {
    loading.setText(`The grove could not be planted: ${error instanceof Error ? error.message : String(error)}`);
  });

// Vite hot reload: release the old game before the module is replaced.
import.meta.hot?.dispose(() => {
  disposed = true;
  loading.dispose();
  game?.dispose();
});
