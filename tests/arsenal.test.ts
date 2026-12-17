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
  battle.mines.length = 0; // Isolate the three stamp craters from secondary blasts.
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

it('requires a marked missile target and steers toward it in flight', () => {
  const b = new Battle('local');
  b.active.y=160;
  b.select('homing');
  expect(b.fire()).toBe(false);
  b.setAim({angle:0,power:100,target:{x:b.active.x+250,y:b.active.y-115}});
  expect(b.fire()).toBe(true);
  for (let i=0;i<30;i++) b.step();
  expect(b.projectile?.vy).toBeLessThan(-40);
  expect(b.projectile?.target).toEqual(b.aim.target);
});

it('freezes a victim in place and consumes exactly their next activation', () => {
  const b = new Battle('local');
  b.mines.splice(0);
  const foe=b.robots[2];
  b.select('frost');
  b.fire();
  Object.assign(b.projectile!,{x:foe.x,y:foe.y-20,vx:0,vy:0,age:2});
  b.step();
  expect(foe.frozen).toBe(true);
  const y=foe.y;
  for (let i=0;i<2200 && b.turn===1;i++) b.step();
  expect(foe.y).toBe(y);
  expect(b.activeId).toBe(foe.id);
  expect(b.phase).toBe('settling');
  expect(b.canAim).toBe(false);
  expect(foe.frozen).toBe(false);
});

it('spends mobility charges only on a valid destination or hook', () => {
  const b=new Battle('local');
  b.select('teleport');
  b.setAim({target:{x:-10,y:30}});
  expect(b.fire()).toBe(false);
  expect(b.ammo[0].teleport).toBe(2);
  b.setAim({target:{x:550,y:50}});
  expect(b.fire()).toBe(true);
  expect(b.active.x).toBe(550);
  expect(b.canAim).toBe(true);
  b.select('rope');
  b.setAim({target:{x:600,y:b.terrain.surface(600)+15}});
  expect(b.fire()).toBe(true);
  expect(b.rope?.length).toBeGreaterThan(12);
  b.moveDirection=1;
  b.step();
  b.releaseRope();
  expect(b.canAim).toBe(true);
});

it('stops the predicted arc at the same obstacle as the actual shot', () => {
  const battle = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  battle.select('hammer');
  battle.setAim({angle:0, direction:1, power:100});
  const preview = launch(battle.active, battle.aim, battle.weapon, battle.arena.width);
  battle.barrels.push({x:preview.x+55,y:preview.y+18});
  expect(predict(preview, battle.terrain, battle.robots, battle.wind, [], 150,
    point => !!battle.projectileObstacle(point, preview.weapon))).toBe('impact');
  battle.fire();
  for (let i=0; i<150 && battle.projectile; i++) battle.step();
  expect(battle.barrels).toHaveLength(0);
  expect(battle.effects).toContainEqual(expect.objectContaining({ type:'blast', x:preview.x, y:preview.y }));
});
