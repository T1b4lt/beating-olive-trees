/**
 * The ending's words (docs/GAME_DESIGN.md § 10): the captions over the camera flight, timed on the flight's clock,
 * in the active language. Pure, so the timing and the texts are unit-tested; `ending.ts` shows them.
 */
import { TOTAL_TREES } from '../config/zones.ts';
import { formatDuration, formatNumber } from '../core/format.ts';
import { t, type MessageKey } from '../i18n/i18n.ts';
import { ENDING_DESCENT_S, ENDING_HOLD_S, ENDING_RISE_S } from '../render/ending-camera.ts';
import type { GameState } from '../sim/state.ts';

/** One caption: shown from `fromS` to `toS` seconds into the flight. */
export interface EndingCaption {
  readonly fromS: number;
  readonly toS: number;
  /** The main line. */
  readonly key: MessageKey;
  /** A smaller second line, if any. */
  readonly detailKey?: MessageKey;
}

/** The captions, in order: the last delivery while rising, the time over the grove, Grandpa's Tree coming down. */
export const ENDING_CAPTIONS: readonly EndingCaption[] = [
  { fromS: 1, toS: ENDING_RISE_S - 1.5, key: 'ending.last', detailKey: 'ending.grove' },
  { fromS: ENDING_RISE_S + 0.5, toS: ENDING_RISE_S + ENDING_HOLD_S - 0.5, key: 'ending.time' },
  {
    fromS: ENDING_RISE_S + ENDING_HOLD_S + 1,
    toS: ENDING_RISE_S + ENDING_HOLD_S + ENDING_DESCENT_S,
    key: 'ending.grandpa',
  },
];

/** The text of a caption on screen. */
export interface CaptionText {
  /** Which caption it is (its index), so the screen can fade between captions. */
  readonly index: number;
  readonly text: string;
  readonly detail: string;
}

/** The caption `timeS` seconds into the flight, or `null` between captions. */
export function endingCaptionAt(timeS: number, state: GameState): CaptionText | null {
  const index = ENDING_CAPTIONS.findIndex((c) => timeS >= c.fromS && timeS < c.toS);
  const caption = ENDING_CAPTIONS[index];
  if (!caption) return null;
  const params = {
    trees: formatNumber(TOTAL_TREES, 'full'),
    olives: formatNumber(state.stats.harvested, 'full'),
    time: formatDuration(state.completedAt ?? state.timePlayedS),
  };
  return {
    index,
    text: t(caption.key, params),
    detail: caption.detailKey ? t(caption.detailKey, params) : '',
  };
}
