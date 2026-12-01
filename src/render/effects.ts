/**
 * Olive particles (docs/GAME_DESIGN.md § 7.1 and § 6): representative olives popping off a tree, picked olives
 * flying to the player, and the pour of the carried load into the hopper. One pooled InstancedMesh draws them all.
 *
 * The motion is plain ballistics, `p(t) = p₀ + v·t − ½·g·t²`, with pure helpers ({@link launchVelocity},
 * {@link particlePosition}, {@link particleScale}) so they are unit-tested.
 */
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from 'three';
import { buildOliveGeometry, OLIVE_COLORS } from '../assets/olive.ts';
import { mulberry32, randomRange } from '../core/rng.ts';
import type { Vec3 } from '../world/spatial.ts';

/** What a particle is doing; it sets the scale envelope. */
export type ParticleKind = 'pop' | 'pick' | 'pour' | 'fall';

/** Most particles alive at once; extra requests are dropped. */
export const MAX_PARTICLES = 256;

/** Gravity used by the particles, in m/s² (a little stronger than real so the motion reads as snappy). */
export const PARTICLE_GRAVITY = 12;

/** How thick the stream of olives off the worked trees is: particles per tree per harvest, and per frame. */
export interface StreamDensity {
  readonly perTree: number;
  readonly perFrame: number;
}

/**
 * The olive stream for tool index `toolIndex` (Phase 10 juice): the hands pick a few olives at a time, and every
 * better tool pours a thicker stream, up to a steady rain from the shakers. Capped so the 256-particle pool always
 * has room for the pops and the pours.
 */
export function streamDensity(toolIndex: number): StreamDensity {
  const tier = Math.min(Math.max(Math.floor(toolIndex), 0), 9);
  return { perTree: 1 + Math.floor(tier / 3), perFrame: 3 + tier };
}

/** One particle. Times are in seconds. */
export interface Particle {
  readonly kind: ParticleKind;
  readonly start: Vec3;
  readonly velocity: Vec3;
  /** Downward acceleration. */
  readonly gravity: number;
  /** Seconds before it appears. */
  readonly delay: number;
  /** Seconds it lives after appearing. */
  readonly life: number;
  readonly color: Color;
  /** Seconds since it was spawned (including the delay). */
  age: number;
}

/** The launch velocity that carries a particle from `from` to `to` in `timeS` seconds under `gravity`. */
export function launchVelocity(from: Vec3, to: Vec3, timeS: number, gravity: number): Vec3 {
  const t = Math.max(timeS, 1e-3);
  return {
    x: (to.x - from.x) / t,
    y: (to.y - from.y) / t + 0.5 * gravity * t,
    z: (to.z - from.z) / t,
  };
}

/** Where a particle is `t` seconds after it appeared. */
export function particlePosition(start: Vec3, velocity: Vec3, gravity: number, t: number): Vec3 {
  return {
    x: start.x + velocity.x * t,
    y: start.y + velocity.y * t - 0.5 * gravity * t * t,
    z: start.z + velocity.z * t,
  };
}

/**
 * Size multiplier over a particle's life, in [0, 1.4]: a pop swells briefly and shrinks away at the end, a picked
 * olive shrinks as it reaches the basket, and a poured olive keeps its size until it drops into the hopper.
 */
export function particleScale(kind: ParticleKind, t: number, life: number): number {
  if (!(life > 0) || t < 0 || t > life) return 0;
  const f = t / life;
  switch (kind) {
    case 'pop':
      if (f < 0.15) return 1 + 0.4 * Math.sin((f / 0.15) * Math.PI);
      return f > 0.7 ? Math.max(0, 1 - (f - 0.7) / 0.3) : 1;
    case 'pick':
      return f > 0.6 ? Math.max(0, 1 - (f - 0.6) / 0.4) * 0.9 + 0.1 : 1;
    case 'pour':
    case 'fall':
      return f > 0.9 ? Math.max(0, 1 - (f - 0.9) / 0.1) : 1;
  }
}

/**
 * Seconds for a particle thrown up at `vy` m/s to fall `drop` metres under `gravity` (the positive root of
 * `drop + vy·t − g·t²/2 = 0`).
 */
export function fallTime(drop: number, vy: number, gravity: number): number {
  return (vy + Math.sqrt(vy * vy + 2 * gravity * Math.max(drop, 0))) / gravity;
}

