/**
 * Full menus overlay (docs/GAME_DESIGN.md § 11, docs/ROADMAP.md Phase 7):
 *
 * - **Title screen** (`start` mode): Continue (when a save exists), New Game (with confirmation when overwriting),
 *   Settings, Credits.
 * - **Pause menu** (`paused` mode): Resume, Settings, Save, Export save, Import save, Quit to title.
 * - **Settings panel**: sensitivity, invert Y, FOV, master/SFX/music volumes, graphics preset, short-number mode,
 *   applied live and persisted immediately.
 * - **Credits panel**: credits and inspirations.
 */
import {
  DEFAULT_SETTINGS,
  QUALITY_NAMES,
  SETTINGS_RANGES,
  type QualityName,
  type Settings,
} from '../config/settings.ts';
import { el, setText } from './dom.ts';
import {
  CREDITS_LINES,
  formatFov,
  formatSensitivity,
  formatVolume,
  MENU_CONTROLS,
  qualityLabel,
} from './menus-view.ts';

/** Which top-level overlay state is shown (matches `overlayFor(mode)`). */
export type MenuOverlayMode = 'start' | 'paused' | 'hidden';

/** Which sub-view is currently active inside the menu overlay. */
type MenuView = 'main' | 'settings' | 'credits' | 'confirm-new';

/** Callbacks supplied by `game.ts`; the menu never mutates simulation or persistence directly. */
export interface MenuHandlers {
  readonly getSettings: () => Settings;
  /** Applies a partial settings change live and persists it. Returns `true` if a reload is needed (antialias). */
  readonly updateSettings: (patch: Partial<Settings>) => boolean;
  /** Whether a saved game is currently available for Continue / New Game confirmation. */
  readonly getSaveSummary: () => string | null;
  readonly onContinue: () => void;
  readonly onNewGame: () => Promise<void> | void;
  readonly onResume: () => void;
  readonly onSave: () => Promise<boolean>;
  readonly onExport: () => Promise<boolean>;
  readonly onImport: (file: File) => Promise<{ readonly ok: boolean; readonly message: string }>;
  readonly onQuitToTitle: () => Promise<void> | void;
}

/** Handle returned by {@link createMenus}. */
export interface Menus {
  readonly element: HTMLElement;
  readonly mode: () => MenuOverlayMode;
  readonly show: (mode: MenuOverlayMode) => void;
  /** Refreshes the Continue summary and Settings inputs from live state. */
  readonly refresh: () => void;
  /** Shows a short status or hint line on the active menu (e.g. pointer-lock note or save confirmation). */
  readonly hint: (text: string) => void;
  readonly dispose: () => void;
}

