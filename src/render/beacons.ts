/**
 * Blink beacon pads on screen (M7, `world/beacons.ts`): a stone pad with four lamp posts at the base and beside every
 * owned outpost, and a soft, pulsing column of light above each so the pads read from afar. Two instanced meshes.
 */
import {
  AdditiveBlending,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type BufferGeometry,
  type Material,
} from 'three';
import { PALETTE, SUPPORT_COLORS } from '../assets/palette.ts';
import { buildBeaconPad } from '../assets/walls.ts';
import type { BeaconSite } from '../world/beacons.ts';

/** Height of the light column, metres. */
const COLUMN_HEIGHT_M = 14;

/** The beacons layer. */
export interface Beacons {
  readonly group: Group;
  /** Shows a pad at every site (none hides them all). */
  readonly setSites: (sites: readonly BeaconSite[]) => void;
  /** Pulses the light columns. */
  readonly update: (dtS: number) => void;
  readonly dispose: () => void;
}

/** Creates the beacon pads with the shared vertex-coloured material (owned by the caller). Add `group` to the scene. */
export function createBeacons(
  seed: number,
  material: Material,
  heightAt: (x: number, z: number) => number,
  capacity: number,
): Beacons {
  const group = new Group();
  group.name = 'beacons';
  const padGeometry = buildBeaconPad(seed);
  const columnGeometry: BufferGeometry = new CylinderGeometry(0.5, 0.9, COLUMN_HEIGHT_M, 10, 1, true);
  columnGeometry.translate(0, COLUMN_HEIGHT_M / 2 + 0.2, 0);
  const columnMaterial = new MeshBasicMaterial({
    color: new Color(SUPPORT_COLORS.beaconGlow).lerp(new Color(PALETTE.whitewash), 0.2),
    transparent: true,
    opacity: 0.18,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: true,
  });
  const size = Math.max(1, capacity);
  const pads = new InstancedMesh(padGeometry, material, size);
  pads.name = 'beacon-pads';
  pads.receiveShadow = true;
  pads.count = 0;
  const columns = new InstancedMesh(columnGeometry, columnMaterial, size);
  columns.name = 'beacon-columns';
  columns.count = 0;
  columns.renderOrder = 2;
  group.add(pads, columns);
  const matrix = new Matrix4();
  let timeS = 0;

  return {
    group,
    setSites: (sites) => {
      const n = Math.min(sites.length, size);
      for (let i = 0; i < n; i++) {
        const site = sites[i];
        if (!site) continue;
        matrix.makeTranslation(site.x, heightAt(site.x, site.z), site.z);
        pads.setMatrixAt(i, matrix);
        columns.setMatrixAt(i, matrix);
      }
      pads.count = n;
      columns.count = n;
      pads.instanceMatrix.needsUpdate = true;
      columns.instanceMatrix.needsUpdate = true;
      if (n > 0) {
        pads.computeBoundingSphere();
        columns.computeBoundingSphere();
      }
    },
    update: (dtS) => {
      timeS += dtS;
      columnMaterial.opacity = 0.14 + 0.06 * Math.sin(timeS * 2.2);
    },
    dispose: () => {
      group.removeFromParent();
      pads.dispose();
      columns.dispose();
      padGeometry.dispose();
      columnGeometry.dispose();
      columnMaterial.dispose();
    },
  };
}
