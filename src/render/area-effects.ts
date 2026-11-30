/**
 * The world effects of the fantasy and sci-fi tools (docs/UPGRADES.md § 1, docs/ART_DIRECTION.md § 4 "Effects"):
 *
 * - every area tool shows its **area** on the ground: a soft ring that follows the terrain, brighter while in use
 *   (around the player for the "self" tools, on the aim point for the gravity harp and the orbital uplink);
 * - **T11 resonance fork**: sound rings expand from the player through the canopy and olives float free of the trees;
 * - **T12 gravity harp**: olives rise in spirals at the aim point and flow towards the player;
 * - **T13 swarm baton**: a swarm of drones orbits the player and, while in use, dives into the trees around them;
 * - **T14 orbital uplink**: a beam from the sky on the aim point, and a shockwave rippling out to the 500 m radius;
 * - **T15 chrono-vara**: translucent ghost copies of the player beat the trees around them.
 *
 * The trees the effects play on are the **sites**: the trees near the player with olives inside the area (picked by
 * the game from the olive pool, {@link areaSites}). They also shake while the tool works. Everything else is cheap
 * per frame: one terrain-following ribbon per ring (97 height samples), and instanced olives, drones and ghosts.
 * The motion is pure and unit-tested ({@link ringRibbon}, {@link pulseRadius}, {@link spiralPosition},
 * {@link floatPosition}, {@link dronePosition}, {@link ghostPose}).
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type Material,
} from 'three';
import { buildDrone, buildGhost } from '../assets/characters.ts';
import { buildOliveGeometry, OLIVE_COLORS } from '../assets/olive.ts';
import { SUPPORT_COLORS } from '../assets/palette.ts';
import { isFantasyModel, type ToolModel } from '../assets/tools.ts';
import { mulberry32, randomRange } from '../core/rng.ts';
import type { AimArea } from '../player/targeting.ts';
import type { Vec3 } from '../world/spatial.ts';
import { TOOL_SHAKE } from './tree-shake.ts';

/** Segments of a ground ring. */
export const RING_SEGMENTS = 96;

/** Most sites (trees the effects play on) at once. */
export const MAX_SITES = 16;

/** Drones in the conductor's swarm. */
export const SWARM_DRONES = 40;

/** Olive particles of the fork and the harp. */
export const STREAM_OLIVES = 160;

/** How many sites shake at once while an area tool works (the shake slots are few). */
export const AREA_SHAKES = 5;

/** A tree the effects play on. */
export interface AreaSite {
  readonly id: number;
  readonly x: number;
  /** Ground height at the trunk. */
  readonly y: number;
  readonly z: number;
  /** Height of the crown's middle above the ground, and the crown's radius (metres, scaled). */
  readonly crownY: number;
  readonly crownRadius: number;
}

/**
 * The sites of an area: the first `max` trees of `pool` (nearest to the player first) that have olives and stand
 * inside the area. Pure.
 */
export function areaSites(
  pool: ArrayLike<number>,
  area: Pick<AimArea, 'x' | 'z' | 'radius'>,
  hasOlives: (id: number) => boolean,
  siteOf: (id: number) => AreaSite,
  max: number = MAX_SITES,
): AreaSite[] {
  const sites: AreaSite[] = [];
  const r2 = area.radius * area.radius;
  for (let i = 0; i < pool.length && sites.length < max; i++) {
    const id = pool[i] ?? 0;
    if (id <= 0 || !hasOlives(id)) continue;
    const site = siteOf(id);
    if ((site.x - area.x) ** 2 + (site.z - area.z) ** 2 <= r2) sites.push(site);
  }
  return sites;
}

/**
 * Fills `out` with a flat ring ribbon on the terrain: `segments + 1` pairs of (inner, outer) vertices, `width`
 * across, each `lift` metres above the ground under it. `out` holds `(segments + 1) · 6` floats. Pure.
 */
export function ringRibbon(
  out: Float32Array,
  cx: number,
  cz: number,
  radius: number,
  width: number,
  lift: number,
  heightAt: (x: number, z: number) => number,
  segments: number = RING_SEGMENTS,
): Float32Array {
  const inner = Math.max(radius - width / 2, 0);
  const outer = radius + width / 2;
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const y = heightAt(cx + c * radius, cz + s * radius) + lift;
    out.set([cx + c * inner, y, cz + s * inner, cx + c * outer, y, cz + s * outer], i * 6);
  }
  return out;
}

