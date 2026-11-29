import * as THREE from 'three';

/** Handle returned by {@link createPlaceholderScene}. */
export interface PlaceholderScene {
  /** Advances the animation and renders one frame. */
  render: (timeMs: number) => void;
  /** Updates the renderer and camera to the canvas' current size. */
  resize: () => void;
  /** Releases GPU resources. */
  dispose: () => void;
}

/**
 * Phase 0 placeholder: a slowly rotating low-poly olive with a leaf, used to prove that the three.js
 * pipeline works. It is replaced by the real world in Phase 2.
 */
export function createPlaceholderScene(canvas: HTMLCanvasElement): PlaceholderScene {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f4c9a0');
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  camera.position.set(0, 0.4, 4);

  scene.add(new THREE.HemisphereLight('#7fa6d9', '#b9814f', 1.2));
  const sun = new THREE.DirectionalLight('#fff1d6', 2.2);
  sun.position.set(3, 4, 2);
  scene.add(sun);

  const olive = new THREE.Group();
  const fruitGeometry = new THREE.IcosahedronGeometry(1, 1);
  fruitGeometry.scale(0.8, 1, 0.8);
  const fruitMaterial = new THREE.MeshStandardMaterial({ color: '#3b2a3f', flatShading: true, roughness: 0.6 });
  olive.add(new THREE.Mesh(fruitGeometry, fruitMaterial));

  const leafGeometry = new THREE.OctahedronGeometry(0.5, 0);
  leafGeometry.scale(0.35, 0.06, 1.3);
  const leafMaterial = new THREE.MeshStandardMaterial({ color: '#5f7a3a', flatShading: true });
  const leaf = new THREE.Mesh(leafGeometry, leafMaterial);
  leaf.position.set(0.35, 1.05, 0);
  leaf.rotation.set(0.3, 0.6, 0.5);
  olive.add(leaf);
  scene.add(olive);

  const resize = (): void => {
    const { clientWidth: width, clientHeight: height } = canvas;
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  };

  return {
    render(timeMs) {
      olive.rotation.y = timeMs * 0.0005;
      olive.rotation.z = Math.sin(timeMs * 0.0007) * 0.15;
      renderer.render(scene, camera);
    },
    resize,
    dispose() {
      fruitGeometry.dispose();
      fruitMaterial.dispose();
      leafGeometry.dispose();
      leafMaterial.dispose();
      renderer.dispose();
    },
  };
}
