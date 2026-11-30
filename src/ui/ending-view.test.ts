import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { ENDING_FLIGHT_S, ENDING_RISE_S } from '../render/ending-camera.ts';
import { createInitialState } from '../sim/state.ts';
import { ENDING_CAPTIONS, endingCaptionAt } from './ending-view.ts';

const finished = (): ReturnType<typeof createInitialState> => {
  const state = createInitialState();
  state.stats.harvested = 6_207_705_060_500;
  state.completedAt = 5_421;
  return state;
};

describe('ending captions', () => {
  afterEach(() => setLanguage('en'));

  it('are in order, inside the flight, and never overlap', () => {
    let end = 0;
    for (const caption of ENDING_CAPTIONS) {
      expect(caption.fromS).toBeGreaterThanOrEqual(end);
      expect(caption.toS).toBeGreaterThan(caption.fromS);
      end = caption.toS;
    }
    expect(end).toBeLessThanOrEqual(ENDING_FLIGHT_S);
  });

  it('tell the end of the harvest over the flight', () => {
    const state = finished();
    expect(endingCaptionAt(0, state)).toBeNull();
    expect(endingCaptionAt(2, state)).toEqual({
      index: 0,
      text: 'The last olive is in.',
      detail: '3,158,421 trees. 6,207,705,060,500 olives.',
    });
    expect(endingCaptionAt(ENDING_RISE_S + 2, state)?.text).toBe('The whole grove, harvested in 1h 30m 21s.');
    expect(endingCaptionAt(ENDING_FLIGHT_S - 1, state)).toEqual({
      index: 2,
      text: "Well… almost. Grandpa's Tree kept one back.",
      detail: '',
    });
    expect(endingCaptionAt(ENDING_FLIGHT_S + 1, state)).toBeNull();
  });

  it('follow the language', () => {
    setLanguage('es');
    expect(endingCaptionAt(2, finished())?.detail).toBe('3.158.421 olivos. 6.207.705.060.500 aceitunas.');
  });
});
