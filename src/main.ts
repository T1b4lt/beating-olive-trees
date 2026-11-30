/**
 * Entry point: a thin bootstrap. It peeks any saved game and persisted settings, picks the language, shows the
 * loading screen, builds the grove layout (in a worker) in parallel with loading the compressed tree blob from
 * IndexedDB, then mounts the game on the page and starts it (see `game.ts`).
 */
import './style.css';
import { detectLanguage } from './config/settings.ts';
import { TOTAL_TREES, ZONES } from './config/zones.ts';
import { createGame, type Game } from './game.ts';
import { loadLayout } from './layout-client.ts';
import { parseLaunchOptions } from './launch-options.ts';
import { getLanguage, setLanguage, t } from './i18n/i18n.ts';
import { createSaveStorage } from './persistence/storage.ts';
import { GRANDPAS_TREE } from './render/base-layout.ts';
import { createLoadingScreen } from './ui/loading.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#game');
const uiRoot = document.querySelector<HTMLElement>('#ui');
if (!canvas || !uiRoot) throw new Error('index.html must contain <canvas id="game"> and <div id="ui">');

const storage = createSaveStorage();
const rawLaunch = parseLaunchOptions(window.location.search);
const savedSettings = storage.loadSettings();
const peek = storage.peekSave();

const seed = rawLaunch.explicitSeed ? rawLaunch.seed : peek.status === 'ok' ? peek.record.state.seed : rawLaunch.seed;
const quality = rawLaunch.explicitQuality
  ? rawLaunch.quality
  : (savedSettings?.quality ?? (peek.status === 'ok' ? peek.record.state.settings.quality : rawLaunch.quality));
const launch = { ...rawLaunch, seed, quality };

// The language of the loading screen: the stored settings, else the saved game's, else the browser's.
const browserLanguage = detectLanguage(navigator.languages);
setLanguage(savedSettings?.language ?? (peek.status === 'ok' ? peek.record.state.settings.language : browserLanguage));
document.documentElement.lang = getLanguage();
document.title = t('game.title');

const loading = createLoadingScreen(document.body, TOTAL_TREES);
let game: Game | null = null;
let disposed = false;

void Promise.all([
  loadLayout({ seed: launch.seed, zones: ZONES, zone0: { x: GRANDPAS_TREE.x, z: GRANDPAS_TREE.z } }),
  storage.loadSave(),
])
  .then(([loaded, loadedSave]) => {
    if (disposed) return;
    console.info(
      `Grove layout: ${loaded.layout.treeCount.toLocaleString()} trees in ${loaded.buildMs.toFixed(0)} ms ` +
        `(${loaded.totalMs.toFixed(0)} ms total, ${loaded.inWorker ? 'worker' : 'main thread'})`,
    );
    game = createGame({
      canvas,
      uiRoot,
      launch,
      layout: loaded.layout,
      layoutMs: loaded.totalMs,
      storage,
      loadedSave,
      initialSettings: savedSettings,
      defaultLanguage: browserLanguage,
    });
    loading.dispose();
    game.start();
  })
  .catch((error: unknown) => {
    loading.setText(t('loading.failed', { error: error instanceof Error ? error.message : String(error) }));
  });

// Vite hot reload: release the old game before the module is replaced.
import.meta.hot?.dispose(() => {
  disposed = true;
  loading.dispose();
  game?.dispose();
});
