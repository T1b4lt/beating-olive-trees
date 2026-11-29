/**
 * The WebGL renderer with Low / Medium / High quality presets (docs/ART_DIRECTION.md § 5).
 *
 * Every preset uses PCF shadows (three.js 0.187 removed `PCFSoftShadowMap`); the shadow type is set once and never
 * changes, so switching presets does not recompile materials. Pixel ratio, shadow map size and shadow blur radius
 * change live. Antialiasing is a property of the WebGL context, so
 * it only changes on the next page load (the preset is read from `?quality=`).
 */
import { NeutralToneMapping, PCFShadowMap, SRGBColorSpace, WebGLRenderer, type ShadowMapType } from 'three';

/** Quality preset names. */
export type QualityName = 'low' | 'medium' | 'high';

/** All preset names, in order. */
export const QUALITY_NAMES: readonly QualityName[] = ['low', 'medium', 'high'];

/** What a preset controls. */
export interface QualityPreset {
  readonly name: QualityName;
  /** Upper bound for the device pixel ratio. */
  readonly maxPixelRatio: number;
  /** Width and height of the sun's shadow map, in texels. */
  readonly shadowMapSize: number;
  /**
   * PCF blur radius of the sun's shadow, in shadow texels (`LightShadow.radius`). A uniform, so it changes without
   * recompiling materials.
   */
  readonly shadowRadius: number;
  /** MSAA on the default framebuffer (needs a reload to change). */
  readonly antialias: boolean;
}

/** The presets. Medium is the performance-budget target (≤ 250 draw calls at 60 fps, 1080p). */
export const QUALITY_PRESETS: Readonly<Record<QualityName, QualityPreset>> = {
  low: { name: 'low', maxPixelRatio: 1, shadowMapSize: 1024, shadowRadius: 1, antialias: false },
  medium: { name: 'medium', maxPixelRatio: 1.5, shadowMapSize: 2048, shadowRadius: 1, antialias: true },
  high: { name: 'high', maxPixelRatio: 2, shadowMapSize: 4096, shadowRadius: 3, antialias: true },
};

/**
 * The shadow map type for every preset. PCF is the only filtered type three.js 0.187 keeps besides VSM, and VSM
 * needs extra blur passes and leaks light at contact points, which hurts the low-poly look.
 */
export const SHADOW_MAP_TYPE: ShadowMapType = PCFShadowMap;

/** Default preset when none is requested. */
export const DEFAULT_QUALITY: QualityName = 'medium';

/** Reads a preset name, falling back to {@link DEFAULT_QUALITY} for missing or unknown values. */
export function parseQuality(value: string | null | undefined): QualityName {
  const lower = value?.toLowerCase();
  return QUALITY_NAMES.find((name) => name === lower) ?? DEFAULT_QUALITY;
}

/** The pixel ratio to use on a device: its own ratio, capped by the preset, and never below 0.5. */
export function pixelRatioFor(preset: QualityPreset, devicePixelRatio: number): number {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  return Math.max(0.5, Math.min(dpr, preset.maxPixelRatio));
}

/** The renderer plus its current preset. */
export interface GameRenderer {
  readonly renderer: WebGLRenderer;
  /** The active preset. */
  readonly quality: () => QualityPreset;
  /**
   * Switches preset. The pixel ratio applies at once (the caller updates the sun's shadow map size and radius). Returns true
   * when the antialias setting differs from the context's, which only a reload can change.
   */
  readonly setQuality: (name: QualityName) => boolean;
  /** Resizes the drawing buffer to the canvas' CSS size. */
  readonly resize: (width: number, height: number) => void;
  readonly dispose: () => void;
}

/** Creates the renderer on `canvas` with the given preset. */
export function createRenderer(canvas: HTMLCanvasElement, quality: QualityName): GameRenderer {
  let preset = QUALITY_PRESETS[quality];
  const renderer = new WebGLRenderer({ canvas, antialias: preset.antialias, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = SHADOW_MAP_TYPE;
  // The world and the viewmodel are drawn in two passes per frame, so clearing and info reset are manual.
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  renderer.setPixelRatio(pixelRatioFor(preset, window.devicePixelRatio));

  return {
    renderer,
    quality: () => preset,
    setQuality: (name) => {
      preset = QUALITY_PRESETS[name];
      renderer.setPixelRatio(pixelRatioFor(preset, window.devicePixelRatio));
      const { width, height } = canvas.getBoundingClientRect();
      renderer.setSize(width, height, false);
      return preset.antialias !== QUALITY_PRESETS[quality].antialias;
    },
    resize: (width, height) => {
      renderer.setPixelRatio(pixelRatioFor(preset, window.devicePixelRatio));
      renderer.setSize(width, height, false);
    },
    dispose: () => renderer.dispose(),
  };
}
