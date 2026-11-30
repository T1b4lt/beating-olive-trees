/** Harvesting tools (see docs/UPGRADES.md § 1). */
import type { ItemConfig } from './item.ts';

/** How a tool picks the trees it hits (see docs/GAME_DESIGN.md § 7). */
export type Targeting =
  | { readonly mode: 'single' }
  | { readonly mode: 'cone'; readonly trees: number }
  | { readonly mode: 'area'; readonly radiusM: number }
  | { readonly mode: 'zone'; readonly radiusM: number };

/** Whether a tool belongs to the real, fantasy or sci-fi half of the catalogue. */
export type ToolKind = 'real' | 'fantasy' | 'sci-fi';

/** One harvesting tool. */
export interface ToolConfig extends ItemConfig {
  /** Real, fantasy or sci-fi. */
  readonly kind: ToolKind;
  /** Olives per second while held on valid targets (before nets). */
  readonly rate: number;
  /** Which trees are hit. */
  readonly targeting: Targeting;
  /** Maximum aim distance in metres; `null` means the effect is centred on the player ("self"). */
  readonly reachM: number | null;
  /** Whether nets multiply this tool's rate (every tool from the vara onward). */
  readonly usesNets: boolean;
}

/** All tools in purchase order. Index 0 is the starting tool. */
export const TOOLS: readonly ToolConfig[] = [
  {
    id: 'T1',
    kind: 'real',
    rate: 2,
    price: 0,
    unlockZone: 0,
    targeting: { mode: 'single' },
    reachM: 2.5,
    usesNets: false,
  },
  {
    id: 'T2',
    kind: 'real',
    rate: 10,
    price: 40,
    unlockZone: 0,
    targeting: { mode: 'single' },
    reachM: 2.5,
    usesNets: false,
  },
  {
    id: 'T3',
    kind: 'real',
    rate: 60,
    price: 900,
    unlockZone: 1,
    targeting: { mode: 'single' },
    reachM: 4,
    usesNets: true,
  },
  {
    id: 'T4',
    kind: 'real',
    rate: 300,
    price: 8e3,
    unlockZone: 1,
    targeting: { mode: 'single' },
    reachM: 6,
    usesNets: true,
  },
  {
    id: 'T5',
    kind: 'real',
    rate: 2e3,
    price: 1e5,
    unlockZone: 2,
    targeting: { mode: 'single' },
    reachM: 5,
    usesNets: true,
  },
  {
    id: 'T6',
    kind: 'real',
    rate: 1e4,
    price: 1.5e6,
    unlockZone: 2,
    targeting: { mode: 'single' },
    reachM: 5,
    usesNets: true,
  },
  {
    id: 'T7',
    kind: 'real',
    rate: 6e4,
    price: 1.5e7,
    unlockZone: 3,
    targeting: { mode: 'single' },
    reachM: 4,
    usesNets: true,
  },
  {
    id: 'T8',
    kind: 'real',
    rate: 3e5,
    price: 1e8,
    unlockZone: 3,
    targeting: { mode: 'single' },
    reachM: 8,
    usesNets: true,
  },
  {
    id: 'T9',
    kind: 'real',
    rate: 2e6,
    price: 3e9,
    unlockZone: 4,
    targeting: { mode: 'single' },
    reachM: 8,
    usesNets: true,
  },
  {
    id: 'T10',
    kind: 'real',
    rate: 1e7,
    price: 2e10,
    unlockZone: 4,
    targeting: { mode: 'cone', trees: 3 },
    reachM: 10,
    usesNets: true,
  },
  {
    id: 'T11',
    kind: 'fantasy',
    rate: 6e7,
    price: 2e11,
    unlockZone: 5,
    targeting: { mode: 'area', radiusM: 25 },
    reachM: null,
    usesNets: true,
  },
  {
    id: 'T12',
    kind: 'fantasy',
    rate: 3e8,
    price: 2e12,
    unlockZone: 5,
    targeting: { mode: 'area', radiusM: 60 },
    reachM: 150,
    usesNets: true,
  },
  {
    id: 'T13',
    kind: 'sci-fi',
    rate: 5e8,
    price: 5e12,
    unlockZone: 6,
    targeting: { mode: 'area', radiusM: 200 },
    reachM: null,
    usesNets: true,
  },
  {
    id: 'T14',
    kind: 'sci-fi',
    rate: 1e9,
    price: 1e13,
    unlockZone: 6,
    targeting: { mode: 'zone', radiusM: 500 },
    reachM: 2_000,
    usesNets: true,
  },
  {
    id: 'T15',
    kind: 'sci-fi',
    rate: 2e9,
    price: 2e13,
    unlockZone: 6,
    targeting: { mode: 'zone', radiusM: 1_500 },
    reachM: null,
    usesNets: true,
  },
];
