import { expect, it } from 'vitest';
import { STEP } from '../src/game/ballistics';
import { Battle } from '../src/game/battle';
import { arenaWithSquads } from '../src/game/content';
import { CITADEL, SKY_ISLANDS } from '../src/game/landscape-arenas';

it.each([SKY_ISLANDS, CITADEL])('places both teams on solid ground in $id', arena => {
  const battle = new Battle('local', arenaWithSquads(arena, 4), () => 0.5);
  const starts = battle.robots.map(({ x, y }) => ({ x, y }));
  for (let tick = 0; tick < 1 / STEP; tick++) battle.step();
  expect(battle.robots.map(({ x, y }) => ({ x, y }))).toEqual(starts);
  expect(starts.every(({ y }) => y < arena.height)).toBe(true);
  expect(new Set(starts.map(({ y }) => y)).size).toBeGreaterThan(3);
});

it('preserves empty space between island layers and restores a blasted ledge', () => {
  const battle = new Battle('local', SKY_ISLANDS, () => 0.5);
  expect(battle.terrain.surface(430)).toBeLessThan(300);
  expect(battle.terrain.surface(430, 375)).toBe(452);
  expect(battle.terrain.solid(430, 390)).toBe(false);
  expect(battle.terrain.solid(430, 600)).toBe(false);
  battle.terrain.carve(430, 290, 40);
  expect(battle.terrain.solid(430, 282)).toBe(false);
  const restored = Battle.resume(battle.checkpoint()!, SKY_ISLANDS, () => 0.5);
  expect(restored.terrain.cells).toEqual(battle.terrain.cells);
});

it('lets a shot travel inside the castle arch and blow through its wall', () => {
  const battle = new Battle('local', CITADEL, () => 0.5);
  expect(battle.terrain.solid(298, 376)).toBe(false);
  expect(battle.terrain.solid(355, 376)).toBe(true);
  expect(battle.fire()).toBe(true);
  Object.assign(battle.projectile!, { x: 298, y: 376, vx: 640, vy: 0 });
  for (let tick = 0; tick < 32 && battle.phase === 'projectile'; tick++) battle.step();
  expect(battle.terrain.craters).toHaveLength(1);
  expect(battle.terrain.solid(355, 376)).toBe(false);
});