/** The particle layer. */
export interface Effects {
  readonly mesh: InstancedMesh;
  /** A representative olive popping off a tree at `position`, jumping out along `normal` and falling. */
  readonly pop: (position: Vec3, normal: Vec3, color: Color) => void;
  /** An olive flying from the tree (`from`) to the player (`to`). */
  readonly pick: (from: Vec3, to: Vec3, color: Color) => void;
  /**
   * An olive beaten off a tree at `from`, falling with a little sideways drift onto the ground (or the nets) at
   * height `groundY`.
   */
  readonly fall: (from: Vec3, groundY: number, color: Color) => void;
  /** A stream of `count` olives poured from `from` into the hopper mouth `to`, with a little spread. */
  readonly pour: (from: Vec3, to: Vec3, count: number) => void;
  /** Number of live particles. */
  readonly active: () => number;
  /** Advances every particle and rewrites the instances. */
  readonly update: (dtS: number) => void;
  readonly dispose: () => void;
}

/** Creates the particle pool with the shared vertex-coloured material (owned by the caller). */
export function createEffects(material: Material, seed: number): Effects {
  const geometry = buildOliveGeometry({ detail: 0 });
  const mesh = new InstancedMesh(geometry, material, MAX_PARTICLES);
  mesh.name = 'olive-particles';
  mesh.frustumCulled = false; // particles move every frame; their bounds are not worth recomputing
  mesh.castShadow = false;
  mesh.count = 0;
  mesh.setColorAt(0, new Color());
  const rng = mulberry32(seed);
  const particles: Particle[] = [];
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const axis = new Vector3();
  const scale = new Vector3();
  const position = new Vector3();
  const pourColors = [OLIVE_COLORS.ripe, OLIVE_COLORS.veraison, OLIVE_COLORS.green].map((c) => new Color(c));

  const spawn = (particle: Omit<Particle, 'age'>): void => {
    if (particles.length >= MAX_PARTICLES) return;
    particles.push({ ...particle, age: 0 });
  };

  return {
    mesh,
    pop: (start, normal, color) => {
      spawn({
        kind: 'pop',
        start,
        velocity: { x: normal.x * 1.4, y: 1.6 + Math.max(normal.y, 0), z: normal.z * 1.4 },
        gravity: PARTICLE_GRAVITY,
        delay: 0,
        life: 0.9,
        color,
      });
    },
    pick: (from, to, color) => {
      const time = 0.35;
      spawn({
        kind: 'pick',
        start: from,
        velocity: launchVelocity(from, to, time, 6),
        gravity: 6,
        delay: 0,
        life: time,
        color,
      });
    },
    fall: (from, groundY, color) => {
      const drop = Math.max(from.y - groundY, 0.05);
      const vy = randomRange(rng, 0, 0.8);
      spawn({
        kind: 'fall',
        start: from,
        velocity: { x: randomRange(rng, -0.6, 0.6), y: vy, z: randomRange(rng, -0.6, 0.6) },
        gravity: PARTICLE_GRAVITY,
        delay: randomRange(rng, 0, 0.12),
        life: fallTime(drop, vy, PARTICLE_GRAVITY),
        color,
      });
    },
    pour: (from, to, count) => {
      const time = 0.55;
      for (let i = 0; i < count; i++) {
        const target = { x: to.x + randomRange(rng, -0.5, 0.5), y: to.y - 0.2, z: to.z + randomRange(rng, -0.5, 0.5) };
        const start = {
          x: from.x + randomRange(rng, -0.08, 0.08),
          y: from.y,
          z: from.z + randomRange(rng, -0.08, 0.08),
        };
        spawn({
          kind: 'pour',
          start,
          velocity: launchVelocity(start, target, time, PARTICLE_GRAVITY),
          gravity: PARTICLE_GRAVITY,
          delay: (i / Math.max(count, 1)) * 0.8,
          life: time,
          color: pourColors[Math.floor(rng() * pourColors.length)] ?? new Color(),
        });
      }
    },
    active: () => particles.length,
    update: (dtS) => {
      let n = 0;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        if (!p) continue;
        p.age += Math.max(dtS, 0);
        if (p.age - p.delay > p.life) {
          particles[i] = particles[particles.length - 1] as Particle;
          particles.pop();
        }
      }
      for (const p of particles) {
        const t = p.age - p.delay;
        if (t < 0) continue;
        const at = particlePosition(p.start, p.velocity, p.gravity, t);
        const s = particleScale(p.kind, t, p.life);
        axis.set(p.velocity.x, 0, p.velocity.z);
        rotation.setFromAxisAngle(axis.lengthSq() > 1e-6 ? axis.normalize() : axis.set(1, 0, 0), t * 9);
        matrix.compose(position.set(at.x, at.y, at.z), rotation, scale.set(s, s, s));
        mesh.setMatrixAt(n, matrix);
        mesh.setColorAt(n, p.color);
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose: () => {
      particles.length = 0;
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}
