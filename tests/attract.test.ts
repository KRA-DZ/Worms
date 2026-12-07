import { expect, it } from 'vitest';
import { AttractBattle } from '../src/game/attract';
import { CHARACTER_IDS } from '../src/game/characters';
import { SCRAP_YARD } from '../src/game/content';

it('plays an autonomous two-team showcase, respawns drowned robots and rebuilds the arena', () => {
  const demo = new AttractBattle(SCRAP_YARD, 0, () => .5);
  const { battle } = demo;
  const terrain = battle.terrain.cells.slice();
  expect(new Set(demo.cast)).toEqual(new Set(CHARACTER_IDS));

  const drowned = battle.robots.at(-1)!;
  drowned.y = battle.waterY;
  const effects = new Set<string>();
  const firingTeams = new Set<number>();
  const weapons = new Set<string>();
  const barrels = battle.barrels.length;
  for (let frame = 0; frame < 60 * 120 && !demo.finished; frame++) {
    demo.step();
    if (battle.projectile) {
      firingTeams.add(battle.activeTeam);
      weapons.add(battle.projectile.weapon);
    }
    for (const effect of battle.effects.splice(0)) effects.add(effect.type);
    if (frame === 240) expect(drowned.hp).toBeGreaterThan(0);
  }

  expect(demo.finished).toBe(true);
  expect(firingTeams).toEqual(new Set([0, 1]));
  expect(weapons).toEqual(new Set(['bolt', 'slag']));
  for (const cue of ['jump', 'bounce', 'blast', 'fall']) expect(effects.has(cue)).toBe(true);
  expect(battle.barrels.length).toBeLessThan(barrels);
  expect(battle.terrain.cells).not.toEqual(terrain);
  expect(new AttractBattle(SCRAP_YARD, 1).battle.terrain.cells).toEqual(terrain);
});

it('drops a bomb that carves the terrain under a background click', () => {
  const demo = new AttractBattle(SCRAP_YARD, 0, () => .5);
  const { terrain } = demo.battle;
  const x = 150;
  const surface = terrain.surface(x);
  demo.drop(x, surface - 115);
  expect(demo.bombs).toHaveLength(1);
  for (let frame = 0; frame < 120 && demo.bombs.length; frame++) demo.step();
  expect(demo.bombs).toHaveLength(0);
  expect(terrain.surface(x)).toBeGreaterThan(surface);
});
