// Camera: an "orbit" around a point (default) or "fly", a free first-person camera (WASD + mouse) for levels.
import { lookAt } from './mat4';

export type CameraMode = 'orbit' | 'fly';

export class OrbitCamera {
  yaw = Math.PI;
  pitch = 0.15;
  dist = 3;
  target: number[] = [0, 1, 0];
  mode: CameraMode = 'orbit';
  /** Fly speed, scene units per second. */
  speed = 5;

  constructor() { this.reset(); }
  reset(): void { this.yaw = Math.PI; this.pitch = 0.15; this.dist = 3; this.target = [0, 1, 0]; }
  /** Direction from the target to the eye (unit). */
  private back(): number[] { const cp = Math.cos(this.pitch); return [cp * Math.sin(this.yaw), Math.sin(this.pitch), cp * Math.cos(this.yaw)]; }
  eye(): number[] { const b = this.back(); return [this.target[0]! + this.dist * b[0]!, this.target[1]! + this.dist * b[1]!, this.target[2]! + this.dist * b[2]!]; }
  view(): Float32Array { return lookAt(this.eye(), this.target, [0, 1, 0]); }
  /** Orbit: rotate around the target. Fly: turn the head in place (the eye does not move). */
  rotate(dx: number, dy: number): void {
    if (this.mode === 'fly') {
      const e = this.eye();
      this.yaw -= dx * 0.005;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch + dy * 0.005)); // mouse down: look down
      const b = this.back();
      this.target = [e[0]! - this.dist * b[0]!, e[1]! - this.dist * b[1]!, e[2]! - this.dist * b[2]!];
      return;
    }
    this.yaw -= dx * 0.01;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dy * 0.01));
  }
  /** Orbit: zoom. Fly: the wheel changes the speed. */
  zoom(f: number): void {
    if (this.mode === 'fly') { this.speed = Math.max(0.05, Math.min(1e4, this.speed / f)); return; }
    this.dist = Math.max(0.01, this.dist * f);
  }
  pan(dx: number, dy: number): void {
    const e = this.eye(), f = [this.target[0]! - e[0]!, this.target[1]! - e[1]!, this.target[2]! - e[2]!], l = Math.hypot(...f);
    for (let i = 0; i < 3; i++) f[i] /= l;
    // right = f × up(0,1,0)
    let r = [-f[2]!, 0, f[0]!];
    const rl = Math.hypot(...r) || 1;
    r = r.map((v) => v / rl);
    const u = [r[1]! * f[2]! - r[2]! * f[1]!, r[2]! * f[0]! - r[0]! * f[2]!, r[0]! * f[1]! - r[1]! * f[0]!];
    const k = this.mode === 'fly' ? this.speed * 0.004 : this.dist * 0.0015;
    for (let i = 0; i < 3; i++) this.target[i] += (-r[i]! * dx + u[i]! * dy) * k;
  }
  /**
   * Fly: move by (forward, right, up) × speed × dt. "Forward" is where the camera looks (with pitch),
   * "right" is horizontal, "up" is along the world Y axis.
   */
  move(fwd: number, right: number, up: number, dt: number): void {
    const b = this.back(), k = this.speed * dt;
    const f = [-b[0]!, -b[1]!, -b[2]!], r = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)];
    for (let i = 0; i < 3; i++) this.target[i] += (f[i]! * fwd + r[i]! * right) * k;
    this.target[1] += up * k;
  }
  /** Switch mode without moving the eye: in fly mode the target is half a metre in front of the eye. */
  setMode(mode: CameraMode, sceneRadius = 10): void {
    if (mode === this.mode) return;
    const e = this.eye();
    if (mode === 'fly') {
      this.dist = 0.5;
      this.speed = Math.max(0.5, Math.min(50, sceneRadius / 20));
    } else this.dist = Math.max(1, sceneRadius * 0.5);
    const b = this.back();
    this.target = [e[0]! - this.dist * b[0]!, e[1]! - this.dist * b[1]!, e[2]! - this.dist * b[2]!];
    this.mode = mode;
  }
}
