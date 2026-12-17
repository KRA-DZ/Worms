import { acceptsFuse, targetsFromAbove, WEAPONS, type Direction, type WeaponId } from './content';
import type { Terrain } from './terrain';

export const STEP = 1 / 120;
export const ROBOT_HEIGHT = 45;
export const JETPACK_FUEL = 5;

export function jetpackVelocity(vx: number, vy: number, input: Point): Point {
  const scale = 185 / Math.max(1, Math.hypot(input.x, input.y));
  const blend = Math.min(1, 9 * STEP);
  return { x: vx + (input.x * scale - vx) * blend, y: vy + (input.y * scale - vy) * blend };
}
const GRAVITY = 460;

export interface Point { x: number; y: number }
export interface Target extends Point { id: number; hp: number; team?: number }
export interface Aim { angle: number; power: number; direction: Direction; target?: Point; fuse?: number }

export interface Shot extends Point {
  vx: number;
  vy: number;
  weapon: WeaponId;
  shooter: number; arcDirection?: Direction; target?: Point;
  age: number;
  bounced: boolean;
  pulses?: number;
  fuse?: number;
}

export type ShotResult = 'flying' | 'bounce' | 'impact' | 'miss';

export function airTarget(width: number, power: number): number {
  return 16 + (width - 32) * (power - 10) / 90;
}

export function airPower(width: number, x: number): number {
  return 10 + 90 * (x - 16) / (width - 32);
}

export function directFire(weapon: WeaponId): boolean {
  return ['bolt','prism','flame','drill','bat','prod'].includes(weapon);
}

export function launch(robot: Target, aim: Aim, weapon: WeaponId, width: number): Shot {
  const angle = aim.angle * Math.PI / 180;
  const overhead = targetsFromAbove(weapon);
  const crawler = weapon === 'scarab';
  const speed = WEAPONS[weapon].speed * (weapon === 'bolt' || weapon === 'flame' ? 1 : 0.25 + 0.75 * aim.power / 100);
  return {
    x: overhead ? airTarget(width, aim.power) : robot.x + aim.direction * (crawler || weapon === 'prism' ? 8 : 10 + 24 * Math.cos(angle)),
    y: overhead ? -32 : robot.y - (crawler ? 9 : 24 + 24 * Math.sin(angle)),
    vx: overhead ? 0 : (crawler ? 1 : Math.cos(angle)) * speed * aim.direction,
    vy: overhead ? WEAPONS[weapon].speed : crawler ? 0 : -Math.sin(angle) * speed,
    age: 0,
    bounced: false, pulses: weapon === 'flame' ? 3 : undefined,
    fuse: acceptsFuse(weapon) ? aim.fuse : undefined,
    weapon,
    arcDirection: weapon === 'boomerang' ? -aim.direction as Direction : undefined,
    shooter: robot.id, target: weapon === 'homing' ? aim.target : undefined,
  };
}

