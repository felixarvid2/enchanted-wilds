import * as THREE from 'three';
import type { Physics } from '../world/Physics';
import { damp, clamp, angleDiff } from '../core/noise';

/** Third-person orbit camera with obstruction handling, smoothing and screen shake. */
export class CameraRig {
  yaw = Math.PI;
  pitch = 0.32;
  distance = 6.5;
  private currentDist = 6.5;
  private focus = new THREE.Vector3();
  private shakeAmt = 0;
  private shakeT = 0;
  /** Optional world point to keep framed (lock-on target). */
  lockTarget: THREE.Vector3 | null = null;
  private tmp = new THREE.Vector3();
  private dir = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera, private physics: Physics) {}

  snapTo(target: THREE.Vector3, yaw: number): void {
    this.yaw = yaw;
    this.focus.copy(target);
    this.focus.y += 1.6;
    this.update(0, target, 0, 0, true);
  }

  shake(amount: number): void {
    this.shakeAmt = Math.min(1.2, Math.max(this.shakeAmt, amount));
  }

  /** Forward direction on the XZ plane (where W moves the player). */
  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  update(dt: number, target: THREE.Vector3, lookDX: number, lookDY: number, snap = false): void {
    const sens = 0.0025;
    this.yaw -= lookDX * sens;
    this.pitch = clamp(this.pitch + lookDY * sens, -0.35, 1.15);

    if (this.lockTarget) {
      const dx = this.lockTarget.x - target.x;
      const dz = this.lockTarget.z - target.z;
      const want = Math.atan2(-dx, -dz);
      this.yaw += angleDiff(this.yaw, want) * damp(6, dt);
      this.pitch += (0.3 - this.pitch) * damp(3, dt);
    }

    const goal = this.tmp.set(target.x, target.y + 1.6, target.z);
    if (snap) this.focus.copy(goal);
    else {
      this.focus.x += (goal.x - this.focus.x) * damp(14, dt);
      this.focus.z += (goal.z - this.focus.z) * damp(14, dt);
      this.focus.y += (goal.y - this.focus.y) * damp(8, dt);
    }

    // Direction from focus towards camera
    this.dir.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch));
    const hit = this.physics.raycast(this.focus, this.dir, this.distance);
    const wanted = Math.max(1.2, hit - 0.3);
    // Pull in fast, ease out slowly.
    if (wanted < this.currentDist || snap) this.currentDist = wanted;
    else this.currentDist += (wanted - this.currentDist) * damp(3, dt);

    this.camera.position.copy(this.focus).addScaledVector(this.dir, this.currentDist);
    // Keep camera above terrain
    const ground = this.physics.terrainHeight(this.camera.position.x, this.camera.position.z) + 0.4;
    if (this.camera.position.y < ground) this.camera.position.y = ground;

    // Shoulder offset to the right
    const right = this.tmp.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.camera.position.addScaledVector(right, 0.45);
    const look = new THREE.Vector3().copy(this.focus).addScaledVector(right, 0.45);

    if (this.shakeAmt > 0.001) {
      this.shakeT += dt * 40;
      const s = this.shakeAmt * 0.25;
      this.camera.position.x += Math.sin(this.shakeT * 1.3) * s;
      this.camera.position.y += Math.sin(this.shakeT * 1.7 + 1) * s;
      this.shakeAmt *= Math.exp(-dt * 9);
    }
    this.camera.lookAt(look);
  }
}
