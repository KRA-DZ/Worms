import { WEAPONS, type Direction, type WeaponId } from './content';
import type { Terrain } from './terrain';

export const STEP = 1 / 120;
export const ROBOT_HEIGHT = 45;
const GRAVITY = 460;

export interface Point { x: number; y: number }
export interface Target extends Point { id: number; hp: number }
export interface Aim { angle: number; power: number; direction: Direction; fuse?: number }

export interface Shot extends Point {
  vx: number;
  vy: number;
  weapon: WeaponId;
  shooter: number;
  age: number;
  bounced: boolean;
  fuse?: number;
}

export type ShotResult = 'flying' | 'bounce' | 'impact' | 'miss';

export function airTarget(width: number, power: number): number {
  return 16 + (width - 32) * (power - 10) / 90;
}

export function airPower(width: number, x: number): number {
  return 10 + 90 * (x - 16) / (width - 32);
}

export function launch(robot: Target, aim: Aim, weapon: WeaponId, width: number): Shot {
  const angle = aim.angle * Math.PI / 180;
  const speed = WEAPONS[weapon].speed * (0.25 + 0.75 * aim.power / 100);
  return {
    x: weapon === 'air' ? airTarget(width, aim.power) : robot.x + aim.direction * (10 + 24 * Math.cos(angle)),
    y: weapon === 'air' ? -32 : robot.y - 24 - 24 * Math.sin(angle),
    vx: weapon === 'air' ? 0 : Math.cos(angle) * speed * aim.direction,
    vy: weapon === 'air' ? WEAPONS.air.speed : -Math.sin(angle) * speed,
    age: 0,
    bounced: false,
    fuse: weapon === 'slag' ? aim.fuse : undefined,
    weapon,
    shooter: robot.id,
  };
}

export function advanceShot(shot: Shot, terrain: Terrain, robots: readonly Target[], wind: number): ShotResult {
  const weapon = WEAPONS[shot.weapon];
  const fuse = shot.fuse ?? weapon.fuse;
  shot.age += STEP;
  shot.vx += wind * weapon.wind * STEP;
  shot.vy += GRAVITY * weapon.gravity * STEP;
  const startX = shot.x;
  const startY = shot.y;
  const slices = Math.max(1, Math.ceil(Math.hypot(shot.vx, shot.vy) * STEP / 2.5));

  for (let index = 1; index <= slices; index++) {
    const time = STEP * index / slices;
    shot.x = startX + shot.vx * time;
    shot.y = startY + shot.vy * time;
    if (shot.x < -72 || shot.x > terrain.arena.width + 72 || shot.y > terrain.arena.height + 28) return 'miss';

    for (const robot of robots) {
      if (robot.hp <= 0 || (robot.id === shot.shooter && shot.age < 0.25)) continue;
      if (Math.abs(shot.x - robot.x) < 15 && shot.y > robot.y - ROBOT_HEIGHT && shot.y < robot.y) return 'impact';
    }

    if (terrain.solid(shot.x, shot.y)) {
      if (weapon.bounce && !shot.bounced && shot.age < fuse) {
        shot.x -= shot.vx * STEP / slices;
        shot.y -= shot.vy * STEP / slices;
        shot.vx *= 0.60;
        shot.vy = -Math.max(100, Math.abs(shot.vy) * 0.52);
        shot.bounced = true;
        return 'bounce';
      }
      return 'impact';
    }
  }

  return shot.age >= fuse ? (shot.weapon === 'slag' ? 'impact' : 'miss') : 'flying';
}

export function predict(
  shot: Shot, terrain: Terrain, robots: readonly Target[], wind: number, trail?: Point[], ticks = Infinity,
): ShotResult {
  for (let tick = 0; tick < ticks; tick++) {
    const result = advanceShot(shot, terrain, robots, wind);
    if (trail && tick % 5 === 0) trail.push({ x: shot.x, y: shot.y });
    if (result === 'impact' || result === 'miss') return result;
  }
  return 'flying';
}

export function damageAt(point: Point, robot: Target, weapon: WeaponId): number {
  const spec = WEAPONS[weapon];
  const distance = Math.hypot(robot.x - point.x, robot.y - ROBOT_HEIGHT / 2 - point.y);
  return Math.round(spec.damage * Math.max(0, 1 - distance / spec.radius));
}
