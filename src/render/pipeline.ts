/**
 * The pneumatic olive pipeline's inlets on screen (C10, `world/pipeline.ts`): one instanced mesh of funnels on
 * pipes, beside the owned outposts from Zone 3 outward, shown once the pipeline is bought.
 */
import { Group, InstancedMesh, Matrix4, type Material } from 'three';
import { buildPipelineInlet } from '../assets/buildings.ts';

/** The pipeline layer. */
export interface PipelineInlets {
  readonly group: Group;
  /** Shows an inlet at every point (none hides them all). */
  readonly setInlets: (points: readonly { readonly x: number; readonly z: number }[]) => void;
  /** Inlets shown right now. */
  readonly count: () => number;
  readonly dispose: () => void;
}

/** Creates the inlets with the shared vertex-coloured material (owned by the caller). Add `group` to the scene. */
export function createPipelineInlets(
  seed: number,
  material: Material,
  heightAt: (x: number, z: number) => number,
  capacity: number,
): PipelineInlets {
  const group = new Group();
  group.name = 'pipeline-inlets';
  const { geometry } = buildPipelineInlet(seed);
  const size = Math.max(1, capacity);
  const mesh = new InstancedMesh(geometry, material, size);
  mesh.name = 'pipeline-inlets';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.count = 0;
  group.add(mesh);
  const matrix = new Matrix4();
  return {
    group,
    setInlets: (points) => {
      const n = Math.min(points.length, size);
      for (let i = 0; i < n; i++) {
        const p = points[i];
        if (p) mesh.setMatrixAt(i, matrix.makeTranslation(p.x, heightAt(p.x, p.z), p.z));
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (n > 0) mesh.computeBoundingSphere();
    },
    count: () => mesh.count,
    dispose: () => {
      group.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}