/** The radius of pulse `k` of `count` at `timeS`, growing from 0 to `maxRadius` once per `periodS`. Pure. */
export function pulseRadius(timeS: number, k: number, count: number, periodS: number, maxRadius: number): number {
  const f = (((timeS / periodS + k / count) % 1) + 1) % 1;
  return f * maxRadius;
}

/** Smoothstep on [0, 1]. */
function smooth(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * (3 - 2 * x);
}

/** Seconds a harp olive spirals up before it flies to the player, and the flight. */
export const SPIRAL_RISE_S = 1.2;
export const SPIRAL_FLIGHT_S = 0.8;

/**
 * A harp olive `t` seconds after it left `origin` (a point in a crown): it spirals up 7 m round a narrowing circle,
 * then flies to `target` (the player's hands). Pure.
 */
export function spiralPosition(origin: Vec3, target: Vec3, t: number, spin: number): Vec3 {
  const rise = Math.min(t / SPIRAL_RISE_S, 1);
  const a = spin + rise * Math.PI * 5;
  const radius = 1.6 * (1 - rise) + 0.3;
  const top = {
    x: origin.x + Math.cos(a) * radius,
    y: origin.y + 7 * smooth(rise),
    z: origin.z + Math.sin(a) * radius,
  };
  if (t <= SPIRAL_RISE_S) return top;
  const f = smooth((t - SPIRAL_RISE_S) / SPIRAL_FLIGHT_S);
  return {
    x: top.x + (target.x - top.x) * f,
    y: top.y + (target.y - top.y) * f + Math.sin(f * Math.PI) * 2,
    z: top.z + (target.z - top.z) * f,
  };
}

/** Seconds a fork olive floats before it fades. */
export const FLOAT_S = 1.6;

/** A fork olive `t` seconds after it let go at `origin`: it floats up and drifts outward, wobbling. Pure. */
export function floatPosition(origin: Vec3, t: number, spin: number): Vec3 {
  const f = Math.min(t / FLOAT_S, 1);
  const drift = 0.8 * f;
  return {
    x: origin.x + Math.cos(spin) * drift + Math.sin(t * 6 + spin) * 0.08,
    y: origin.y + 2.6 * smooth(f),
    z: origin.z + Math.sin(spin) * drift + Math.cos(t * 5 + spin) * 0.08,
  };
}

/** Seconds of one swarm drone's dive: out to its tree, working it, and back to the swarm. */
export const DIVE_S = 2.4;

/**
 * Where swarm drone `i` is at `timeS`: orbiting `centre` (the player) on its own ring, or, with a `target` (a point
 * in a crown) while the baton is in use, diving from its orbit to the target, buzzing there, and flying back. Pure.
 */
export function dronePosition(i: number, timeS: number, centre: Vec3, target: Vec3 | null): Vec3 {
  const speed = 0.9 + (i % 7) * 0.11;
  const a = timeS * speed * (i % 2 === 0 ? 1 : -1) + i * 2.399;
  const radius = 3.5 + (i % 5) * 1.1;
  const orbit = {
    x: centre.x + Math.cos(a) * radius,
    y: centre.y + 2.2 + (i % 4) * 0.7 + Math.sin(timeS * 2 + i) * 0.25,
    z: centre.z + Math.sin(a) * radius,
  };
  if (!target) return orbit;
  const phase = (((timeS + (i * DIVE_S) / 7) % DIVE_S) + DIVE_S) % DIVE_S;
  const out = smooth(phase / (DIVE_S * 0.35));
  const back = smooth((phase - DIVE_S * 0.65) / (DIVE_S * 0.35));
  const f = phase < DIVE_S * 0.65 ? out : 1 - back;
  const buzz = phase > DIVE_S * 0.35 && phase < DIVE_S * 0.65 ? 0.3 : 0;
  return {
    x: orbit.x + (target.x - orbit.x) * f + Math.sin(timeS * 31 + i) * buzz,
    y: orbit.y + (target.y - orbit.y) * f + Math.sin(f * Math.PI) * 2,
    z: orbit.z + (target.z - orbit.z) * f + Math.cos(timeS * 29 + i) * buzz,
  };
}

