import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { beaconLabel, travelKey, travelRows, travelWheel } from './fast-travel-view.ts';

describe('beaconLabel', () => {
  afterEach(() => setLanguage('en'));

  it('names the base and the outposts in the active language', () => {
    expect(beaconLabel({ zone: null, dir: null })).toBe('Base (the farmhouse)');
    expect(beaconLabel({ zone: 3, dir: 'N' })).toBe('Z3 north outpost');
    setLanguage('es');
    expect(beaconLabel({ zone: null, dir: null })).toBe('Base (el cortijo)');
    expect(beaconLabel({ zone: 4, dir: 'W' })).toBe('Puesto oeste de Z4');
  });
});

describe('travelRows', () => {
  it('numbers the first nine pads and marks where the player is and the selection', () => {
    const names = Array.from({ length: 11 }, (_, i) => `pad ${i}`);
    const rows = travelRows(names, 0, 3);
    expect(rows[0]).toEqual({ label: 'pad 0', key: '1', here: true, selected: false });
    expect(rows[3]?.selected).toBe(true);
    expect(rows[8]?.key).toBe('9');
    expect(rows[9]?.key).toBe('');
  });
});

describe('travelKey', () => {
  it('travels with the number keys, and closes when the pad is the one underfoot', () => {
    expect(travelKey('Digit3', 5, 0, 0)).toEqual({ type: 'go', index: 2 });
    expect(travelKey('Numpad1', 5, 0, 0)).toEqual({ type: 'close' });
    expect(travelKey('Digit9', 5, 0, 0)).toBeNull();
  });

  it('moves the selection with W/S and the arrows, wrapping round, and goes with E', () => {
    expect(travelKey('KeyS', 3, 0, 2)).toEqual({ type: 'select', index: 0 });
    expect(travelKey('ArrowUp', 3, 0, 0)).toEqual({ type: 'select', index: 2 });
    expect(travelKey('KeyE', 3, 0, 1)).toEqual({ type: 'go', index: 1 });
    expect(travelKey('Enter', 3, 1, 1)).toEqual({ type: 'close' });
  });

  it('closes with Q and Backspace, or when there is nowhere to go, and ignores other keys', () => {
    expect(travelKey('KeyQ', 3, 0, 0)).toEqual({ type: 'close' });
    expect(travelKey('Backspace', 3, 0, 0)).toEqual({ type: 'close' });
    expect(travelKey('KeyE', 0, -1, 0)).toEqual({ type: 'close' });
    expect(travelKey('KeyM', 3, 0, 0)).toBeNull();
  });
});

describe('travelWheel', () => {
  it('steps the selection and wraps', () => {
    expect(travelWheel(0, 1, 3)).toBe(1);
    expect(travelWheel(0, -1, 3)).toBe(2);
    expect(travelWheel(2, 1, 3)).toBe(0);
    expect(travelWheel(1, 0, 3)).toBe(1);
  });
});
