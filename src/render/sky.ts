/**
 * Sky and sun (docs/ART_DIRECTION.md § 3): a gradient sky dome with a soft sun glow, one directional sun whose
 * shadow frustum (about 60 m across) follows the camera, and a hemisphere light. `apply()` takes a time-of-day
 * sample from `time-of-day.ts` and updates every colour, including the scene fog.
 */
import {
  BackSide,
  Color,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  type FogExp2,
  type Scene,
} from 'three';
import type { Rgb, TimeOfDaySample } from './time-of-day.ts';

/** Half the side of the sun's shadow frustum, in metres (the frustum is 60 m across). */
export const SHADOW_HALF_EXTENT_M = 30;

/** Distance from the shadow target to the light, in metres. */
const SUN_DISTANCE_M = 120;

/** Sky dome radius; must stay inside the camera's far plane. */
const DOME_RADIUS_M = 800;

const VERTEX_SHADER = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 clip = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // Push the dome to the far plane so it is always behind the world.
  gl_Position = clip.xyww;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform vec3 topColor;
uniform vec3 horizonColor;
uniform vec3 sunColor;
uniform vec3 sunDirection;
uniform vec3 hazeColor;
varying vec3 vDirection;
void main() {
  vec3 dir = normalize(vDirection);
  float h = max(dir.y, 0.0);
  vec3 color = mix(horizonColor, topColor, pow(h, 0.55));
  float sunDot = max(dot(dir, sunDirection), 0.0);
  color += sunColor * (pow(sunDot, 900.0) * 1.6 + pow(sunDot, 12.0) * 0.18);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Below the horizon the dome shows what the fog makes of the far land: three.js mixes the fog in after tone
  // mapping, in the output colour space, so the haze is mixed the same way here and the land's edge (the far plane,
  // or the end of the terrain under the ending's aerial view) disappears into it.
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeColor, smoothstep(0.02, -0.08, dir.y));
}
`;

/** The sky dome and lights. */
export interface Sky {
  readonly dome: Mesh;
  readonly sun: DirectionalLight;
  readonly hemisphere: HemisphereLight;
  /** Applies a time-of-day sample to the sky, the lights and the fog. */
  readonly apply: (sample: TimeOfDaySample) => void;
  /**
   * Blends the fog colour from the time of day's fog (0) to the dome's horizon colour (1). High above the grove (the
   * ending's camera flight) the land ends in the haze against the dome, and the two must be the same colour there.
   */
  readonly setHorizonFog: (amount: number) => void;
  /** Centres the dome and the shadow frustum on the camera. Call every frame. */
  readonly follow: (cameraPosition: Vector3) => void;
  /**
   * Sets the shadow map resolution and PCF blur radius. The map is only reallocated when the size changes; the radius
   * is a uniform, so neither triggers a material recompile.
   */
  readonly setShadowQuality: (size: number, radius: number) => void;
  readonly dispose: () => void;
}

/** Sets a three.js colour from an sRGB triple (converting to the linear working space). */
function setSrgb(target: Color, rgb: Rgb): Color {
  return target.setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
}

/**
 * Snaps `position` to the shadow map texel grid in light space, so the shadows do not shimmer when the camera moves.
 * `direction` is the unit vector towards the sun and `texel` the world size of one shadow texel. Pure.
 */
export function snapToShadowTexel(
  position: readonly [number, number, number],
  direction: readonly [number, number, number],
  texel: number,
): [number, number, number] {
  const [dx, dy, dz] = direction;
  // Basis perpendicular to the light: right = normalize(up × dir), up2 = dir × right.
  let rx = dz;
  let rz = -dx;
  const rLen = Math.hypot(rx, rz);
  if (rLen < 1e-6) {
    rx = 1;
    rz = 0;
  } else {
    rx /= rLen;
    rz /= rLen;
  }
  const ux = dy * rz;
  const uy = dz * rx - dx * rz;
  const uz = -dy * rx;
  const [px, py, pz] = position;
  const a = Math.round((px * rx + pz * rz) / texel) * texel;
  const b = Math.round((px * ux + py * uy + pz * uz) / texel) * texel;
  const c = px * dx + py * dy + pz * dz;
  return [rx * a + ux * b + dx * c, uy * b + dy * c, rz * a + uz * b + dz * c];
}

/** Creates the sky, adds it and its lights to `scene`, and ties `fog` to the horizon colour. */
export function createSky(scene: Scene, fog: FogExp2, shadowMapSize: number, shadowRadius: number): Sky {
  const material = new ShaderMaterial({
    uniforms: {
      topColor: { value: new Color() },
      horizonColor: { value: new Color() },
      sunColor: { value: new Color() },
      sunDirection: { value: new Vector3(0, 1, 0) },
      hazeColor: { value: new Color() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
  const geometry = new SphereGeometry(DOME_RADIUS_M, 24, 12);
  const dome = new Mesh(geometry, material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  dome.name = 'sky-dome';
  scene.add(dome);

  const sun = new DirectionalLight(0xffffff, 2.5);
  sun.name = 'sun';
  sun.castShadow = true;
  const shadowCamera = sun.shadow.camera;
  shadowCamera.left = -SHADOW_HALF_EXTENT_M;
  shadowCamera.right = SHADOW_HALF_EXTENT_M;
  shadowCamera.top = SHADOW_HALF_EXTENT_M;
  shadowCamera.bottom = -SHADOW_HALF_EXTENT_M;
  shadowCamera.near = 1;
  shadowCamera.far = SUN_DISTANCE_M * 2;
  shadowCamera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  sun.shadow.radius = shadowRadius;
  scene.add(sun);
  scene.add(sun.target);

  const hemisphere = new HemisphereLight(0xffffff, 0xffffff, 1);
  hemisphere.name = 'hemisphere';
  scene.add(hemisphere);

  const sunDirection = new Vector3(0, 1, 0);
  const uniforms = material.uniforms as Record<
    'topColor' | 'horizonColor' | 'sunColor' | 'sunDirection' | 'hazeColor',
    { value: unknown }
  >;

  /** The fog and horizon colours of the last time-of-day sample, and how far the fog leans to the horizon. */
  let lastFog: Rgb = [1, 1, 1];
  let lastHorizon: Rgb = [1, 1, 1];
  let horizonFog = 0;
  const mixFog = (): void => {
    const t = horizonFog;
    setSrgb(fog.color, [
      lastFog[0] + (lastHorizon[0] - lastFog[0]) * t,
      lastFog[1] + (lastHorizon[1] - lastFog[1]) * t,
      lastFog[2] + (lastHorizon[2] - lastFog[2]) * t,
    ]);
    // The fog uniform is the colour in the output space (see `WebGLMaterials`): the dome's haze matches it.
    fog.color.getRGB(uniforms.hazeColor.value as Color, SRGBColorSpace);
  };

  return {
    dome,
    sun,
    hemisphere,
    apply: (sample) => {
      sunDirection.set(...sample.sunDirection).normalize();
      setSrgb(uniforms.topColor.value as Color, sample.skyTop);
      setSrgb(uniforms.horizonColor.value as Color, sample.skyHorizon);
      setSrgb(uniforms.sunColor.value as Color, sample.sunColor);
      (uniforms.sunDirection.value as Vector3).copy(sunDirection);
      setSrgb(sun.color, sample.sunColor);
      sun.intensity = sample.sunIntensity;
      setSrgb(hemisphere.color, sample.hemiSky);
      setSrgb(hemisphere.groundColor, sample.hemiGround);
      hemisphere.intensity = sample.hemiIntensity;
      lastFog = sample.fog;
      lastHorizon = sample.skyHorizon;
      mixFog();
    },
    setHorizonFog: (amount) => {
      const next = Math.min(Math.max(Number.isFinite(amount) ? amount : 0, 0), 1);
      if (next === horizonFog) return;
      horizonFog = next;
      mixFog();
    },
    follow: (cameraPosition) => {
      dome.position.copy(cameraPosition);
      const texel = (SHADOW_HALF_EXTENT_M * 2) / sun.shadow.mapSize.x;
      const [x, y, z] = snapToShadowTexel(
        [cameraPosition.x, cameraPosition.y, cameraPosition.z],
        [sunDirection.x, sunDirection.y, sunDirection.z],
        texel,
      );
      sun.target.position.set(x, y, z);
      sun.position.set(x, y, z).addScaledVector(sunDirection, SUN_DISTANCE_M);
      sun.target.updateMatrixWorld();
    },
    setShadowQuality: (size, radius) => {
      sun.shadow.radius = radius;
      if (sun.shadow.mapSize.x === size && sun.shadow.mapSize.y === size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
    dispose: () => {
      scene.remove(dome, sun, sun.target, hemisphere);
      geometry.dispose();
      material.dispose();
      sun.shadow.map?.dispose();
      sun.dispose();
      hemisphere.dispose();
    },
  };
}