/** A ghost's place by its tree and its swing at `timeS`: where it stands, which way it faces, its pole's tilt. */
export interface GhostPose {
  readonly x: number;
  readonly z: number;
  /** Rotation around Y so the ghost (facing +Z) faces the trunk. */
  readonly yaw: number;
  /** Lean of the swing, radians around the ghost's X axis. */
  readonly swing: number;
}

/** Ghost `i` at `site`: on the edge of the crown, facing the trunk, beating it out of step with the others. Pure. */
export function ghostPose(i: number, site: AreaSite, timeS: number): GhostPose {
  const a = i * 2.399 + site.id * 0.731;
  const r = Math.max(site.crownRadius * 0.85, 1.5);
  const x = site.x + Math.sin(a) * r;
  const z = site.z + Math.cos(a) * r;
  const beat = 0.5 - 0.5 * Math.cos(timeS * 2.2 * Math.PI * 2 + i * 1.3);
  return { x, z, yaw: a + Math.PI, swing: -0.15 + 0.45 * beat };
}

/** What the effects need each frame. */
export interface AreaEffectsFrame {
  readonly dtS: number;
  /** The equipped tool's model. */
  readonly tool: ToolModel;
  /** The tool's area this frame (`null` for the real tools). */
  readonly area: AimArea | null;
  /** Whether the tool is harvesting this frame. */
  readonly using: boolean;
  /** The player's feet and the camera (the hands are a little below and ahead of it). */
  readonly feet: Vec3;
  readonly eye: Vec3;
  /** The trees to play on (see {@link areaSites}). */
  readonly sites: readonly AreaSite[];
}

/** What the effects read from the world. */
export interface AreaEffectsOptions {
  readonly seed: number;
  /** The shared vertex-coloured material (drones, olives). Owned by the caller. */
  readonly material: Material;
  readonly heightAt: (x: number, z: number) => number;
  /** Shakes a tree (render/tree-shake.ts). */
  readonly shake: (id: number, x: number, z: number, amplitude: number, durationS: number) => void;
  /** Lets an olive fall from a tree, like the beating tools (a few times a second while the sci-fi tools work). */
  readonly drop: (id: number) => void;
}

/** The area effects layer. */
export interface AreaEffects {
  readonly group: Group;
  readonly update: (frame: AreaEffectsFrame) => void;
  /** What is drawn right now, for tests and the debug handle. */
  readonly shown: () => {
    readonly ring: boolean;
    readonly pulses: number;
    readonly beam: boolean;
    readonly olives: number;
    readonly drones: number;
    readonly ghosts: number;
  };
  readonly dispose: () => void;
}

/** One live olive of the fork or the harp. */
interface StreamOlive {
  readonly kind: 'float' | 'spiral';
  readonly origin: Vec3;
  readonly spin: number;
  readonly color: Color;
  age: number;
}

/** An additive, unlit, see-through material for light effects. */
function glowMaterial(color: string, opacity: number, vertexColors = false): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color,
    side: DoubleSide,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexColors,
  });
}

