import type { Point } from './ballistics';
import type { LimitedWeapon } from './content';
import type { Terrain } from './terrain';

export const SUPPLY_INTERVAL = 3;
export const REPAIR_HP = 35;
export const MINE_TRIGGER = 26;

export type Supply = Point & ({ kind: 'repair' } | { kind: 'ammo'; weapon: LimitedWeapon });
export type Mine = Point & { armsAt: number };

export function toasterImpacts(point: Point, terrain: Terrain): Point[] {
  return [-57, 0, 57].flatMap(offset => {
    const x = point.x + offset;
    if (x < 0 || x >= terrain.arena.width) return [];
    return [{ x, y: offset === 0 ? point.y : terrain.surface(x, point.y - 24) - 8 }];
  });
}
