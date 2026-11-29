/**
 * Time-of-day keyframes (docs/ART_DIRECTION.md § 3): dawn, morning, noon, afternoon and golden hour. A single factor
 * in [0, 1] (driven by harvest progress from Phase 3, by a debug slider for now) blends the sun direction, colour
 * and intensity, the sky gradient, the fog colour and the hemisphere light.
 *
 * This module is pure (no three.js): colours are sRGB hex numbers and the blend is plain arithmetic, so it is unit
 * tested. `render/sky.ts` applies the result to the scene.
 */

/** RGB triple in [0, 1] (sRGB). */
export type Rgb = readonly [number, number, number];

/** One keyframe of the lighting. Angles are in degrees. */
export interface TimeOfDayKeyframe {
  readonly name: string;
  /** Position of the keyframe on the 0..1 progress axis. */
  readonly at: number;
  /** Sun elevation above the horizon. */
  readonly sunElevationDeg: number;
  /** Sun azimuth, clockwise from north (-Z): 90 = east (+X), 180 = south (+Z), 270 = west (-X). */
  readonly sunAzimuthDeg: number;
  readonly sunColor: number;
  readonly sunIntensity: number;
  readonly skyTop: number;
  readonly skyHorizon: number;
  /** Fog colour; usually close to the horizon so the terrain melts into the sky. */
  readonly fog: number;
  readonly hemiSky: number;
  readonly hemiGround: number;
  readonly hemiIntensity: number;
}

/** The blended lighting for one factor. */
export interface TimeOfDaySample {
  /** Unit vector pointing from the ground towards the sun (three.js axes, +Y up). */
  readonly sunDirection: readonly [number, number, number];
  readonly sunColor: Rgb;
  readonly sunIntensity: number;
  readonly skyTop: Rgb;
  readonly skyHorizon: Rgb;
  readonly fog: Rgb;
  readonly hemiSky: Rgb;
  readonly hemiGround: Rgb;
  readonly hemiIntensity: number;
}

/**
 * The five keyframes, from a winter harvest dawn to a golden sunset. Dawn uses the palette's sky top `#7FA6D9` and
 * horizon `#F4C9A0`; the hemisphere ground is the soil colour `#B9814F`, darkened at the ends of the day.
 */
export const TIME_OF_DAY_KEYFRAMES: readonly TimeOfDayKeyframe[] = [
  {
    name: 'dawn',
    at: 0,
    sunElevationDeg: 9,
    sunAzimuthDeg: 110,
    sunColor: 0xffb88a,
    sunIntensity: 1.6,
    skyTop: 0x7fa6d9,
    skyHorizon: 0xf4c9a0,
    fog: 0xf1cfae,
    hemiSky: 0xa9bfe0,
    hemiGround: 0x8a6142,
    hemiIntensity: 0.9,
  },
  {
    name: 'morning',
    at: 0.25,
    sunElevationDeg: 28,
    sunAzimuthDeg: 135,
    sunColor: 0xffe3bf,
    sunIntensity: 2.4,
    skyTop: 0x6b9ddb,
    skyHorizon: 0xe3e4dc,
    fog: 0xdfe2da,
    hemiSky: 0xb4cbe8,
    hemiGround: 0xb9814f,
    hemiIntensity: 1.0,
  },
  {
    name: 'noon',
    at: 0.5,
    sunElevationDeg: 52,
    sunAzimuthDeg: 180,
    sunColor: 0xfff4e2,
    sunIntensity: 2.8,
    skyTop: 0x4f86d1,
    skyHorizon: 0xd2e0ea,
    fog: 0xd2dee6,
    hemiSky: 0xbcd3ef,
    hemiGround: 0xb9814f,
    hemiIntensity: 1.05,
  },
  {
    name: 'afternoon',
    at: 0.75,
    sunElevationDeg: 30,
    sunAzimuthDeg: 225,
    sunColor: 0xffe0b0,
    sunIntensity: 2.5,
    skyTop: 0x5e8bcf,
    skyHorizon: 0xeddcc0,
    fog: 0xe8d9c0,
    hemiSky: 0xb9c7e0,
    hemiGround: 0xb47d4c,
    hemiIntensity: 1.0,
  },
  {
    name: 'golden hour',
    at: 1,
    sunElevationDeg: 7,
    sunAzimuthDeg: 250,
    sunColor: 0xff9a55,
    sunIntensity: 1.9,
    skyTop: 0x6f7fb8,
    skyHorizon: 0xf6b47a,
    fog: 0xeeb588,
    hemiSky: 0xc2a8b8,
    hemiGround: 0x8f5a38,
    hemiIntensity: 0.85,
  },
];

/** Splits a 0xRRGGBB number into an sRGB triple in [0, 1]. */
export function hexToRgb(hex: number): Rgb {
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(a: number, b: number, t: number): Rgb {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return [lerp(ca[0], cb[0], t), lerp(ca[1], cb[1], t), lerp(ca[2], cb[2], t)];
}

/** Unit vector towards the sun for an elevation and azimuth in degrees (see {@link TimeOfDayKeyframe}). */
export function sunDirectionFrom(elevationDeg: number, azimuthDeg: number): [number, number, number] {
  const el = (elevationDeg * Math.PI) / 180;
  const az = (azimuthDeg * Math.PI) / 180;
  const horizontal = Math.cos(el);
  return [Math.sin(az) * horizontal, Math.sin(el), -Math.cos(az) * horizontal];
}

/**
 * Blends the keyframes for `factor` in [0, 1] (values outside are clamped). Between two keyframes the blend is a
 * smoothstep, so the lighting eases in and out of each keyframe instead of changing at a constant rate.
 */
export function sampleTimeOfDay(
  factor: number,
  keyframes: readonly TimeOfDayKeyframe[] = TIME_OF_DAY_KEYFRAMES,
): TimeOfDaySample {
  const first = keyframes[0];
  if (!first) throw new Error('sampleTimeOfDay: no keyframes');
  const f = Number.isFinite(factor) ? Math.min(Math.max(factor, 0), 1) : 0;
  let a = first;
  let b = first;
  for (let i = 0; i < keyframes.length; i++) {
    const k = keyframes[i] as TimeOfDayKeyframe;
    if (k.at <= f) {
      a = k;
      b = keyframes[i + 1] ?? k;
    }
  }
  const span = b.at - a.at;
  const linear = span > 0 ? Math.min(Math.max((f - a.at) / span, 0), 1) : 0;
  const t = linear * linear * (3 - 2 * linear);
  return {
    sunDirection: sunDirectionFrom(
      lerp(a.sunElevationDeg, b.sunElevationDeg, t),
      lerp(a.sunAzimuthDeg, b.sunAzimuthDeg, t),
    ),
    sunColor: lerpRgb(a.sunColor, b.sunColor, t),
    sunIntensity: lerp(a.sunIntensity, b.sunIntensity, t),
    skyTop: lerpRgb(a.skyTop, b.skyTop, t),
    skyHorizon: lerpRgb(a.skyHorizon, b.skyHorizon, t),
    fog: lerpRgb(a.fog, b.fog, t),
    hemiSky: lerpRgb(a.hemiSky, b.hemiSky, t),
    hemiGround: lerpRgb(a.hemiGround, b.hemiGround, t),
    hemiIntensity: lerp(a.hemiIntensity, b.hemiIntensity, t),
  };
}
