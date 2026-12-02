import * as THREE from 'three';
import { settings, type Quality } from './Settings';
import { bus } from './EventBus';

/** Owns the renderer, scene, camera and the main sun light. */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly clock = new THREE.Clock();
  /** Seconds since start, advanced only while the game is running. */
  time = 0;
  private shadowTarget = new THREE.Vector3();

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.id = 'game-canvas';
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 900);
    this.camera.position.set(0, 5, 10);

    this.scene.background = new THREE.Color('#9fd3ff');
    this.scene.fog = new THREE.Fog('#bfe3ff', 60, 380);

    this.hemi = new THREE.HemisphereLight('#cfe8ff', '#5a7a3a', 1.1);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight('#fff1d6', 2.4);
    this.sun.position.set(60, 120, 40);
    this.sun.castShadow = true;
    const cam = this.sun.shadow.camera;
    cam.left = -70;
    cam.right = 70;
    cam.top = 70;
    cam.bottom = -70;
    cam.near = 1;
    cam.far = 400;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    this.applyQuality(settings.quality);
    bus.on('settings:changed', () => this.applyQuality(settings.quality));

    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  applyQuality(q: Quality): void {
    const dpr = window.devicePixelRatio || 1;
    this.renderer.setPixelRatio(q === 'low' ? Math.min(dpr, 1) : q === 'medium' ? Math.min(dpr, 1.5) : Math.min(dpr, 2));
    this.renderer.shadowMap.enabled = q !== 'low';
    const size = q === 'high' ? 4096 : 2048;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      (this.sun.shadow as any).map = null;
    }
    this.camera.far = q === 'low' ? 600 : 900;
    this.camera.updateProjectionMatrix();
    this.resize();
  }

  /** Keeps the shadow frustum centred on the player. */
  followShadow(target: THREE.Vector3): void {
    this.shadowTarget.copy(target);
    // snap to texel-ish grid to reduce shimmering
    const snap = 2;
    this.shadowTarget.x = Math.round(this.shadowTarget.x / snap) * snap;
    this.shadowTarget.z = Math.round(this.shadowTarget.z / snap) * snap;
    this.sun.target.position.copy(this.shadowTarget);
    this.sun.position.set(this.shadowTarget.x + 60, this.shadowTarget.y + 120, this.shadowTarget.z + 40);
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}

/** Recursively dispose geometries/materials/textures of an object tree. */
export function disposeObject(obj: THREE.Object3D): void {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    if (!mat) return;
    const mats = Array.isArray(mat) ? mat : [mat];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose();
      m.dispose();
    }
  });
}
