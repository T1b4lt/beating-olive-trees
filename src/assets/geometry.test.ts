import { BoxGeometry, Color } from 'three';
import { describe, expect, it } from 'vitest';
import {
  flipWinding,
  hasInvalidPositions,
  jitterVertices,
  mergeParts,
  paintFaces,
  part,
  segment,
  triangleCount,
} from './geometry.ts';

describe('part', () => {
  it('is non-indexed with only position, normal and color', () => {
    const p = part(new BoxGeometry(1, 1, 1), '#ff0000', { position: [0, 2, 0] });
    expect(p.index).toBeNull();
    expect(Object.keys(p.attributes).sort()).toEqual(['color', 'normal', 'position']);
    expect(triangleCount(p)).toBe(12);
    p.computeBoundingBox();
    expect(p.boundingBox?.min.y).toBeCloseTo(1.5);
  });
});

describe('mergeParts', () => {
  it('adds up triangles', () => {
    const merged = mergeParts([part(new BoxGeometry(), '#fff'), part(new BoxGeometry(), '#000')]);
    expect(triangleCount(merged)).toBe(24);
  });

  it('rejects an empty list and incompatible parts', () => {
    expect(() => mergeParts([])).toThrow();
    const withUv = new BoxGeometry().toNonIndexed();
    const original = console.error;
    console.error = () => undefined;
    try {
      expect(() => mergeParts([part(new BoxGeometry(), '#fff'), withUv])).toThrow();
    } finally {
      console.error = original;
    }
  });
});

describe('jitterVertices', () => {
  it('moves shared vertices together (no cracks) and stays finite', () => {
    const p = jitterVertices(part(new BoxGeometry(1, 1, 1), '#fff'), 0.1, 3);
    expect(hasInvalidPositions(p)).toBe(false);
    // Every original corner appears in 3+ triangles; after jitter there must still be exactly 8 distinct corners.
    const positions = p.getAttribute('position');
    const distinct = new Set<string>();
    for (let i = 0; i < positions.count; i++) {
      distinct.add([positions.getX(i), positions.getY(i), positions.getZ(i)].map((v) => v.toFixed(5)).join(','));
    }
    expect(distinct.size).toBe(8);
  });
});

describe('paintFaces and flipWinding', () => {
  it('paints one colour per triangle and flips winding', () => {
    const p = part(new BoxGeometry(), '#fff');
    paintFaces(p, (face) => new Color(face % 2, 0, 0));
    const colors = p.getAttribute('color');
    expect(colors.getX(0)).toBe(0);
    expect(colors.getX(3)).toBe(1);
    const before = p.getAttribute('normal').getX(0);
    flipWinding(p);
    expect(p.getAttribute('normal').getX(0)).toBeCloseTo(-before);
  });
});

describe('segment', () => {
  it('runs from one point to the other, whatever the direction', () => {
    const geometry = segment([1, 0, 0], [1, 2, -2], 0.1, 0.1, 6, '#ffffff');
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    expect(box?.min.y).toBeCloseTo(-0.07, 1);
    expect(box?.max.y).toBeCloseTo(2.07, 1);
    expect(box?.min.z).toBeCloseTo(-2.07, 1);
    expect(box?.min.x).toBeCloseTo(0.9, 1);
    expect(hasInvalidPositions(geometry)).toBe(false);
  });
});
