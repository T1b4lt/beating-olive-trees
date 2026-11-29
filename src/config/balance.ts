/** Parameters of the greedy balance bot and the pacing targets it is checked against (see docs/ECONOMY.md § 3–4). */

/** Fraction of time the bot actually harvests; the rest models walking and depositing. */
export const BOT_ACTIVE_EFFICIENCY = 0.6;

/** The bot buys the next zone when its owned olives would run out within this many seconds. */
export const BOT_ZONE_LOOKAHEAD_S = 45;

/** Length of one bot step in seconds. */
export const BOT_STEP_S = 1;

/** Safety stop for the bot (seconds of simulated play). */
export const BOT_MAX_TIME_S = 4 * 3600;

/**
 * Efficiency items (carrying, movement, auto-sell) do not change the bot's rate. The bot buys the next one as soon as
 * it costs at most this many seconds of current income, so their prices are still paid out of the economy.
 */
export const BOT_EFFICIENCY_BUDGET_S = 60;

/** Rules the balance test enforces on the bot's run. */
export const BALANCE_TARGETS = {
  /** Earliest acceptable completion time, in seconds. */
  minCompletionS: 45 * 60,
  /** Latest acceptable completion time, in seconds. */
  maxCompletionS: 70 * 60,
  /** Longest acceptable gap between two purchases, in seconds. */
  maxPurchaseGapS: 5 * 60,
  /** The last tool should be bought at least this long before the end, so the final sprint can be enjoyed. */
  minFinalToolLeadS: 3 * 60,
} as const;
