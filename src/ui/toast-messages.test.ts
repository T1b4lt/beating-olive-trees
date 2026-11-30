import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { toastFor } from './toast-messages.ts';

describe('toastFor', () => {
  it('announces purchases by kind', () => {
    expect(toastFor({ type: 'purchase', payload: { itemId: 'T2', price: 40 } })?.text).toBe(
      'Bought Hand rake (equipped)',
    );
    expect(toastFor({ type: 'purchase', payload: { itemId: 'C2', price: 25 } })?.text).toBe('Bought Wicker basket');
    expect(toastFor({ type: 'purchase', payload: { itemId: 'A1', price: 150 } })?.text).toBe('Hired: Day labourer');
    expect(toastFor({ type: 'purchase', payload: { itemId: 'Z1', price: 300 } })?.text).toContain(
      'The Backyard Orchard is yours',
    );
    expect(toastFor({ type: 'purchase', payload: { itemId: 'nope', price: 1 } })).toBeNull();
  });

  it('celebrates zones, milestones and the end', () => {
    expect(toastFor({ type: 'zoneCompleted', payload: { zone: 0 } })).toEqual({
      text: "Every olive of Grandpa's Tree harvested!",
      tone: 'milestone',
    });
    expect(toastFor({ type: 'zoneCompleted', payload: { zone: 99 } })).toBeNull();
    expect(toastFor({ type: 'milestone', payload: { id: 'harvested-1k' } })?.text).toContain('A thousand olives');
    expect(toastFor({ type: 'milestone', payload: { id: 'nope' } })).toBeNull();
    expect(toastFor({ type: 'gameCompleted', payload: { timeS: 10 } })?.tone).toBe('milestone');
  });

  it('points at worker sell-back when the player is out of olives', () => {
    expect(toastFor({ type: 'outOfOlives' })).toEqual({
      text: 'Out of olives? Sell workers back in the Workers tab',
      tone: 'info',
    });
  });
});

describe('toastFor in Spanish', () => {
  afterEach(() => setLanguage('en'));

  it('announces events in Spanish', () => {
    setLanguage('es');
    expect(toastFor({ type: 'purchase', payload: { itemId: 'A1', price: 150 } })?.text).toBe('Contratado: Jornalero');
    expect(toastFor({ type: 'zoneCompleted', payload: { zone: 0 } })?.text).toBe(
      '¡Cosechadas todas las aceitunas de El Olivo del Abuelo!',
    );
  });
});
