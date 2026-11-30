import { describe, expect, it } from 'vitest';
import { outpostBeacon } from './beacons.ts';
import type { Outpost } from './layout.ts';
import { PIPELINE_INLET_OFFSET_M, pipelineInlet, pipelineInlets } from './pipeline.ts';

const outposts: Outpost[] = [
  { zone: 3, dir: 'N', x: 0, z: -230 },
  { zone: 3, dir: 'E', x: 230, z: 0 },
  { zone: 4, dir: 'N', x: 0, z: -970 },
  { zone: 5, dir: 'S', x: 0, z: 2_900 },
];

describe('pipelineInlet', () => {
  it('stands beside the outpost, on the side opposite its beacon pad', () => {
    for (const o of outposts) {
      const inlet = pipelineInlet(o);
      const pad = outpostBeacon(o);
      expect(Math.hypot(inlet.x - o.x, inlet.z - o.z)).toBeCloseTo(PIPELINE_INLET_OFFSET_M);
      expect(Math.hypot(inlet.x - pad.x, inlet.z - pad.z)).toBeCloseTo(PIPELINE_INLET_OFFSET_M * 2);
      // On the ring: as far from the base as the outpost (to a few centimetres).
      expect(Math.hypot(inlet.x, inlet.z)).toBeCloseTo(Math.hypot(o.x, o.z), 1);
    }
  });
});

describe('pipelineInlets', () => {
  it('puts an inlet at every owned outpost from the pipeline zone outward', () => {
    expect(pipelineInlets(outposts, 2, 3)).toEqual([]);
    expect(pipelineInlets(outposts, 3, 3)).toHaveLength(2);
    expect(pipelineInlets(outposts, 6, 3)).toHaveLength(4);
    expect(pipelineInlets(outposts, 6, 4)).toHaveLength(2);
  });
});