/** Creates the title, pause, settings and credits menus inside `root` (the `#ui` layer). */
export function createMenus(root: HTMLElement, handlers: MenuHandlers): Menus {
  const doc = root.ownerDocument;
  const element = el(doc, 'div', 'overlay');
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-modal', 'true');

  const panel = el(doc, 'div', 'menu__panel');
  element.append(panel);

  // --- Title / Pause main view ---
  const mainView = el(doc, 'div', 'menu__view');
  const title = el(doc, 'h1', 'overlay__title', 'Beating Olive Trees');
  const subtitle = el(doc, 'p', 'overlay__subtitle');
  const hintLine = el(doc, 'p', 'overlay__hint');
  const actions = el(doc, 'div', 'menu__actions');

  const btnContinue = el(doc, 'button', 'overlay__button overlay__button--primary', 'Continue');
  btnContinue.type = 'button';
  const continueSummary = el(doc, 'span', 'menu__summary');

  const btnNewGame = el(doc, 'button', 'overlay__button', 'New Game');
  btnNewGame.type = 'button';

  const btnResume = el(doc, 'button', 'overlay__button overlay__button--primary', 'Resume');
  btnResume.type = 'button';

  const btnSave = el(doc, 'button', 'overlay__button', 'Save');
  btnSave.type = 'button';

  const ioRow = el(doc, 'div', 'menu__row');
  const btnExport = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Export save');
  btnExport.type = 'button';
  const btnImport = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Import save');
  btnImport.type = 'button';
  ioRow.append(btnExport, btnImport);

  const btnSettings = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Settings');
  btnSettings.type = 'button';

  const btnCredits = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Credits');
  btnCredits.type = 'button';

  const btnQuit = el(doc, 'button', 'overlay__button overlay__button--danger', 'Quit to title');
  btnQuit.type = 'button';

  const fileInput = doc.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.bot-save,.json,application/json';
  fileInput.hidden = true;

  const controls = el(doc, 'dl', 'overlay__controls');
  for (const [key, action] of MENU_CONTROLS) {
    controls.append(el(doc, 'dt', '', key), el(doc, 'dd', '', action));
  }

  actions.append(btnContinue, continueSummary, btnNewGame, btnResume, btnSave, ioRow, btnSettings, btnCredits, btnQuit);
  mainView.append(title, subtitle, actions, hintLine, controls, fileInput);

  // --- New Game confirmation view ---
  const confirmView = el(doc, 'div', 'menu__view');
  const confirmTitle = el(doc, 'h2', 'menu__heading', 'Start a new game?');
  const confirmText = el(
    doc,
    'p',
    'menu__copy',
    'Your saved grove progress will be overwritten. You can export a backup from the Pause menu first.',
  );
  const confirmRow = el(doc, 'div', 'menu__row');
  const btnConfirmNew = el(doc, 'button', 'overlay__button overlay__button--danger', 'Start new game');
  btnConfirmNew.type = 'button';
  const btnCancelNew = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Cancel');
  btnCancelNew.type = 'button';
  confirmRow.append(btnConfirmNew, btnCancelNew);
  confirmView.append(confirmTitle, confirmText, confirmRow);

  // --- Settings view ---
  const settingsView = el(doc, 'div', 'menu__view menu__view--wide');
  const settingsHeading = el(doc, 'h2', 'menu__heading', 'Settings');
  const settingsForm = el(doc, 'div', 'settings__list');

  const makeRange = (
    label: string,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ): { readonly row: HTMLElement; readonly sync: (v: number) => void } => {
    const row = el(doc, 'label', 'settings__row');
    const nameEl = el(doc, 'span', 'settings__label', label);
    const control = el(doc, 'span', 'settings__control');
    const input = doc.createElement('input');
    input.type = 'range';
    input.className = 'settings__range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    const valueEl = el(doc, 'span', 'settings__value');
    input.addEventListener('input', () => {
      const n = Number.parseFloat(input.value);
      if (Number.isFinite(n)) {
        setText(valueEl, format(n));
        onChange(n);
      }
    });
    control.append(input, valueEl);
    row.append(nameEl, control);
    return {
      row,
      sync: (v) => {
        input.value = String(v);
        setText(valueEl, format(v));
      },
    };
  };

  const makeToggle = (
    label: string,
    onChange: (checked: boolean) => void,
  ): { readonly row: HTMLElement; readonly sync: (checked: boolean) => void } => {
    const row = el(doc, 'label', 'settings__row settings__row--toggle');
    const nameEl = el(doc, 'span', 'settings__label', label);
    const input = doc.createElement('input');
    input.type = 'checkbox';
    input.className = 'settings__checkbox';
    input.addEventListener('change', () => onChange(input.checked));
    row.append(nameEl, input);
    return {
      row,
      sync: (checked) => {
        input.checked = checked;
      },
    };
  };

  const reloadNote = el(doc, 'p', 'settings__note');
  const applyPatch = (patch: Partial<Settings>): void => {
    const needsReload = handlers.updateSettings(patch);
    if (patch.quality !== undefined) {
      setText(reloadNote, needsReload ? 'Antialiasing changes take effect on reload.' : '');
    }
  };

  const sensitivityCtrl = makeRange(
    'Mouse sensitivity',
    SETTINGS_RANGES.sensitivity.min,
    SETTINGS_RANGES.sensitivity.max,
    SETTINGS_RANGES.sensitivity.step,
    formatSensitivity,
    (sensitivity) => applyPatch({ sensitivity }),
  );
  const invertYCtrl = makeToggle('Invert Y axis', (invertY) => applyPatch({ invertY }));
  const fovCtrl = makeRange(
    'Field of view',
    SETTINGS_RANGES.fov.min,
    SETTINGS_RANGES.fov.max,
    SETTINGS_RANGES.fov.step,
    formatFov,
    (fov) => applyPatch({ fov }),
  );
  const masterCtrl = makeRange(
    'Master volume',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (masterVolume) => applyPatch({ masterVolume }),
  );
  const sfxCtrl = makeRange(
    'SFX volume',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (sfxVolume) => applyPatch({ sfxVolume }),
  );
  const musicCtrl = makeRange(
    'Music & ambient',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (musicVolume) => applyPatch({ musicVolume }),
  );

  // Graphics preset segmented control.
  const qualityRow = el(doc, 'div', 'settings__row');
  qualityRow.append(el(doc, 'span', 'settings__label', 'Graphics preset'));
  const qualityGroup = el(doc, 'div', 'settings__segmented');
  const qualityButtons = new Map<QualityName, HTMLButtonElement>();
  for (const name of QUALITY_NAMES) {
    const btn = el(doc, 'button', 'settings__seg', qualityLabel(name));
    btn.type = 'button';
    btn.addEventListener('click', () => {
      applyPatch({ quality: name });
      syncQualityButtons(name);
    });
    qualityGroup.append(btn);
    qualityButtons.set(name, btn);
  }
  qualityRow.append(qualityGroup);
  const syncQualityButtons = (active: QualityName): void => {
    for (const [name, btn] of qualityButtons) {
      btn.classList.toggle('settings__seg--active', name === active);
      btn.setAttribute('aria-pressed', String(name === active));
    }
  };

  const shortNumbersCtrl = makeToggle('Short numbers (1.2 T)', (shortNumbers) => applyPatch({ shortNumbers }));

  settingsForm.append(
    sensitivityCtrl.row,
    invertYCtrl.row,
    fovCtrl.row,
    masterCtrl.row,
    sfxCtrl.row,
    musicCtrl.row,
    qualityRow,
    shortNumbersCtrl.row,
  );

  const settingsFooter = el(doc, 'div', 'menu__row');
  const btnResetSettings = el(doc, 'button', 'overlay__button overlay__button--secondary', 'Reset defaults');
  btnResetSettings.type = 'button';
  const btnSettingsBack = el(doc, 'button', 'overlay__button overlay__button--primary', 'Back');
  btnSettingsBack.type = 'button';
  settingsFooter.append(btnResetSettings, btnSettingsBack);
  settingsView.append(settingsHeading, settingsForm, reloadNote, settingsFooter);

  // --- Credits view ---
  const creditsView = el(doc, 'div', 'menu__view menu__view--wide');
  const creditsHeading = el(doc, 'h2', 'menu__heading', 'Credits');
  const creditsList = el(doc, 'dl', 'credits__list');
  for (const [role, value] of CREDITS_LINES) {
    creditsList.append(el(doc, 'dt', '', role), el(doc, 'dd', '', value));
  }
  const creditsFooter = el(doc, 'p', 'menu__copy', 'Pick one olive. Then the next. Then every olive on Earth.');
  const btnCreditsBack = el(doc, 'button', 'overlay__button overlay__button--primary', 'Back');
  btnCreditsBack.type = 'button';
  creditsView.append(creditsHeading, creditsList, creditsFooter, btnCreditsBack);

  panel.append(mainView, confirmView, settingsView, creditsView);
  root.append(element);

  let mode: MenuOverlayMode = 'hidden';
  let view: MenuView = 'main';

  const syncSettingsInputs = (): void => {
    const s = handlers.getSettings();
    sensitivityCtrl.sync(s.sensitivity);
    invertYCtrl.sync(s.invertY);
    fovCtrl.sync(s.fov);
    masterCtrl.sync(s.masterVolume);
    sfxCtrl.sync(s.sfxVolume);
    musicCtrl.sync(s.musicVolume);
    syncQualityButtons(s.quality);
    shortNumbersCtrl.sync(s.shortNumbers);
  };

  const renderView = (): void => {
    element.hidden = mode === 'hidden';
    if (mode === 'hidden') return;
    mainView.hidden = view !== 'main';
    confirmView.hidden = view !== 'confirm-new';
    settingsView.hidden = view !== 'settings';
    creditsView.hidden = view !== 'credits';

    if (view === 'settings') {
      syncSettingsInputs();
      return;
    }
    if (view !== 'main') return;

    const isStart = mode === 'start';
    const summary = handlers.getSaveSummary();
    const hasSave = summary !== null;
    setText(title, isStart ? 'Beating Olive Trees' : 'Paused');
    setText(subtitle, isStart ? 'A winter harvest morning in Andalusia.' : '');
    subtitle.hidden = !isStart;

    btnContinue.hidden = !isStart || !hasSave;
    continueSummary.hidden = !isStart || !hasSave;
    if (summary !== null) setText(continueSummary, summary);

    btnNewGame.hidden = !isStart;
    btnNewGame.classList.toggle('overlay__button--primary', isStart && !hasSave);
    btnNewGame.classList.toggle('overlay__button--secondary', isStart && hasSave);

    btnResume.hidden = isStart;
    btnSave.hidden = isStart;
    ioRow.hidden = isStart;
    btnCredits.hidden = !isStart;
    btnQuit.hidden = isStart;
  };

  const show = (next: MenuOverlayMode): void => {
    mode = next;
    view = 'main';
    setText(hintLine, '');
    setText(reloadNote, '');
    renderView();
  };

  // --- Button handlers ---
  btnContinue.addEventListener('click', () => handlers.onContinue());
  btnNewGame.addEventListener('click', () => {
    if (handlers.getSaveSummary() !== null) {
      view = 'confirm-new';
      renderView();
    } else {
      void handlers.onNewGame();
    }
  });
  btnConfirmNew.addEventListener('click', () => {
    view = 'main';
    void handlers.onNewGame();
  });
  btnCancelNew.addEventListener('click', () => {
    view = 'main';
    renderView();
  });

  btnResume.addEventListener('click', () => handlers.onResume());
  btnSave.addEventListener('click', () => {
    setText(hintLine, 'Saving…');
    void handlers.onSave().then((ok) => {
      setText(hintLine, ok ? 'Game saved.' : 'Could not save the game.');
    });
  });
  btnExport.addEventListener('click', () => {
    setText(hintLine, 'Preparing export…');
    void handlers.onExport().then((ok) => {
      setText(hintLine, ok ? 'Save exported (.bot-save).' : 'Could not export save.');
    });
  });
  btnImport.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    setText(hintLine, 'Importing save…');
    void handlers
      .onImport(file)
      .catch((error: unknown) => ({
        ok: false,
        message: `Could not import save: ${error instanceof Error ? error.message : String(error)}`,
      }))
      .then((result) => {
        setText(hintLine, result.message);
        renderView();
      });
  });

  btnSettings.addEventListener('click', () => {
    view = 'settings';
    setText(reloadNote, '');
    renderView();
  });
  btnResetSettings.addEventListener('click', () => {
    const needsReload = handlers.updateSettings({ ...DEFAULT_SETTINGS });
    syncSettingsInputs();
    setText(reloadNote, needsReload ? 'Antialiasing changes take effect on reload.' : 'Defaults restored.');
  });
  btnSettingsBack.addEventListener('click', () => {
    view = 'main';
    renderView();
  });

  btnCredits.addEventListener('click', () => {
    view = 'credits';
    renderView();
  });
  btnCreditsBack.addEventListener('click', () => {
    view = 'main';
    renderView();
  });

  btnQuit.addEventListener('click', () => {
    void handlers.onQuitToTitle();
  });

  const onKeyDown = (event: KeyboardEvent): void => {
    if (mode === 'hidden') return;
    if (event.code === 'Escape' && view !== 'main') {
      event.preventDefault();
      view = 'main';
      renderView();
    }
  };
  doc.addEventListener('keydown', onKeyDown);

  show('start');

  return {
    element,
    mode: () => mode,
    show,
    refresh: () => renderView(),
    hint: (text) => setText(hintLine, text),
    dispose: () => {
      doc.removeEventListener('keydown', onKeyDown);
      element.remove();
    },
  };
}
