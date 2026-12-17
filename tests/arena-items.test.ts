import { expect, it } from 'vitest';
import { DRY_DOCK, SCRAP_YARD } from '../src/game/content';
import { BOOST_COST, Battle, MOVE_BUDGET } from '../src/game/battle';
import { airPower } from '../src/game/ballistics';

function advanceUntil(battle: Battle, condition: () => boolean, maxTicks = 1500): void {
  for (let tick = 0; tick < maxTicks && !condition(); tick++) battle.step();
  expect(condition()).toBe(true);
}

it('calls a vertical aviation strike at the selected point', () => {
  const battle = new Battle('local', undefined, () => 0.5);
  const target = battle.robots[2];
  battle.select('air');
  battle.setAim({ power: airPower(battle.arena.width, target.x) });
  expect(battle.fire()).toBe(true);
  expect(battle.projectile).toMatchObject({ vx: 0, y: -32 });
  expect(battle.projectile?.x).toBeCloseTo(target.x);
  expect(battle.ammo[0].air).toBe(0);
  advanceUntil(battle, () => battle.phase === 'settling');
  expect(target.hp).toBeLessThan(65);
  expect(battle.terrain.craters).toHaveLength(1);
});

it('pulls a robot inward when a magnetic charge impacts nearby', () => {
  const battle = new Battle('local', undefined, () => 0.5);
  const target = battle.robots[2];
  const x = target.x - 44;
  battle.select('magnet');
  battle.fire();
  Object.assign(battle.projectile!, { x, y: battle.terrain.surface(x) - 2, vx: 0, vy: 420 });
  battle.step();
  expect(battle.phase).toBe('settling');
  expect(target.hp).toBeGreaterThan(70);
  expect(target.hp).toBeLessThan(100);
  expect(target.vx).toBeLessThan(-100);
});

it('seeds proximity mines and gives a triggered mine its full fuse', () => {
  const battle = new Battle('local', undefined, () => .5);
  expect(battle.mines).toHaveLength(4);
  const mine = battle.mines[0];
  const target = battle.robots[2];
  target.x = mine.x;
  target.y = mine.y;
  battle.step();
  expect(mine.fuse).toBe(1.8);
  expect(battle.effects).toContainEqual({ type: 'mine-beep' });
  for (let tick = 0; tick < 215; tick++) battle.step();
  expect(target.hp).toBe(100);
  expect(battle.mines).toContain(mine);
  battle.step();
  expect(battle.mines).not.toContain(mine);
  expect(target.hp).toBeLessThan(100);
  expect(target.tumbling).toBe(true);
});

it('arms a thrown mine on the following turn', () => {
  const battle = new Battle('local', undefined, () => .5);
  battle.select('mine');
  battle.setAim({ power: 55 });
  battle.fire();
  advanceUntil(battle, () => battle.phase === 'settling');
  expect(battle.mines.at(-1)).toMatchObject({ armsAt: 2 });
  expect(battle.mines.at(-1)?.fuse).toBeUndefined();
});

it.each([[.25, 3, 'repair'], [.5, 4, 'ammo']] as const)(
  'drops a swaying crate after two or three turns and collects it only after landing',
  (rng, turn, kind) => {
    const battle = new Battle('local', undefined, () => rng);
    battle.mines.length = 0;
    expect(battle.nextSupplyTurn).toBe(turn);
    while (battle.turn < turn) {
      const current = battle.turn;
      battle.skip();
      advanceUntil(battle, () => battle.turn > current);
    }
    const crate = battle.supplies[0];
    const x = crate.x;
    const robot = battle.active;
    robot.hp = 60;
    robot.x = crate.x;
    robot.y = battle.terrain.surface(crate.x);
    battle.step();
    expect(crate.kind).toBe(kind);
    expect(crate.x).not.toBe(x);
    expect(battle.supplies).toHaveLength(1);
    expect(robot.hp).toBe(60);
    if (crate.kind === 'ammo') {
      const before = battle.ammo[robot.team][crate.weapon];
      advanceUntil(battle, () => battle.supplies.length === 0);
      expect(battle.ammo[robot.team][crate.weapon]).toBe(before + 1);
    } else {
      advanceUntil(battle, () => battle.supplies.length === 0);
      expect(robot.hp).toBe(95);
    }
  },
);

it('detonates a supply crate struck by a projectile', () => {
  const battle = new Battle('local', undefined, () => .5);
  battle.supplies.push({ x: 550, y: 120, kind: 'repair' });
  battle.fire();
  Object.assign(battle.projectile!, { x: 534, y: 106, vx: 600, vy: 0 });
  battle.step();
  expect(battle.supplies).toHaveLength(0);
  expect(battle.effects).toContainEqual(expect.objectContaining({ type: 'blast', weapon: 'hammer' }));
});

it('uses the existing movement budget for a directed rocket boost', () => {
  const battle = new Battle('local');
  const { x, y } = battle.active;
  battle.boost();
  battle.boost();
  expect(battle.fuel).toBe(MOVE_BUDGET - BOOST_COST);
  for (let tick = 0; tick < 30; tick++) battle.step();
  expect(battle.active.x).toBeGreaterThan(x + 25);
  expect(battle.active.y).toBeLessThan(y - 50);
});

it('keeps items below a dry dock platform on the lower floor', () => {
  const battle = new Battle('local', DRY_DOCK, () => 0.5);
  const x = 444;
  const floor = battle.terrain.surface(x, 420);
  expect(battle.terrain.surface(x)).toBe(348);
  expect(floor).toBe(508);
  battle.mines.push({ x, y: floor - 2, armsAt: 2 });
  battle.supplies.push({ x, y: floor - 1, kind: 'repair' });
  battle.step();
  expect(battle.mines.at(-1)?.y).toBe(floor);
  expect(battle.supplies[0].y).toBe(floor);

  battle.terrain.carve(x, 349, 22);
  expect(battle.terrain.surface(x)).toBe(floor);
});

it('flies on a shared jetpack charge and can attack after cancelling', () => {
  const battle = new Battle('local', undefined, () => .5);
  battle.select('jetpack');
  expect(battle.fire()).toBe(true);
  expect(battle.ammo.map(ammo => ammo.jetpack)).toEqual([1, 1]);
  const { x, y } = battle.active;
  battle.flightInput = { x: 1, y: -1 };
  for (let tick = 0; tick < 40; tick++) battle.step();
  expect(battle.active.x).toBeGreaterThan(x + 20);
  expect(battle.active.y).toBeLessThan(y - 20);
  expect(battle.fire()).toBe(false);
  battle.dropJetpack();
  expect(battle.canMove).toBe(true);
  expect(battle.fire()).toBe(true);
});

it('raises lethal water only at the end of turns after sudden death', () => {
  const floor = SCRAP_YARD.height - 36;
  const arena = { ...SCRAP_YARD, horizon: [[0, floor], [SCRAP_YARD.width, floor]] as const };
  const battle = new Battle('local', arena, () => .5, 'normal', undefined, undefined, 1);
  const water = battle.waterY;
  for (let tick = 0; tick < 120; tick++) battle.step();
  expect(battle.effects).toContainEqual({ type: 'sudden-death' });
  expect(battle.waterY).toBe(water);
  expect(battle.robots.every(robot => robot.hp > 0)).toBe(true);
  battle.skip();
  advanceUntil(battle, () => battle.winner !== null);
  expect(battle.waterY).toBe(water - 28);
  expect(battle.robots.every(robot => robot.hp === 0)).toBe(true);
  expect(battle.robots.some(robot => robot.playerDrowning || robot.damageDealt)).toBe(false);
});
