import {
  Matrix4,
  Quaternion,
  RGBADepthPacking,
  ShaderLib,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from 'three';
import { describe, expect, it } from 'vitest';
import {
  chunkLodFor,
  createTreeDepthMaterial,
  createTreeMaterial,
  drawsNear,
  type ChunkLod,
  keepFraction,
  keptCount,
  MID_RADIUS_M,
  NEAR_RADIUS_M,
  THIN_START_M,
  writeTreeMatrix,
} from './trees.ts';
import { createTreeShakes } from './tree-shake.ts';

describe('tree LOD rules', () => {
  it('picks the near LOD, then the mid LOD, then nothing', () => {
    expect(chunkLodFor(0)).toBe('near');
    expect(chunkLodFor(NEAR_RADIUS_M - 1)).toBe('near');
    expect(chunkLodFor(NEAR_RADIUS_M)).toBe('mid');
    expect(chunkLodFor(MID_RADIUS_M - 1)).toBe('mid');
    expect(chunkLodFor(MID_RADIUS_M)).toBeNull();
  });

  it('keeps every mid tree up to the thinning start, then (start / d)²', () => {
    expect(keepFraction(THIN_START_M)).toBe(1);
    expect(keepFraction(THIN_START_M * 2)).toBeCloseTo(0.25);
    expect(keepFraction(MID_RADIUS_M)).toBeCloseTo((THIN_START_M / MID_RADIUS_M) ** 2);
  });

  it('stays within the mid-instance budget of ART_DIRECTION (≤ 40,000) on the densest grid', () => {
    // Expected mid trees around the camera on the 7 m grid: density × ∫ keep(r) · 2πr dr from the near radius.
    const density = 1 / 49;
    let total = 0;
    for (let r = NEAR_RADIUS_M; r < MID_RADIUS_M; r += 1) total += density * keepFraction(r) * 2 * Math.PI * r;
    expect(total).toBeLessThan(40_000);
  });
});

describe('keptCount', () => {
  const keys = new Float32Array([0.05, 0.1, 0.3, 0.31, 0.7, 0.9]);

  it('counts the sorted keys below the kept share within a range', () => {
    expect(keptCount(keys, 0, 6, 1)).toBe(6);
    expect(keptCount(keys, 0, 6, 0.3)).toBe(2);
    expect(keptCount(keys, 2, 6, 0.5)).toBe(2);
    expect(keptCount(keys, 0, 6, 0)).toBe(0);
    expect(keptCount(keys, 3, 3, 0.5)).toBe(0);
  });
});

describe('writeTreeMatrix', () => {
  it('matches Matrix4.compose for a Y rotation, a uniform scale and a translation', () => {
    const out = new Float32Array(32);
    writeTreeMatrix(out, 16, 3, -2, 7, 1.1, 2.5);
    const expected = new Matrix4().compose(
      new Vector3(3, -2, 7),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.1),
      new Vector3(2.5, 2.5, 2.5),
    );
    expected.elements.forEach((v, i) => expect(out[16 + i]).toBeCloseTo(v, 5));
  });
});

describe('drawsNear', () => {
  const lods: readonly ChunkLod[] = ['near', 'mid', null];

  /** Which groups draw a chunk this frame: the near meshes per `drawsNear`, the mid ones as rebuilt or as they were. */
  const drawnBy = (wanted: ChunkLod, drawn: ChunkLod, midRebuilt: boolean): string[] => {
    const groups: string[] = [];
    if (drawsNear(wanted, drawn, midRebuilt)) groups.push('near');
    if (midRebuilt ? wanted === 'mid' : drawn === 'mid') groups.push('mid');
    return groups;
  };

  it('moves a chunk outward without a hole while the mid meshes wait for their rate limit', () => {
    // Was near, now wanted mid, mid not rebuilt yet: it stays in the near meshes.
    expect(drawnBy('mid', 'near', false)).toEqual(['near']);
    // The mid rebuild takes it over in the same frame as the near meshes drop it.
    expect(drawnBy('mid', 'near', true)).toEqual(['mid']);
  });

  it('moves a chunk inward without a double copy while the mid meshes wait for their rate limit', () => {
    // Was mid, now wanted near, mid not rebuilt yet: it stays in the mid meshes only.
    expect(drawnBy('near', 'mid', false)).toEqual(['mid']);
    // The mid rebuild drops it in the same frame as the near meshes take it.
    expect(drawnBy('near', 'mid', true)).toEqual(['near']);
  });

  it('draws every drawn or near chunk with exactly one group, in every case', () => {
    for (const wanted of lods) {
      for (const drawn of lods) {
        for (const midRebuilt of [false, true]) {
          const by = drawnBy(wanted, drawn, midRebuilt);
          expect(by.length).toBeLessThanOrEqual(1);
          // A chunk that was on screen, and is still wanted, never disappears.
          if (drawn !== null && wanted !== null) expect(by).toHaveLength(1);
          // A near chunk is drawn at once, unless the mid meshes still hold it.
          if (wanted === 'near') expect(by).toEqual([drawn === 'mid' && !midRebuilt ? 'mid' : 'near']);
        }
      }
    }
  });

  it('drops chunks beyond the mid radius from the near meshes', () => {
    expect(drawsNear(null, 'near', false)).toBe(false);
    expect(drawsNear(null, 'near', true)).toBe(false);
  });
});

describe('createTreeMaterial', () => {
  it('patches the standard shader with the remaining tint and the shake slots', () => {
    const shakes = createTreeShakes();
    const material = createTreeMaterial(shakes.uniforms);
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    expect(shader.vertexShader).toContain('uniform vec4 treeShakes[');
    expect(shader.vertexShader).toContain('treeRemaining');
    expect(shader.vertexShader).toContain('treeSway');
    expect(shader.uniforms.treeShakes).toBe(shakes.uniforms.treeShakes);
    material.dispose();
  });

  it('tints the Zone 5 ring deeper, by the trunk position', () => {
    const material = createTreeMaterial(undefined, { overloadRing: [1_577, 4_253] });
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    expect(shader.vertexShader).toContain('treeOverload');
    const ring = (shader.uniforms as Record<string, { value: { x: number; y: number } }>).treeOverloadRing;
    expect(ring?.value.x).toBe(1_577);
    expect(ring?.value.y).toBe(4_253);
    material.dispose();
  });
});

describe('createTreeDepthMaterial', () => {
  it('patches the depth shader with the same sway and shared shake uniforms, so the shadows sway', () => {
    const shakes = createTreeShakes();
    const material = createTreeDepthMaterial(shakes.uniforms);
    expect(material.depthPacking).toBe(RGBADepthPacking);
    const shader = {
      uniforms: {},
      vertexShader: ShaderLib.depth.vertexShader,
      fragmentShader: ShaderLib.depth.fragmentShader,
    } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    expect(shader.vertexShader).toContain('uniform vec4 treeShakes[');
    expect(shader.vertexShader).toContain('treeSway');
    expect(shader.vertexShader).not.toContain('treeRemaining');
    expect(shader.uniforms.treeShakes).toBe(shakes.uniforms.treeShakes);
    expect(shader.uniforms.treeTime).toBe(shakes.uniforms.treeTime);
    material.dispose();
  });
});