/** A ribbon mesh for a ground ring (its positions are rewritten by {@link ringRibbon}). */
function ribbonMesh(material: Material): Mesh {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array((RING_SEGMENTS + 1) * 6), 3));
  const index: number[] = [];
  for (let i = 0; i < RING_SEGMENTS; i++) {
    const a = i * 2;
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  geometry.setIndex(index);
  const mesh = new Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** The orbital beam: an open cylinder from the ground up into the sky, bright at the foot and fading upwards. */
function beamGeometry(radius: number, height: number): BufferGeometry {
  const geometry = new CylinderGeometry(radius, radius * 0.6, height, 12, 4, true).toNonIndexed();
  geometry.translate(0, height / 2, 0);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i++) {
    const fade = 1 - Math.min(position.getY(i) / height, 1);
    colors.set([fade, fade, fade], i * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/** Creates the area effects. Add `group` to the scene. */
export function createAreaEffects(options: AreaEffectsOptions): AreaEffects {
  const { seed, material, heightAt, shake, drop } = options;
  const rng = mulberry32(seed ^ 0xa4ea);
  const group = new Group();
  group.name = 'area-effects';
  const materials: Material[] = [];
  const geometries: BufferGeometry[] = [];
  const own = <T extends Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // The area ring, and three pulse rings (the fork's sound rings, the uplink's shockwave).
  // The area ring is a marker: drawn over the canopy, so it shows where the area is even under the trees.
  const ringMaterial = own(glowMaterial(SUPPORT_COLORS.glowWarm, 0.3));
  ringMaterial.depthTest = false;
  const ring = ribbonMesh(ringMaterial);
  const pulseMaterials = [0, 1, 2].map(() => own(glowMaterial(SUPPORT_COLORS.glowWarm, 0.5)));
  const pulses = pulseMaterials.map((m) => ribbonMesh(m));
  // The orbital beam: a wide outer glow and a bright core.
  const beamMaterial = own(glowMaterial('#FFFFFF', 0, true));
  const beamOuterGeometry = beamGeometry(7, 900);
  const beamCoreGeometry = beamGeometry(2.2, 900);
  geometries.push(beamOuterGeometry, beamCoreGeometry);
  const beam = new Group();
  const beamOuter = new Mesh(beamOuterGeometry, beamMaterial);
  const beamCore = new Mesh(beamCoreGeometry, beamMaterial);
  beamCore.scale.set(1, 1, 1);
  beam.add(beamOuter, beamCore);
  beam.visible = false;
  for (const m of [beamOuter, beamCore]) m.frustumCulled = false;
  // Olives of the fork and the harp.
  const oliveGeometry = buildOliveGeometry({ detail: 0 });
  geometries.push(oliveGeometry);
  const oliveMesh = new InstancedMesh(oliveGeometry, material, STREAM_OLIVES);
  oliveMesh.name = 'area-olives';
  oliveMesh.frustumCulled = false;
  oliveMesh.count = 0;
  oliveMesh.setColorAt(0, new Color());
  const oliveColors = Object.values(OLIVE_COLORS).map((c) => new Color(c));
  const stream: StreamOlive[] = [];
  // The swarm.
  const droneGeometry = buildDrone(seed + 5);
  geometries.push(droneGeometry);
  const drones = new InstancedMesh(droneGeometry, material, SWARM_DRONES);
  drones.name = 'swarm-drones';
  drones.frustumCulled = false;
  drones.count = 0;
  // The chrono-vara's ghosts.
  const ghostGeometry = buildGhost(seed + 9);
  geometries.push(ghostGeometry);
  const ghostMaterial = own(glowMaterial(SUPPORT_COLORS.glowCyan, 0, true));
  const ghosts = new InstancedMesh(ghostGeometry, ghostMaterial, MAX_SITES);
  ghosts.name = 'chrono-ghosts';
  ghosts.frustumCulled = false;
  ghosts.count = 0;
  ghosts.renderOrder = 2;
  group.add(ring, ...pulses, beam, oliveMesh, drones, ghosts);

  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const position = new Vector3();
  const up = new Vector3(0, 1, 0);
  const xAxis = new Vector3(1, 0, 0);
  const swingRotation = new Quaternion();
  let timeS = 0;
  let intensity = 0;
  let spawnDebt = 0;
  let dropDebt = 0;
  let ringKey = '';

  /** Rewrites a ribbon's positions. */
  const placeRibbon = (mesh: Mesh, cx: number, cz: number, radius: number, width: number, lift: number): void => {
    const attribute = mesh.geometry.getAttribute('position') as BufferAttribute;
    ringRibbon(attribute.array as Float32Array, cx, cz, radius, width, lift, heightAt);
    attribute.needsUpdate = true;
    mesh.geometry.computeBoundingSphere();
  };

  /** A point in a site's crown. */
  const crownPoint = (site: AreaSite): Vec3 => {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * site.crownRadius * 0.8;
    return {
      x: site.x + Math.cos(a) * r,
      y: site.y + site.crownY + randomRange(rng, -0.6, 0.6),
      z: site.z + Math.sin(a) * r,
    };
  };

  const updateStream = (frame: AreaEffectsFrame, kind: StreamOlive['kind'] | null): void => {
    const dt = Math.max(frame.dtS, 0);
    // Spawn while in use: about 40 a second, spread over the sites (or round the aim point for a far harp).
    if (kind && frame.using) {
      spawnDebt += dt * 40;
      while (spawnDebt >= 1 && stream.length < STREAM_OLIVES) {
        spawnDebt -= 1;
        const site = frame.sites[Math.floor(rng() * frame.sites.length)];
        let origin: Vec3 | null = site ? crownPoint(site) : null;
        if (!origin && kind === 'spiral' && frame.area) {
          const a = rng() * Math.PI * 2;
          const r = Math.sqrt(rng()) * Math.min(frame.area.radius, 25);
          const x = frame.area.x + Math.cos(a) * r;
          const z = frame.area.z + Math.sin(a) * r;
          origin = { x, y: heightAt(x, z) + 3, z };
        }
        if (!origin) break;
        stream.push({
          kind,
          origin,
          spin: rng() * Math.PI * 2,
          color: oliveColors[Math.floor(rng() * oliveColors.length)] ?? new Color(),
          age: 0,
        });
      }
      spawnDebt = Math.min(spawnDebt, 1);
    }
    const hands = { x: frame.eye.x, y: frame.eye.y - 0.4, z: frame.eye.z };
    let n = 0;
    for (let i = stream.length - 1; i >= 0; i--) {
      const olive = stream[i];
      if (!olive) continue;
      olive.age += dt;
      const life = olive.kind === 'spiral' ? SPIRAL_RISE_S + SPIRAL_FLIGHT_S : FLOAT_S;
      if (olive.age >= life) {
        stream[i] = stream[stream.length - 1] as StreamOlive;
        stream.pop();
      }
    }
    for (const olive of stream) {
      const p =
        olive.kind === 'spiral'
          ? spiralPosition(olive.origin, hands, olive.age, olive.spin)
          : floatPosition(olive.origin, olive.age, olive.spin);
      const life = olive.kind === 'spiral' ? SPIRAL_RISE_S + SPIRAL_FLIGHT_S : FLOAT_S;
      const s = 1.4 * Math.min(1, (life - olive.age) / 0.3, olive.age / 0.1);
      rotation.setFromAxisAngle(up, olive.age * 4 + olive.spin);
      oliveMesh.setMatrixAt(n, matrix.compose(position.set(p.x, p.y, p.z), rotation, scale.set(s, s, s)));
      oliveMesh.setColorAt(n, olive.color);
      n++;
    }
    oliveMesh.count = n;
    oliveMesh.instanceMatrix.needsUpdate = true;
    if (oliveMesh.instanceColor) oliveMesh.instanceColor.needsUpdate = true;
  };

  const updateDrones = (frame: AreaEffectsFrame, on: boolean): void => {
    if (!on) {
      drones.count = 0;
      return;
    }
    const centre = frame.feet;
    for (let i = 0; i < SWARM_DRONES; i++) {
      const site = frame.using && frame.sites.length > 0 ? frame.sites[i % frame.sites.length] : undefined;
      const target = site
        ? {
            x: site.x + Math.sin(i) * site.crownRadius * 0.5,
            y: site.y + site.crownY,
            z: site.z + Math.cos(i) * site.crownRadius * 0.5,
          }
        : null;
      const p = dronePosition(i, timeS, centre, target);
      rotation.setFromAxisAngle(up, timeS * 3 + i);
      drones.setMatrixAt(i, matrix.compose(position.set(p.x, p.y, p.z), rotation, scale.set(1.6, 1.6, 1.6)));
    }
    drones.count = SWARM_DRONES;
    drones.instanceMatrix.needsUpdate = true;
  };

  const updateGhosts = (frame: AreaEffectsFrame, on: boolean): void => {
    ghostMaterial.opacity = 0.38 * intensity * (0.85 + 0.15 * Math.sin(timeS * 13));
    if (!on || intensity < 0.02) {
      ghosts.count = 0;
      return;
    }
    let n = 0;
    frame.sites.forEach((site, i) => {
      const pose = ghostPose(i, site, timeS);
      rotation.setFromAxisAngle(up, pose.yaw);
      swingRotation.setFromAxisAngle(xAxis, pose.swing);
      rotation.multiply(swingRotation);
      const y = heightAt(pose.x, pose.z);
      ghosts.setMatrixAt(n++, matrix.compose(position.set(pose.x, y, pose.z), rotation, scale.set(1, 1, 1)));
    });
    ghosts.count = n;
    ghosts.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update: (frame) => {
      const dt = Math.max(frame.dtS, 0);
      timeS += dt;
      const fantasy = isFantasyModel(frame.tool) && frame.area !== null;
      intensity += ((frame.using && fantasy ? 1 : 0) - intensity) * (1 - Math.exp(-6 * dt));
      const area = fantasy ? frame.area : null;
      const sci = frame.tool === 'swarm-baton' || frame.tool === 'orbital-uplink' || frame.tool === 'chrono-vara';
      const warm = sci ? SUPPORT_COLORS.glowCyan : SUPPORT_COLORS.glowWarm;

      // The area ring.
      ring.visible = area !== null;
      if (area) {
        ringMaterial.color.set(warm);
        ringMaterial.opacity = 0.35 + 0.4 * intensity;
        const width = Math.max(0.8, area.radius * 0.03);
        const lift = 0.4 + area.radius * 0.004;
        const key = `${area.x.toFixed(1)}:${area.z.toFixed(1)}:${area.radius}`;
        if (key !== ringKey) {
          ringKey = key;
          placeRibbon(ring, area.x, area.z, area.radius, width, lift);
        }
      }

      // Pulses: the fork's sound rings through the canopy, the uplink's shockwave over the ground.
      const pulsing = area !== null && (frame.tool === 'tuning-fork' || frame.tool === 'orbital-uplink');
      pulses.forEach((mesh, k) => {
        mesh.visible = pulsing && intensity > 0.02;
        if (!mesh.visible || !area) return;
        const fork = frame.tool === 'tuning-fork';
        const period = fork ? 0.9 : 1.6;
        const r = Math.max(0.5, pulseRadius(timeS, k, pulses.length, period, area.radius));
        const f = r / area.radius;
        const m = pulseMaterials[k];
        if (m) {
          m.color.set(warm);
          m.opacity = (1 - f) * 0.7 * intensity;
        }
        placeRibbon(mesh, area.x, area.z, r, fork ? 0.6 + f * 0.8 : 3 + f * 12, fork ? 3 : 1.2);
      });

      // The orbital beam on the aim point.
      beam.visible = area !== null && frame.tool === 'orbital-uplink' && intensity > 0.02;
      if (beam.visible && area) {
        beam.position.set(area.x, area.y, area.z);
        beamMaterial.color.set(SUPPORT_COLORS.glowCyan);
        beamMaterial.opacity = 0.55 * intensity;
        const flicker = 1 + Math.sin(timeS * 23) * 0.08;
        beamOuter.scale.set(flicker, 1, flicker);
        beamCore.scale.set(1 / flicker, 1, 1 / flicker);
      }

      // Olive streams, the swarm and the ghosts.
      const streamKind = frame.tool === 'tuning-fork' ? 'float' : frame.tool === 'gravity-harp' ? 'spiral' : null;
      updateStream(frame, area ? streamKind : null);
      updateDrones(frame, frame.tool === 'swarm-baton');
      updateGhosts(frame, area !== null && frame.tool === 'chrono-vara');

      // The trees being worked shake; the sci-fi tools also make a few olives fall.
      if (frame.using && area) {
        const amplitude = TOOL_SHAKE[frame.tool];
        for (const site of frame.sites.slice(0, AREA_SHAKES)) shake(site.id, site.x, site.z, amplitude, 0.15);
        if (sci && frame.sites.length > 0) {
          dropDebt += dt * 14;
          while (dropDebt >= 1) {
            dropDebt -= 1;
            const site = frame.sites[Math.floor(rng() * frame.sites.length)];
            if (site) drop(site.id);
          }
        }
      }
    },
    shown: () => ({
      ring: ring.visible,
      pulses: pulses.filter((p) => p.visible).length,
      beam: beam.visible,
      olives: oliveMesh.count,
      drones: drones.count,
      ghosts: ghosts.count,
    }),
    dispose: () => {
      group.removeFromParent();
      for (const mesh of [ring, ...pulses]) mesh.geometry.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      oliveMesh.dispose();
      drones.dispose();
      ghosts.dispose();
    },
  };
}
