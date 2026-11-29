import { describe, expect, it } from 'vitest';
import {
  boxCollider,
  circleCollider,
  overlapsAny,
  pushOutOfCollider,
  resolveCollisions,
  transformCollider,
} from './collision.ts';

describe('pushOutOfCollider (circle)', () => {
  it('returns null without overlap', () => {
    expect(pushOutOfCollider({ x: 2, z: 0 }, 0.5, circleCollider(0, 0, 1))).toBeNull();
  });

  it('pushes the player to exactly touching distance', () => {
    const p = pushOutOfCollider({ x: 1, z: 0 }, 0.5, circleCollider(0, 0, 1));
    expect(p?.x).toBeCloseTo(1.5);
    expect(p?.z).toBeCloseTo(0);
  });

  it('handles a player exactly at the centre', () => {
    const p = pushOutOfCollider({ x: 0, z: 0 }, 0.5, circleCollider(0, 0, 1));
    expect(p).toEqual({ x: 0, z: 1.5 });
  });
});

describe('pushOutOfCollider (box)', () => {
  const box = boxCollider(0, 0, 4, 2);

  it('returns null away from the box', () => {
    expect(pushOutOfCollider({ x: 0, z: 2 }, 0.5, box)).toBeNull();
  });

  it('pushes out of a face', () => {
    const p = pushOutOfCollider({ x: 0.3, z: 1.2 }, 0.5, box);
    expect(p?.x).toBeCloseTo(0.3);
    expect(p?.z).toBeCloseTo(1.5);
  });

  it('pushes out of a corner diagonally', () => {
    const p = pushOutOfCollider({ x: 2.2, z: 1.2 }, 0.5, box);
    expect(p).not.toBeNull();
    const dist = Math.hypot((p?.x ?? 0) - 2, (p?.z ?? 0) - 1);
    expect(dist).toBeCloseTo(0.5);
  });

  it('leaves through the nearest face when the centre is inside', () => {
    const p = pushOutOfCollider({ x: 1.9, z: 0 }, 0.5, box);
    expect(p?.x).toBeCloseTo(2.5);
    expect(p?.z).toBeCloseTo(0);
  });

  it('respects rotation', () => {
    const rotated = boxCollider(0, 0, 4, 2, Math.PI / 2); // now 2 wide along X, 4 deep along Z
    expect(pushOutOfCollider({ x: 0, z: 1.8 }, 0.1, rotated)).not.toBeNull();
    expect(pushOutOfCollider({ x: 1.8, z: 0 }, 0.1, rotated)).toBeNull();
  });
});

describe('transformCollider', () => {
  it('rotates local +Z like three.js', () => {
    const moved = transformCollider(circleCollider(0, 1, 0.2), 10, 5, Math.PI / 2);
    expect(moved.x).toBeCloseTo(11);
    expect(moved.z).toBeCloseTo(5);
  });

  it('adds the angle to boxes', () => {
    const moved = transformCollider(boxCollider(0, 0, 1, 1, 0.1), 0, 0, 0.2);
    expect(moved.kind === 'box' && moved.angle).toBeCloseTo(0.3);
  });
});

describe('resolveCollisions', () => {
  it('settles in a corner between two boxes', () => {
    const walls = [boxCollider(0, -1, 10, 2), boxCollider(-1, 0, 2, 10)];
    const p = resolveCollisions({ x: 0.2, z: 0.2 }, 0.5, walls);
    expect(overlapsAny(p, 0.5 - 1e-6, walls)).toBe(false);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.z).toBeCloseTo(0.5);
  });

  it('returns the input when free', () => {
    const point = { x: 5, z: 5 };
    expect(resolveCollisions(point, 0.5, [circleCollider(0, 0, 1)])).toBe(point);
  });
});
