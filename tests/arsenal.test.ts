import { expect, it } from 'vitest';
import { blastPoints } from '../src/game/arena-items';
import { advanceShot, launch, predict } from '../src/game/ballistics';
import { Battle } from '../src/game/battle';
import { WEAPONS } from '../src/game/content';

it('keeps the prism beam straight in wind and limits its range by power', () => {
  const battle = new Battle('local');
  const origin = { ...battle.active, y: 120 };
  const full = launch(origin, { angle: 0, power: 100, direction: 1 }, 'prism', battle.arena.width);
  const low = launch(origin, { angle: 0, power: 10, direction: 1 }, 'prism', battle.arena.width);
  const height = full.y;
  expect(predict(full, battle.terrain, [], 46)).toBe('miss');
  expect(predict(low, battle.terrain, [], -46)).toBe('miss');
  expect(full.y).toBe(height);
  expect(low.y).toBe(height);
  expect(full.x - low.x).toBeGreaterThan(300);
});

it('runs the scarab along the ground until it reaches another robot', () => {
  const battle = new Battle('local');
  const shot = launch(battle.active, { angle: 75, power: 100, direction: 1 }, 'scarab', battle.arena.width);
  const target = { id: 8, x: 228, y: battle.terrain.surface(228), hp: 100 };
  expect(predict(shot, battle.terrain, [target], 0)).toBe('impact');
  expect(shot.x).toBeGreaterThan(200);
  expect(shot.y).toBeCloseTo(battle.terrain.surface(shot.x) - 9);
  expect(shot.age).toBeLessThan(WEAPONS.scarab.fuse);
});

it('uses the cryosphere timer and bounces more than once', () => {
  const battle = new Battle('local');
  const shot = launch(battle.active, { angle: 10, power: 35, direction: 1, fuse: 3 }, 'frost', battle.arena.width);
  Object.assign(shot, { x: 165, y: battle.terrain.surface(165) - 8, vx: 4, vy: 450 });
  let bounces = 0;
  let result;
  do {
    result = advanceShot(shot, battle.terrain, [], 0);
    if (result === 'bounce') bounces++;
  } while (result === 'flying' || result === 'bounce');
  expect(bounces).toBeGreaterThan(1);
  expect(result).toBe('impact');
  expect(shot.age).toBeCloseTo(3, 1);
});

it('spreads fireworks laterally and lets an obelisk carve several depths in battle', () => {
  const battle = new Battle('local');
  const x = 550;
  const y = battle.terrain.surface(x);
  expect(blastPoints('cluster', { x, y }, battle.terrain).map(point => point.x)).toEqual([456, 550, 644]);
  battle.select('stamp');
  expect(battle.fire()).toBe(true);
  Object.assign(battle.projectile!, { x, y: y - 2, vx: 0, vy: 400 });
  battle.step();
  expect(battle.terrain.craters.map(crater => Math.round(crater[1] - battle.terrain.craters[0][1]))).toEqual([0, 45, 90]);
  expect(battle.terrain.solid(x, y + 100)).toBe(false);
});
