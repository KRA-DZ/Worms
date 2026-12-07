import { expect, it } from 'vitest';
import { Battle } from '../src/game/battle';
import { MATCH_KEY, MatchSlot } from '../src/game/battle-save';
import { SHIPYARD } from '../src/game/content';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

it('restores a shot in flight, damage, ammunition and the exact destroyed terrain', () => {
  const storage = memoryStorage();
  const original = new Battle('ai', SHIPYARD, () => 0.5, 'hard');
  original.terrain.carve(544, 350, 47);
  original.robots[3].hp = 71;
  original.select('slag');
  original.setAim({ angle: 45, power: 80 });
  original.fire();
  for (let tick = 0; tick < 40; tick++) original.step();
  expect(original.phase).toBe('projectile');
  expect(new MatchSlot(storage).save(original)).toBe('written');

  const restored = new MatchSlot(storage).read(() => 0.5)!;
  expect(restored.checkpoint()).toEqual(original.checkpoint());
  expect(restored.terrain.cells).toEqual(original.terrain.cells);
  expect(restored.ammo[0]).toEqual(original.ammo[0]);
  expect(restored.ammo[0].slag).toBe(1);

  for (let tick = 0; tick < 800; tick++) {
    original.step();
    restored.step();
  }
  expect(restored.activeId).toBe(2);
  expect(restored.checkpoint()).toEqual(original.checkpoint());
  expect(restored.terrain.cells).toEqual(original.terrain.cells);
});

it('keeps new field items and supply ammunition, and reads saves from the previous release', () => {
  const storage = memoryStorage();
  const battle = new Battle('local', SHIPYARD);
  const checkpoint = battle.checkpoint()!;
  storage.setItem(MATCH_KEY, JSON.stringify({
    ...checkpoint,
    ammo: [{ slag: 2, hammer: 0 }, { slag: 1, hammer: 1 }],
    mines: undefined,
    supplies: undefined,
  }));
  const slot = new MatchSlot(storage);
  const restored = slot.read()!;
  expect(restored.ammo[0]).toEqual({ bolt: Infinity, slag: 2, hammer: 0, magnet: 1, mine: 1, air: 1, toaster: 1, cluster: 2, frost: 1, scarab: 1, prism: 1, stamp: 1, bat: 3, drill: 3, jetpack: 2, homing: 2, boomerang: 2, flame: 2, teleport: 2, rope: 2, prod: Infinity });
  expect(restored.mines).toEqual([]);
  restored.mines.push({ x: 490, y: 352, armsAt: 2 });
  restored.supplies.push({ x: 410, y: 123, kind: 'ammo', weapon: 'air' });
  restored.ammo[1].air = 2;
  expect(slot.save(restored)).toBe('written');
  expect(slot.read()?.checkpoint()).toEqual(restored.checkpoint());
});

it('rejects broken and unsupported checkpoints without blocking a new battle', () => {
  const storage = memoryStorage();
  const original = new Battle('local');
  const slot = new MatchSlot(storage);
  storage.setItem(MATCH_KEY, '{');
  expect(slot.read()).toBeNull();
  storage.setItem(MATCH_KEY, JSON.stringify({ ...original.checkpoint(), activeId: 99 }));
  expect(slot.read()).toBeNull();
  storage.setItem(MATCH_KEY, JSON.stringify({ ...original.checkpoint(), version: 2 }));
  expect(slot.read()).toBeNull();
  expect(slot.save(original)).toBe('written');
  expect(slot.read()?.turn).toBe(1);
});

it('protects a newer checkpoint when a stale tab writes or ends a battle', () => {
  const storage = memoryStorage();
  const oldTab = new MatchSlot(storage);
  const newTab = new MatchSlot(storage);
  const first = new Battle('local');
  expect(oldTab.save(first)).toBe('written');
  const resumed = newTab.read()!;
  resumed.step();
  expect(newTab.save(resumed)).toBe('written');
  expect(oldTab.save(first)).toBe('superseded');
  expect(oldTab.clear()).toBe('superseded');
  expect(new MatchSlot(storage).read()?.checkpoint()).toEqual(resumed.checkpoint());
  expect(newTab.clear()).toBe('written');
  expect(new MatchSlot(storage).read()).toBeNull();
});

it('restores a flying jetpack, lit mine, descending crate and raised water', () => {
  const storage = memoryStorage();
  const slot = new MatchSlot(storage);
  const battle = new Battle('local', SHIPYARD, () => .5, 'normal', undefined, 45, 180);
  battle.select('jetpack');
  battle.fire();
  battle.flightInput = { x: 0, y: -1 };
  battle.mines[0].fuse = 1.4;
  battle.supplies.push({ x: 410, y: 120, kind: 'repair', dropX: 410, descent: 1.1 });
  battle.matchRemaining = 0;
  battle.waterRise = 28;
  battle.step();
  expect(slot.save(battle)).toBe('written');
  const restored = slot.read()!;
  expect(restored.checkpoint()).toEqual(battle.checkpoint());
  expect(restored.flightInput).toEqual({ x: 0, y: 0 });
});
