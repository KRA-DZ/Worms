import type { Point } from './ballistics';
import type { LimitedWeapon, WeaponId } from './content';
import type { Terrain } from './terrain';

export const MIN_SUPPLY_INTERVAL = 2;
export const MAX_SUPPLY_INTERVAL = 3;
export const REPAIR_HP = 35;
export const MINE_TRIGGER = 45;
export const MINE_FUSE = 1.8;

export type Supply = Point & { dropX?: number; descent?: number } & ({ kind: 'repair' } | { kind: 'ammo'; weapon: LimitedWeapon });
export type Mine = Point & { armsAt: number; fuse?: number };

export function blastPoints(weapon: WeaponId, point: Point, terrain: Terrain): Point[] {
  if (weapon === 'stamp') return [0, 45, 90]
    .map(offset => ({ x: point.x, y: point.y + offset }))
    .filter(({ y }) => y < terrain.arena.height);
  if (weapon !== 'cluster' && weapon !== 'toaster') return [point];
  const spread = weapon === 'cluster' ? 94 : 57;
  const dropHeight = weapon === 'cluster' ? 95 : 24;
  return [-spread, 0, spread].flatMap(offset => {
    const x = point.x + offset;
    if (x < 0 || x >= terrain.arena.width) return [];
    return [{ x, y: offset === 0 ? point.y : terrain.surface(x, point.y - dropHeight) - 8 }];
  });
}