export function advanceShot(shot: Shot, terrain: Terrain, robots: readonly Target[], wind: number, hitObject?: (point: Point) => boolean): ShotResult {
  const weapon = WEAPONS[shot.weapon];
  const timedGrenade = shot.weapon === 'slag' || shot.weapon === 'cluster';
  const fuse = shot.fuse ?? weapon.fuse;
  shot.age += STEP;
  if (shot.weapon === 'scarab') {
    const owner = robots.find(unit => unit.id === shot.shooter);
    const enemy = robots.filter(unit => unit.hp > 0 && unit.id !== shot.shooter && unit.team !== owner?.team)
      .sort((a,b) => Math.hypot(a.x-shot.x,a.y-shot.y)-Math.hypot(b.x-shot.x,b.y-shot.y))[0];
    if (enemy) shot.vx = (Math.sign(enemy.x-shot.x) || 1) * Math.max(100, Math.abs(shot.vx));
    const result = advanceScarab(shot, terrain, robots);
    return hitObject?.(shot) ? 'impact' : result;
  }
  if ((timedGrenade || shot.weapon === 'frost') && shot.age + 1e-9 >= fuse) return 'impact';
  if ((shot.weapon === 'homing' && shot.target && shot.age > .12) || shot.weapon === 'boomerang') {
    const speed = Math.hypot(shot.vx, shot.vy);
    const heading = Math.atan2(shot.vy, shot.vx);
    let turn = STEP * Math.PI * 1.15;
    if (shot.weapon === 'homing' && shot.target) {
      const dx = shot.target.x-shot.x, dy = shot.target.y-shot.y;
      if (Math.hypot(dx,dy) < 9) return 'impact';
      const difference = Math.atan2(dy,dx)-heading;
      turn = Math.max(-turn,Math.min(turn,Math.atan2(Math.sin(difference),Math.cos(difference))));
    } else turn *= shot.arcDirection ?? -1;
    shot.vx = speed*Math.cos(heading+turn);
    shot.vy = speed*Math.sin(heading+turn);
  }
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

    if (hitObject?.(shot)) return 'impact';

    for (const robot of timedGrenade ? [] : robots) {
      if (robot.hp <= 0 || (robot.id === shot.shooter && shot.age < 0.25)) continue;
      if (Math.abs(shot.x - robot.x) < 15 && shot.y > robot.y - ROBOT_HEIGHT && shot.y < robot.y) return 'impact';
    }

    if (terrain.solid(shot.x, shot.y)) {
      if (timedGrenade) {
        const previousX = shot.x - shot.vx * STEP / slices;
        const previousY = shot.y - shot.vy * STEP / slices;
        const wall = terrain.solid(shot.x, previousY);
        shot.x = previousX;
        shot.y = previousY;
        shot.vx *= wall ? -.58 : .76;
        shot.vy *= wall ? .76 : -.58;
        const audible = Math.hypot(shot.vx,shot.vy) > 24;
        return audible ? 'bounce' : 'flying';
      }
      if (shot.weapon === 'frost') {
        shot.x -= shot.vx * STEP / slices;
        shot.y -= shot.vy * STEP / slices;
        shot.vx *= 0.48;
        shot.vy = -Math.abs(shot.vy) * 0.38;
        return Math.abs(shot.vy) > 40 ? 'bounce' : 'flying';
      }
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

  return shot.age >= fuse ? (shot.weapon === 'slag' || shot.weapon === 'flame' ? 'impact' : 'miss') : 'flying';
}

function advanceScarab(shot: Shot, terrain: Terrain, robots: readonly Target[]): ShotResult {
  const x = shot.x + shot.vx * STEP;
  if (x < 0 || x >= terrain.arena.width || shot.y > terrain.arena.height + 28) return 'miss';

  const feet = shot.y + 9;
  const floor = terrain.surface(x, feet - 7);
  const grounded = terrain.solid(shot.x, feet + 1);
  if (terrain.solid(x, shot.y - 5)) return 'impact';
  shot.x = x;
  if (grounded && Math.abs(floor - feet) <= 7) {
    shot.y = floor - 9;
    shot.vy = 0;
  } else {
    shot.vy += GRAVITY * STEP;
    shot.y = Math.min(floor - 9, shot.y + shot.vy * STEP);
    if (shot.y === floor - 9) shot.vy = 0;
    if (floor === terrain.arena.height && shot.y >= floor - 9) return 'miss';
  }

  return shot.age >= WEAPONS.scarab.fuse || robots.some(robot =>
    robot.id !== shot.shooter && robot.hp > 0 && Math.abs(robot.x - x) <= 18 &&
    shot.y >= robot.y - ROBOT_HEIGHT && shot.y <= robot.y
  ) ? 'impact' : 'flying';
}

export function predict(
  shot: Shot, terrain: Terrain, robots: readonly Target[], wind: number, trail?: Point[], ticks = Infinity,
  hitObject?: (point: Point) => boolean,
): ShotResult {
  for (let tick = 0; tick < ticks; tick++) {
    const result = advanceShot(shot, terrain, robots, wind, hitObject);
    if (trail && tick % 5 === 0) trail.push({ x: shot.x, y: shot.y });
    if (result === 'impact' || result === 'miss') return result;
  }
  return 'flying';
}

export function damageAt(point: Point, robot: Target, weapon: WeaponId, scale = 1): number {
  const spec = WEAPONS[weapon];
  const distance = Math.hypot(robot.x - point.x, robot.y - ROBOT_HEIGHT / 2 - point.y);
  return Math.round(spec.damage * Math.max(0, scale - distance / spec.radius));
}
