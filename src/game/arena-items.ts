import type { Point } from './ballistics';
import type { LimitedWeapon } from './content';

export const SUPPLY_INTERVAL = 3;
export const REPAIR_HP = 35;
export const MINE_TRIGGER = 26;

export type Supply = Point & ({ kind: 'repair' } | { kind: 'ammo'; weapon: LimitedWeapon });
export type Mine = Point & { armsAt: number };
