import Phaser from 'phaser';
import type { Battle } from './battle';
import type { Point } from './ballistics';

const clamp = Phaser.Math.Clamp;

export class BattleCamera {
  private center: Point = { x: 0, y: 0 };
  private manual: Point | null = null;
  private impact: Point | null = null;
  private damage: readonly Point[] = [];
  private turn = 0;
  private magnification = 1;

  reset(battle: Battle): void {
    this.center = { x: battle.arena.width / 2, y: battle.arena.height / 2 };
    this.manual = this.impact = null;
    this.damage = [];
    this.magnification = 1;
    this.turn = battle.turn;
  }

  pan(dx: number, dy: number, zoom: number): void {
    this.manual = { x: this.center.x - dx / zoom, y: this.center.y - dy / zoom };
    this.center = { ...this.manual };
  }

  zoom(delta: number): void {
    this.magnification = clamp(this.magnification * Math.exp(-clamp(delta, -200, 200) * .002), .12, 2.8);
  }

  explode(at: Point): void { this.impact = at; }

  showDamage(points: readonly Point[]): void { this.damage = points; }

  updateAttract(cam: Phaser.Cameras.Scene2D.Camera, battle: Battle, dt: number): void {
    const { width, height } = battle.arena;
    const zoom = Math.max(cam.width / width, cam.height / height * .77);
    const halfWidth = Math.min(width / 2, cam.width / zoom / 2);
    const action = battle.projectile ?? battle.active;
    const target = clamp(width * .29 + action.x * .42, halfWidth, width - halfWidth);
    this.center.x = Phaser.Math.Linear(this.center.x, target, 1 - Math.exp(-1.5 * dt));
    cam.setZoom(zoom).centerOn(this.center.x, height - cam.height / zoom / 2 + 5);
  }

  update(cam: Phaser.Cameras.Scene2D.Camera, battle: Battle, playing: boolean, dt: number): void {
    const { width, height } = battle.arena;
    const retreating = battle.retreat > 0 && (battle.moveDirection !== 0 || Math.abs(battle.active.vy) > 5);
    if (battle.turn !== this.turn || (battle.projectile && !retreating)) {
      this.manual = this.impact = null;
      this.damage = [];
      this.turn = battle.turn;
    }
    if (battle.phase === 'aim' && (battle.moveDirection || battle.active.vy)) this.manual = null;
    const overview = Math.max(cam.width / width, cam.height / height);
    const focus = Math.max(overview * 1.32, Math.min(cam.width / 930, cam.height / 525));
    if (this.damage.length) {
      const xs = this.damage.map(point => point.x);
      const ys = this.damage.map(point => point.y - 32);
      const left = Math.min(...xs), right = Math.max(...xs);
      const top = Math.min(...ys), bottom = Math.max(...ys);
      this.center = { x: (left + right) / 2, y: (top + bottom) / 2 };
      cam.setZoom(Math.min(focus, cam.width / (right - left + 180), cam.height / (bottom - top + 190)));
      cam.centerOn(this.center.x, this.center.y);
      return;
    }
    const minZoom = Math.min(cam.width / width, cam.height / height);
    const zoom = playing ? Math.max(minZoom, focus * this.magnification *
      (battle.projectile ? .88 : this.impact ? .68 : 1)) : overview;
    const blend = 1 - Math.exp(-6 * dt);
    cam.setZoom(dt ? Phaser.Math.Linear(cam.zoom, zoom, blend) : overview);
    const target = !playing ? { x: width / 2, y: height / 2 } : this.manual ?? (retreating ? null : battle.projectile ?? this.impact) ??
      { x: battle.active.x + battle.active.facing * 38, y: battle.active.y - 65 };
    const halfW = Math.min(width / 2, cam.width / cam.zoom / 2);
    const halfH = Math.min(height / 2, cam.height / cam.zoom / 2);
    const top = battle.projectile ? Math.min(halfH, battle.projectile.y) : halfH;
    this.center.x = clamp(Phaser.Math.Linear(this.center.x, target.x, blend), halfW, width - halfW);
    this.center.y = clamp(Phaser.Math.Linear(this.center.y, target.y, blend), top, height - halfH);
    cam.centerOn(this.center.x, this.center.y);
    if (this.manual) this.manual = { ...this.center };
  }
}
