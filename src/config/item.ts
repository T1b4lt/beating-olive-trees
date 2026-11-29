/** Fields shared by every item sold in the shop. */

/** Common shape of a shop item in the config tables. */
export interface ItemConfig {
  /** Unique id across the whole catalogue (`T3`, `N1`, `A2`, `Z4`…). */
  readonly id: string;
  /** Display name. */
  readonly name: string;
  /** Short shop line (flavour or notes). May be empty. */
  readonly description: string;
  /** Price in coins. Starting gear costs 0 and is owned from the start. For workers: the price of the first unit. */
  readonly price: number;
  /** Index of the zone the player must own before the item appears in the shop. */
  readonly unlockZone: number;
}
