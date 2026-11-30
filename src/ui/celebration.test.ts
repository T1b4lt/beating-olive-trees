import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { celebrationView } from './celebration.ts';

describe('celebrationView', () => {
  afterEach(() => setLanguage('en'));

  it('points at the next zone to buy', () => {
    expect(celebrationView(0, 0, 6e12)).toEqual({
      title: 'Zone harvested',
      zone: "Z0 Grandpa's Tree",
      detail: 'Next: buy Z1 The Backyard Orchard in the shop (Land)',
    });
  });

  it('counts the olives left when the next zone is owned, and asks for the last load at the end', () => {
    expect(celebrationView(2, 4, 12_345)?.detail).toBe('12.3 K olives still on the trees');
    expect(celebrationView(6, 6, 50)?.detail).toBe('50 olives still on the trees');
    expect(celebrationView(6, 6, 0)?.detail).toBe('Every tree is bare: deliver the last load');
    expect(celebrationView(99, 6, 0)).toBeNull();
  });

  it('follows the language', () => {
    setLanguage('es');
    expect(celebrationView(0, 0, 1)?.detail).toBe('Siguiente: compra Z1 El Huerto de Atrás en la tienda (Tierras)');
  });
});
