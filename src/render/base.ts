/**
 * Builds the base courtyard (docs/GAME_DESIGN.md § 6): the cortijo, hopper, shop, silo and props merged into one
 * static mesh, the shop's chalkboard sign and Grandpa's Tree. Also returns every collider in world space for the
 * controller. The grove's trees, Zone 1 included, come from the world layout (`trees.ts`).
 */
import {
  CanvasTexture,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
  type BufferGeometry,
  type Material,
  type Texture,
} from 'three';
import {
  buildBench,
  buildCortijo,
  buildHopper,
  buildLeaningVara,
  buildBottlingStand,
  buildOilMill,
  buildOliveExchange,
  buildPot,
  buildShop,
  buildSilo,
  buildSleepingDog,
  buildWasher,
  buildWeighbridge,
  buildWell,
  type BuildingAsset,
} from '../assets/buildings.ts';
import { mergeParts } from '../assets/geometry.ts';
import { SUPPORT_COLORS } from '../assets/palette.ts';
import { buildOliveTree } from '../assets/tree.ts';
import { circleCollider, containsPoint, transformCollider, type Collider } from '../core/collision.ts';
import type { Blocker } from '../world/spatial.ts';
import { deriveSeed } from '../core/rng.ts';
import {
  BASE_BUILDINGS,
  BASE_PROPS,
  GRANDPAS_TREE,
  UPGRADE_BUILDINGS,
  type Placement,
  type PropPlacement,
} from './base-layout.ts';

/** The buildings that appear with upgrades (see `UPGRADE_BUILDINGS`). */
export type UpgradeBuilding = keyof typeof UPGRADE_BUILDINGS;

/** Which upgrade buildings stand right now. */
export type UpgradeBuildings = Readonly<Record<UpgradeBuilding, boolean>>;

/** Options for {@link createBase}. */
export interface BaseOptions {
  readonly seed: number;
  /** Shared flat-shaded, vertex-coloured material. Owned by the caller. */
  readonly material: Material;
  /** Ground height, for trees outside the flat courtyard. */
  readonly heightAt: (x: number, z: number) => number;
  /** Chalkboard texture for the shop sign; `null` leaves the board blank (tests, no DOM). */
  readonly signTexture: Texture | null;
}

/** The harvestable tree of the base: Grandpa's Tree (zone 0). */
export interface BaseTree {
  /** Zone of the tree (0). */
  readonly zone: number;
  /** Trunk position at ground level, in world space. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Rotation around Y and the uniform scale applied to `geometry`. */
  readonly angle: number;
  readonly scale: number;
  /** The tree's geometry in local space (shared between trees of the same variant; owned by the base). */
  readonly geometry: BufferGeometry;
  /** World-space height, canopy radius, lowest leaves and trunk radius (after `scale`): the aiming shape. */
  readonly height: number;
  readonly canopyRadius: number;
  readonly canopyBottom: number;
  readonly trunkRadius: number;
  /** A seed for anything per tree (olive slots, ripeness mix). */
  readonly seed: number;
}

/** The built base. */
export interface Base {
  readonly group: Group;
  /**
   * Every collider, in world space. The array is kept up to date in place when upgrade buildings appear, so a
   * reference to it stays valid.
   */
  readonly colliders: readonly Collider[];
  /**
   * The colliders of the buildings with their height: they block the aim (props are low and do not). Updated in
   * place, like `colliders`.
   */
  readonly blockers: readonly Blocker[];
  /** Shows or hides the upgrade buildings (washer, weighbridge, oil mill, bottling stand, exchange) and their colliders. */
  readonly setUpgrades: (shown: UpgradeBuildings) => void;
  /** The upgrade buildings standing right now. */
  readonly upgrades: () => UpgradeBuildings;
  /** Grandpa's Tree. */
  readonly grandpa: BaseTree;
  readonly dispose: () => void;
}

const PROP_BUILDERS: Readonly<Record<PropPlacement['kind'], (seed: number) => BuildingAsset>> = {
  bench: buildBench,
  well: buildWell,
  dog: buildSleepingDog,
  pot: buildPot,
  vara: buildLeaningVara,
};

