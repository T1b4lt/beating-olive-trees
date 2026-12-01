import { afterEach, describe, expect, it } from 'vitest';
import { PIPELINE_MIN_ZONE } from '../config/carrying.ts';
import { ZONES } from '../config/zones.ts';
import { setLanguage } from '../i18n/i18n.ts';
import { createSimContext } from '../sim/context.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import { carryLevel, hudView, hudZone, promptText } from './hud-view.ts';

/** A context over the real zone sizes for Z0–Z2 (bigger zones are not needed here). */
function context() {
  return createSimContext(createMemoryTreeStore(ZONES.slice(0, 3)));
}

describe('carryLevel', () => {
  it('turns orange at 90 % and red when full', () => {
    expect(carryLevel(0, 100)).toBe('ok');
    expect(carryLevel(89, 100)).toBe('ok');
    expect(carryLevel(90, 100)).toBe('warn');
    expect(carryLevel(100, 100)).toBe('full');
    expect(carryLevel(5, Infinity)).toBe('ok');
  });
});

describe('promptText', () => {
  it('uses the wording of the design', () => {
    expect(promptText('full', 100)).toBe('Basket full: take it to the hopper');
    expect(promptText('last-olive', 0)).toBe('Hold left mouse: pick the last olive');
    expect(promptText('full-pipeline', 100)).toBe(
      `Load full: the pipeline takes it from Zone ${PIPELINE_MIN_ZONE} outward (or use a hopper)`,
    );
    expect(promptText('full-pipeline', 100, 4)).toContain('Zone 4');
    expect(promptText('locked', 0)).toBe('Zone locked: buy in shop (Land)');
    expect(promptText('gate', 0)).toBe('Gate locked: buy the next zone in shop (Land)');
    expect(promptText('shop', 0)).toBe('E: Shop');
    expect(promptText('beacon', 0)).toBe('E: Fast travel (blink beacon)');
    expect(promptText('deposit', 1_234)).toBe('E: Deposit 1,234 olives');
  });
});

describe('hudView', () => {
  it('shows a new game', () => {
    const ctx = context();
    const view = hudView({ state: ctx.state, store: ctx.store, prompt: 'harvest' });
    expect(view).toMatchObject({
      remaining: '5,060,500',
      zoneLabel: "Z0 Grandpa's Tree · 0%",
      zoneProgress: 0,
      carryName: 'Apron pouch',
      carried: '0 / 100',
      carryLevel: 'ok',
      toolName: 'Bare hands',
      toolRate: '2 olives/s',
      coins: '0 coins',
      workers: 'Workers +0/s',
      prompt: 'Hold left mouse: harvest',
    });
  });

  it('follows harvesting, purchases and settings', () => {
    const ctx = context();
    ctx.store.take(0, 125);
    ctx.state.carried = 95;
    ctx.state.coins = 12_345.9;
    const view = hudView({ state: ctx.state, store: ctx.store, prompt: null });
    expect(view.remaining).toBe('5,060,375');
    expect(view.zoneLabel).toBe("Z0 Grandpa's Tree · 25%");
    expect(view.zoneProgress).toBeCloseTo(0.25);
    expect(view.carryLevel).toBe('warn');
    expect(view.carryFraction).toBeCloseTo(0.95);
    expect(view.coins).toBe('12.3 K coins');
    expect(view.prompt).toBeNull();
    ctx.state.owned.zones = 1;
    ctx.state.settings.shortNumbers = true;
    const next = hudView({ state: ctx.state, store: ctx.store, prompt: null });
    expect(next.zoneLabel).toBe('Z1 The Backyard Orchard · 0%');
    expect(next.remaining).toBe('5.06 M');
    expect(hudZone(ctx.state)).toBe(1);
  });
});

describe('hudView in Spanish', () => {
  afterEach(() => setLanguage('en'));

  it('translates every text and writes numbers the Spanish way', () => {
    setLanguage('es');
    const ctx = context();
    const view = hudView({ state: ctx.state, store: ctx.store, prompt: 'harvest' });
    expect(view).toMatchObject({
      remaining: '5.060.500',
      zoneLabel: 'Z0 El Olivo del Abuelo · 0%',
      carryName: 'Bolsa de delantal',
      toolName: 'Manos desnudas',
      toolRate: '2 aceitunas/s',
      coins: '0 monedas',
      workers: 'Trabajadores +0/s',
      prompt: 'Mantén el botón izquierdo: cosechar',
    });
    expect(promptText('deposit', 1_234)).toBe('E: Depositar 1.234 aceitunas');
  });
});
