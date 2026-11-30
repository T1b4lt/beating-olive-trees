/**
 * The HUD as data (docs/GAME_DESIGN.md § 8): every string and level the HUD shows, computed from the game state.
 * Pure, so the formatting is unit-tested; `hud.ts` only writes the result into the DOM.
 */
import { CARRYING, PIPELINE_MIN_ZONE } from '../config/carrying.ts';
import { TOOLS } from '../config/tools.ts';
import { ZONES, zoneOlives } from '../config/zones.ts';
import { formatNumber, formatRate } from '../core/format.ts';
import type { PromptKind } from '../player/interaction.ts';
import { carryCapacity, itemAt, toolRate, workerRate } from '../sim/economy.ts';
import { zoneProgress } from '../sim/progression.ts';
import type { GameState } from '../sim/state.ts';
import type { TreeStore } from '../world/tree-store.ts';

/** How full the carried load is: the bar turns orange at 90 % and red when full. */
export type CarryLevel = 'ok' | 'warn' | 'full';

/** Share of the capacity at which the carried bar turns orange. */
export const CARRY_WARN_FRACTION = 0.9;

/** Everything the HUD shows. */
export interface HudView {
  /** Olives left on every tree, full digits (or short form with the setting). */
  readonly remaining: string;
  /** For example `Z1 The Backyard Orchard · 12%`. */
  readonly zoneLabel: string;
  /** Harvested fraction of that zone, in [0, 1]. */
  readonly zoneProgress: number;
  /** Carrying item name. */
  readonly carryName: string;
  /** For example `412 / 600`. */
  readonly carried: string;
  /** Carried fraction of the capacity, in [0, 1]. */
  readonly carryFraction: number;
  readonly carryLevel: CarryLevel;
  /** Equipped tool name. */
  readonly toolName: string;
  /** For example `10 olives/s`. */
  readonly toolRate: string;
  /** For example `1,284 coins`. */
  readonly coins: string;
  /** For example `Workers +4/s`. */
  readonly workers: string;
  /** The contextual prompt above the crosshair, or `null`. */
  readonly prompt: string | null;
}

/** What {@link hudView} needs. */
export interface HudInput {
  readonly state: GameState;
  readonly store: TreeStore;
  readonly prompt: PromptKind | null;
}

/** Colour level of the carried bar. */
export function carryLevel(carried: number, capacity: number): CarryLevel {
  if (carried >= capacity) return 'full';
  return carried >= capacity * CARRY_WARN_FRACTION ? 'warn' : 'ok';
}

/** The zone whose progress the HUD shows: the newest zone owned, where the player is working now. */
export function hudZone(state: GameState): number {
  return Math.min(state.owned.zones, ZONES.length - 1);
}

/** Text of a contextual prompt. */
export function promptText(kind: PromptKind, carried: number, pipelineZone: number = PIPELINE_MIN_ZONE): string {
  switch (kind) {
    case 'deposit':
      return `E: Deposit ${formatNumber(carried)} olives`;
    case 'hopper-empty':
      return 'Hopper: harvest some olives first';
    case 'shop':
      return 'E: Shop';
    case 'beacon':
      return 'E: Fast travel (blink beacon)';
    case 'full':
      return 'Basket full: take it to the hopper';
    case 'full-pipeline':
      return `Load full: the pipeline takes it from Zone ${pipelineZone} outward (or use a hopper)`;
    case 'gate':
      return 'Gate locked: buy the next zone in shop (Land)';
    case 'locked':
      return 'Zone locked: buy in shop (Land)';
    case 'bare':
      return 'This tree is bare';
    case 'harvest':
      return 'Hold left mouse: harvest';
  }
}

/** Builds the HUD view from the state. */
export function hudView(input: HudInput): HudView {
  const { state, store } = input;
  const zone = hudZone(state);
  const config = itemAt(ZONES, zone);
  const progress = Math.min(Math.max(zoneProgress(store, zone, zoneOlives(config)), 0), 1);
  const carrying = itemAt(CARRYING, state.owned.carrying);
  const capacity = carryCapacity(state);
  const tool = itemAt(TOOLS, state.owned.equippedTool);
  const percent = Math.floor(progress * 100);
  return {
    remaining: formatNumber(store.totalRemaining(), state.settings.shortNumbers ? 'short' : 'full'),
    zoneLabel: `${config.id} ${config.name} · ${percent}%`,
    zoneProgress: progress,
    carryName: carrying.name,
    carried: `${formatNumber(state.carried)} / ${formatNumber(capacity)}`,
    carryFraction: capacity > 0 && Number.isFinite(capacity) ? Math.min(state.carried / capacity, 1) : 0,
    carryLevel: carryLevel(state.carried, capacity),
    toolName: tool.name,
    toolRate: `${formatNumber(toolRate(state))} olives/s`,
    coins: `${formatNumber(state.coins)} coins`,
    workers: `Workers ${formatRate(workerRate(state))}`,
    prompt: input.prompt
      ? promptText(input.prompt, state.carried, carrying.autoDeposit?.minZone ?? PIPELINE_MIN_ZONE)
      : null,
  };
}
