/**
 * First-person body tuning: eye height, collision radius, jump and gravity. Walk speed and the sprint multiplier
 * live in `constants.ts` because the economy (movement gear) builds on them.
 */

/** Camera height above the feet, in metres. */
export const EYE_HEIGHT_M = 1.7;

/** Radius of the player's collision circle, in metres. */
export const PLAYER_RADIUS_M = 0.35;

/** Downward acceleration in m/s². A little stronger than real gravity so jumps feel snappy. */
export const GRAVITY_MPS2 = 20;

/** Peak jump height in metres; the take-off speed follows from it and gravity. */
export const JUMP_HEIGHT_M = 1.1;

/** How fast horizontal velocity reaches the target on the ground (1/s, exponential smoothing). */
export const GROUND_ACCELERATION = 14;

/** Horizontal steering responsiveness in the air (1/s). */
export const AIR_ACCELERATION = 2.5;

/** Mouse look sensitivity in radians per pixel of mouse movement. */
export const MOUSE_SENSITIVITY_RAD_PER_PX = 0.0022;

/** Look-up / look-down limit, in radians (just short of straight up or down). */
export const MAX_PITCH_RAD = (89 * Math.PI) / 180;