/**
 * Rotates and moves a local-space asset to its placement (mutates its geometry). Its world colliders go to
 * `colliders`, and also to `blockers` when given (buildings), each standing as tall as the geometry above it.
 */
function place(asset: BuildingAsset, at: Placement, colliders: Collider[], blockers?: Blocker[]): BufferGeometry {
  asset.geometry.rotateY(at.angle);
  asset.geometry.translate(at.x, 0, at.z);
  for (const c of asset.colliders) {
    const world = transformCollider(c, at.x, at.z, at.angle);
    colliders.push(world);
    if (blockers) blockers.push({ collider: world, bottom: 0, top: topInside(asset.geometry, world) });
  }
  return asset.geometry;
}

/** The highest vertex of `geometry` above a collider's footprint (0 when none is). */
function topInside(geometry: BufferGeometry, collider: Collider): number {
  const position = geometry.getAttribute('position');
  let top = 0;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i);
    if (y > top && containsPoint(collider, { x: position.getX(i), z: position.getZ(i) })) top = y;
  }
  return top;
}

/** Builds the base and returns its scene graph and colliders. */
export function createBase(options: BaseOptions): Base {
  const { seed, material } = options;
  const group = new Group();
  group.name = 'base';
  const colliders: Collider[] = [];
  const blockers: Blocker[] = [];
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];

  // Static buildings and props: one merged mesh.
  const statics: BufferGeometry[] = [
    place(buildCortijo(deriveSeed(seed, 'cortijo')), BASE_BUILDINGS.cortijo, colliders, blockers),
    place(buildHopper(deriveSeed(seed, 'hopper')), BASE_BUILDINGS.hopper, colliders, blockers),
    place(buildSilo(deriveSeed(seed, 'silo')), BASE_BUILDINGS.silo, colliders, blockers),
  ];
  const shop = buildShop(deriveSeed(seed, 'shop'));
  statics.push(place(shop, BASE_BUILDINGS.shop, colliders, blockers));
  BASE_PROPS.forEach((prop, i) => {
    statics.push(place(PROP_BUILDERS[prop.kind](deriveSeed(seed, `prop-${i}`)), prop, colliders));
  });
  const staticGeometry = mergeParts(statics);
  geometries.push(staticGeometry);
  const staticMesh = new Mesh(staticGeometry, material);
  staticMesh.name = 'base-static';
  staticMesh.castShadow = true;
  staticMesh.receiveShadow = true;
  group.add(staticMesh);

  // The chalkboard face (its own material for the canvas texture).
  const signGeometry = shop.signGeometry;
  signGeometry.rotateY(BASE_BUILDINGS.shop.angle);
  signGeometry.translate(BASE_BUILDINGS.shop.x, 0, BASE_BUILDINGS.shop.z);
  geometries.push(signGeometry);
  const signMaterial = new MeshStandardMaterial({
    color: options.signTexture ? 0xffffff : SUPPORT_COLORS.slate,
    map: options.signTexture,
    roughness: 0.95,
  });
  materials.push(signMaterial);
  const sign = new Mesh(signGeometry, signMaterial);
  sign.name = 'shop-sign';
  sign.receiveShadow = true;
  group.add(sign);

  // Grandpa's Tree.
  const grandpaSeed = deriveSeed(seed, 'grandpas-tree');
  const grandpa = buildOliveTree(grandpaSeed, { scale: GRANDPAS_TREE.scale });
  geometries.push(grandpa.geometry);
  const grandpaMesh = new Mesh(grandpa.geometry, material);
  grandpaMesh.name = 'grandpas-tree';
  grandpaMesh.position.set(GRANDPAS_TREE.x, 0, GRANDPAS_TREE.z);
  grandpaMesh.rotation.y = GRANDPAS_TREE.angle;
  grandpaMesh.castShadow = true;
  grandpaMesh.receiveShadow = true;
  group.add(grandpaMesh);
  colliders.push(circleCollider(GRANDPAS_TREE.x, GRANDPAS_TREE.z, grandpa.trunkRadius * 1.2));
  const grandpaTree: BaseTree = {
    zone: 0,
    x: GRANDPAS_TREE.x,
    y: 0,
    z: GRANDPAS_TREE.z,
    angle: GRANDPAS_TREE.angle,
    scale: 1, // the geometry is already built at Grandpa's scale
    geometry: grandpa.geometry,
    height: grandpa.height,
    canopyRadius: grandpa.canopyRadius,
    canopyBottom: grandpa.canopyBottom,
    trunkRadius: grandpa.trunkRadius,
    seed: grandpaSeed,
  };

  // Upgrade buildings: one mesh each, hidden until bought; their colliders join the lists when shown.
  const staticColliders = colliders.length;
  const staticBlockers = blockers.length;
  const upgradeBuilders: Readonly<Record<UpgradeBuilding, (seed: number) => BuildingAsset>> = {
    washer: buildWasher,
    weighbridge: buildWeighbridge,
    mill: buildOilMill,
    bottling: buildBottlingStand,
    exchange: buildOliveExchange,
  };
  const upgradeParts = (Object.keys(upgradeBuilders) as UpgradeBuilding[]).map((name) => {
    const ownColliders: Collider[] = [];
    const ownBlockers: Blocker[] = [];
    const geometry = place(
      upgradeBuilders[name](deriveSeed(seed, `upgrade-${name}`)),
      UPGRADE_BUILDINGS[name],
      ownColliders,
      ownBlockers,
    );
    geometries.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.name = `base-${name}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = false;
    group.add(mesh);
    return { name, mesh, colliders: ownColliders, blockers: ownBlockers };
  });
  let shownUpgrades: UpgradeBuildings = {
    washer: false,
    weighbridge: false,
    mill: false,
    bottling: false,
    exchange: false,
  };
  const setUpgrades = (shown: UpgradeBuildings): void => {
    if (upgradeParts.every((p) => shown[p.name] === shownUpgrades[p.name])) return;
    shownUpgrades = { ...shown };
    colliders.length = staticColliders;
    blockers.length = staticBlockers;
    for (const p of upgradeParts) {
      p.mesh.visible = shown[p.name];
      if (!shown[p.name]) continue;
      colliders.push(...p.colliders);
      blockers.push(...p.blockers);
    }
  };

  return {
    group,
    colliders,
    blockers,
    grandpa: grandpaTree,
    setUpgrades,
    upgrades: () => shownUpgrades,
    dispose: () => {
      group.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

/**
 * Draws the shop's chalkboard sign (`text`, the shop's name in the game language) on a canvas texture. Needs the DOM,
 * so it lives here rather than in the asset builders. `aspect` is width / height of the board. Call
 * {@link drawChalkboard} again to change the text (for example when the language changes).
 */
export function createChalkboardTexture(aspect: number, text: string, doc: Document = document): CanvasTexture {
  const canvas = doc.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round(1024 / aspect);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  drawChalkboard(texture, text);
  return texture;
}

/** Redraws the chalkboard texture made by {@link createChalkboardTexture} with a new `text`. */
export function drawChalkboard(texture: CanvasTexture, text: string): void {
  const canvas = texture.image;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const { width: w, height: h } = canvas;
    ctx.fillStyle = SUPPORT_COLORS.slate;
    ctx.fillRect(0, 0, w, h);
    // Faint chalk smudges.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let i = 0; i < 6; i++) ctx.fillRect((i * w) / 6 + 10, h * 0.15, w / 8, h * 0.7);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#F2EEE4';
    ctx.font = `italic 600 ${Math.round(h * 0.42)}px Georgia, 'Times New Roman', serif`;
    ctx.fillText(text, w / 2, h * 0.52, w * 0.86);
    // Two little olives as a flourish.
    ctx.fillStyle = '#7E8F2F';
    ctx.beginPath();
    ctx.ellipse(w * 0.04, h * 0.5, h * 0.07, h * 0.1, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6E3B4E';
    ctx.beginPath();
    ctx.ellipse(w * 0.96, h * 0.5, h * 0.07, h * 0.1, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  texture.needsUpdate = true;
}
