/**
 * Full menus overlay (docs/GAME_DESIGN.md § 11, docs/ROADMAP.md Phase 7):
 *
 * - **Title screen** (`start` mode): Continue (when a save exists), New Game (with confirmation when overwriting),
 *   Settings, Credits.
 * - **Pause menu** (`paused` mode): Resume, Settings, Save, Export save, Import save, Quit to title.
 * - **Settings panel**: language, sensitivity, invert Y, FOV, master/SFX/music volumes, graphics preset, short-number
 *   mode, applied live and persisted immediately.
 *
 * Every label follows the game language: static ones are marked with `translated()` and rewritten when it changes.
 * - **Credits panel**: credits and inspirations.
 */
import {
  DEFAULT_SETTINGS,
  LANGUAGES,
  QUALITY_NAMES,
  SETTINGS_RANGES,
  type Language,
  type QualityName,
  type Settings,
} from '../config/settings.ts';
import { LANGUAGE_NAMES, onLanguageChange, t, type MessageKey } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';
import { applyTranslations, translated } from './i18n-dom.ts';
import {
  CREDITS_LINES,
  formatFov,
  formatSensitivity,
  formatVolume,
  MENU_CONTROLS,
  QUALITY_KEYS,
  type MenuLine,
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

  /** A button whose label follows the language. */
  const button = (className: string, key: MessageKey): HTMLButtonElement => {
    const b = translated(el(doc, 'button', className), { text: key });
    b.type = 'button';
    return b;
  };

  /** A `<dt>`/`<dd>` pair of a two-column list; keyed parts follow the language. */
  const listRow = (list: HTMLElement, line: MenuLine): void => {
    const term = el(doc, 'dt', '', line.term);
    if (line.termKey) translated(term, { text: line.termKey });
    const value = el(doc, 'dd', '', line.value);
    if (line.valueKey) translated(value, { text: line.valueKey });
    list.append(term, value);
  };

  // --- Title / Pause main view ---
  const mainView = el(doc, 'div', 'menu__view');
  const title = el(doc, 'h1', 'overlay__title', t('game.title'));
  const subtitle = el(doc, 'p', 'overlay__subtitle');
  const hintLine = el(doc, 'p', 'overlay__hint');
  const actions = el(doc, 'div', 'menu__actions');

  const btnContinue = button('overlay__button overlay__button--primary', 'menu.continue');
  const continueSummary = el(doc, 'span', 'menu__summary');

  const btnNewGame = button('overlay__button', 'menu.newGame');

  const btnResume = button('overlay__button overlay__button--primary', 'menu.resume');

  const btnSave = button('overlay__button', 'menu.save');

  const ioRow = el(doc, 'div', 'menu__row');
  const btnExport = button('overlay__button overlay__button--secondary', 'menu.export');
  const btnImport = button('overlay__button overlay__button--secondary', 'menu.import');
  ioRow.append(btnExport, btnImport);

  const btnSettings = button('overlay__button overlay__button--secondary', 'menu.settings');

  const btnCredits = button('overlay__button overlay__button--secondary', 'menu.credits');

  const btnQuit = button('overlay__button overlay__button--danger', 'menu.quit');

  const fileInput = doc.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.bot-save,.json,application/json';
  fileInput.hidden = true;

  const controls = el(doc, 'dl', 'overlay__controls');
  for (const line of MENU_CONTROLS) listRow(controls, line);

  actions.append(btnContinue, continueSummary, btnNewGame, btnResume, btnSave, ioRow, btnSettings, btnCredits, btnQuit);
  mainView.append(title, subtitle, actions, hintLine, controls, fileInput);

  // --- New Game confirmation view ---
  const confirmView = el(doc, 'div', 'menu__view');
  const confirmTitle = translated(el(doc, 'h2', 'menu__heading'), { text: 'menu.confirmTitle' });
  const confirmText = translated(el(doc, 'p', 'menu__copy'), { text: 'menu.confirmText' });
  const confirmRow = el(doc, 'div', 'menu__row');
  const btnConfirmNew = button('overlay__button overlay__button--danger', 'menu.confirmNew');
  const btnCancelNew = button('overlay__button overlay__button--secondary', 'menu.cancel');
  confirmRow.append(btnConfirmNew, btnCancelNew);
  confirmView.append(confirmTitle, confirmText, confirmRow);

  // --- Settings view ---
  const settingsView = el(doc, 'div', 'menu__view menu__view--wide');
  const settingsHeading = translated(el(doc, 'h2', 'menu__heading'), { text: 'settings.title' });
  const settingsForm = el(doc, 'div', 'settings__list');

  const makeRange = (
    label: MessageKey,
    min: number,
    max: number,
    step: number,
    format: (v: number) => string,
    onChange: (v: number) => void,
  ): { readonly row: HTMLElement; readonly sync: (v: number) => void } => {
    const row = el(doc, 'label', 'settings__row');
    const nameEl = translated(el(doc, 'span', 'settings__label'), { text: label });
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
    label: MessageKey,
    onChange: (checked: boolean) => void,
  ): { readonly row: HTMLElement; readonly sync: (checked: boolean) => void } => {
    const row = el(doc, 'label', 'settings__row settings__row--toggle');
    const nameEl = translated(el(doc, 'span', 'settings__label'), { text: label });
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
      setText(reloadNote, needsReload ? t('settings.reloadForAa') : '');
    }
  };

  const sensitivityCtrl = makeRange(
    'settings.sensitivity',
    SETTINGS_RANGES.sensitivity.min,
    SETTINGS_RANGES.sensitivity.max,
    SETTINGS_RANGES.sensitivity.step,
    formatSensitivity,
    (sensitivity) => applyPatch({ sensitivity }),
  );
  const invertYCtrl = makeToggle('settings.invertY', (invertY) => applyPatch({ invertY }));
  const fovCtrl = makeRange(
    'settings.fov',
    SETTINGS_RANGES.fov.min,
    SETTINGS_RANGES.fov.max,
    SETTINGS_RANGES.fov.step,
    formatFov,
    (fov) => applyPatch({ fov }),
  );
  const masterCtrl = makeRange(
    'settings.masterVolume',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (masterVolume) => applyPatch({ masterVolume }),
  );
  const sfxCtrl = makeRange(
    'settings.sfxVolume',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (sfxVolume) => applyPatch({ sfxVolume }),
  );
  const musicCtrl = makeRange(
    'settings.musicVolume',
    SETTINGS_RANGES.volume.min,
    SETTINGS_RANGES.volume.max,
    SETTINGS_RANGES.volume.step,
    formatVolume,
    (musicVolume) => applyPatch({ musicVolume }),
  );

  // Language segmented control: each language is written in itself, so it never changes.
  const languageRow = el(doc, 'div', 'settings__row');
  languageRow.append(translated(el(doc, 'span', 'settings__label'), { text: 'settings.language' }));
  const languageGroup = el(doc, 'div', 'settings__segmented');
  const languageButtons = new Map<Language, HTMLButtonElement>();
  for (const language of LANGUAGES) {
    const btn = el(doc, 'button', 'settings__seg', LANGUAGE_NAMES[language]);
    btn.type = 'button';
    btn.lang = language;
    btn.addEventListener('click', () => {
      applyPatch({ language });
      syncLanguageButtons(language);
    });
    languageGroup.append(btn);
    languageButtons.set(language, btn);
  }
  languageRow.append(languageGroup);
  const syncLanguageButtons = (active: Language): void => {
    for (const [language, btn] of languageButtons) {
      btn.classList.toggle('settings__seg--active', language === active);
      btn.setAttribute('aria-pressed', String(language === active));
    }
  };

  // Graphics preset segmented control.
  const qualityRow = el(doc, 'div', 'settings__row');
  qualityRow.append(translated(el(doc, 'span', 'settings__label'), { text: 'settings.quality' }));
  const qualityGroup = el(doc, 'div', 'settings__segmented');
  const qualityButtons = new Map<QualityName, HTMLButtonElement>();
  for (const name of QUALITY_NAMES) {
    const btn = translated(el(doc, 'button', 'settings__seg'), { text: QUALITY_KEYS[name] });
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

  const shortNumbersCtrl = makeToggle('settings.shortNumbers', (shortNumbers) => applyPatch({ shortNumbers }));
  const reduceMotionCtrl = makeToggle('settings.reduceMotion', (reduceMotion) => applyPatch({ reduceMotion }));

  settingsForm.append(
    languageRow,
    sensitivityCtrl.row,
    invertYCtrl.row,
    fovCtrl.row,
    masterCtrl.row,
    sfxCtrl.row,
    musicCtrl.row,
    qualityRow,
    shortNumbersCtrl.row,
    reduceMotionCtrl.row,
  );

  const settingsFooter = el(doc, 'div', 'menu__row');
  const btnResetSettings = button('overlay__button overlay__button--secondary', 'settings.reset');
  const btnSettingsBack = button('overlay__button overlay__button--primary', 'menu.back');
  settingsFooter.append(btnResetSettings, btnSettingsBack);
  settingsView.append(settingsHeading, settingsForm, reloadNote, settingsFooter);

  // --- Credits view ---
  const creditsView = el(doc, 'div', 'menu__view menu__view--wide');
  const creditsHeading = translated(el(doc, 'h2', 'menu__heading'), { text: 'menu.credits' });
  const creditsList = el(doc, 'dl', 'credits__list');
  for (const line of CREDITS_LINES) listRow(creditsList, line);
  const creditsFooter = translated(el(doc, 'p', 'menu__copy'), { text: 'credits.footer' });
  const btnCreditsBack = button('overlay__button overlay__button--primary', 'menu.back');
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
    syncLanguageButtons(s.language);
    syncQualityButtons(s.quality);
    shortNumbersCtrl.sync(s.shortNumbers);
    reduceMotionCtrl.sync(s.reduceMotion);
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
    setText(title, isStart ? t('game.title') : t('menu.paused'));
    setText(subtitle, isStart ? t('game.tagline') : '');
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
    setText(hintLine, t('menu.saving'));
    void handlers.onSave().then((ok) => {
      setText(hintLine, ok ? t('menu.saved') : t('menu.saveFailed'));
    });
  });
  btnExport.addEventListener('click', () => {
    setText(hintLine, t('menu.exporting'));
    void handlers.onExport().then((ok) => {
      setText(hintLine, ok ? t('menu.exported') : t('menu.exportFailed'));
    });
  });
  btnImport.addEventListener('click', () => {
    fileInput.value = '';
    fileInput.click();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    setText(hintLine, t('menu.importing'));
    void handlers
      .onImport(file)
      .catch((error: unknown) => ({
        ok: false,
        message: t('menu.importFailed', { error: error instanceof Error ? error.message : String(error) }),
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
    // The language is a choice, not a tuning value: resetting keeps it.
    const needsReload = handlers.updateSettings({ ...DEFAULT_SETTINGS, language: handlers.getSettings().language });
    syncSettingsInputs();
    setText(reloadNote, needsReload ? t('settings.reloadForAa') : t('settings.defaultsRestored'));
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

  // A new language rewrites the static labels; `renderView` redoes the dynamic ones (title, summary, values).
  const stopRelabel = onLanguageChange(() => {
    applyTranslations(element);
    renderView();
  });

  show('start');

  return {
    element,
    mode: () => mode,
    show,
    refresh: () => renderView(),
    hint: (text) => setText(hintLine, text),
    dispose: () => {
      stopRelabel();
      doc.removeEventListener('keydown', onKeyDown);
      element.remove();
    },
  };
}
