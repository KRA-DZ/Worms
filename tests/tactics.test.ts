import { expect, it } from 'vitest';
import { Battle, RETREAT_SECONDS } from '../src/game/battle';
import { advanceShot, STEP } from '../src/game/ballistics';
import { ARENAS, arenaWithSquads } from '../src/game/content';
import { tacticalArena } from '../src/game/tactical-arena';
import { MatchSlot } from '../src/game/battle-save';

function advance(b:Battle,seconds:number) {
  for (let i=0;i<Math.ceil(seconds/STEP);i++) b.step();
}

it('pauses the aim clock in inventory and lets the shooter retreat exactly once',()=>{
  const b = new Battle('local',undefined,Math.random,'normal',undefined,60,undefined,false);
  b.inventoryOpen = true;
  advance(b,1);
  expect(b.remaining).toBe(60);
  expect(b.fire()).toBe(false);
  b.inventoryOpen = false;
  b.select('prod');
  const target = b.robots[2];
  Object.assign(target,{x:b.active.x+24,y:b.active.y});
  expect(b.fire()).toBe(true);
  expect(target.hp).toBe(100);
  expect(target.vx).toBeGreaterThan(0);
  expect(b.retreat).toBe(RETREAT_SECONDS);
  expect(b.fire()).toBe(false);
  const x = b.active.x;
  b.moveDirection = -1;
  advance(b,.2);
  expect(b.active.x).toBeLessThan(x);
  expect(b.remaining).toBe(60);
  advance(b,5);
  expect(b.turn).toBe(2);
  expect(b.remaining).toBeLessThanOrEqual(60);
});

it('allows a damaging bat strike only in reach with line of sight',()=>{
  const b = new Battle('local');
  const enemy=b.robots[2];
  Object.assign(enemy,{x:b.active.x+28,y:b.active.y});
  b.select('bat'); b.fire();
  expect(enemy.hp).toBe(75);
  expect(enemy.vy).toBeLessThan(-100);
  expect(b.ammo[0].bat).toBe(2);
});

it('a hard landing interrupts control, a short fall is safe, and water eliminates on contact',()=>{
  const b = new Battle('local');
  const actor=b.active;
  actor.y-=5;
  advance(b,.3);
  expect(actor.hp).toBe(100);
  actor.y-=180;
  advance(b,.9);
  expect(actor.hp).toBe(100);
  actor.y-=240;
  advance(b,1.05);
  expect(actor.hp).toBeLessThan(95);
  expect(b.phase).toBe('settling');
  expect(b.canMove).toBe(false);
  const enemy=b.robots[2]; enemy.y=b.waterY;
  b.step();
  expect(enemy.hp).toBe(0);
  expect(b.effects.some(e=>e.type==='fall')).toBe(true);
});

it.each(ARENAS)('spawns mixed teams on stable open floors and restores the same vaults in $id', {timeout:20_000},base=>{
  for (const seed of [0,93,0xffffffff]){
    const arena=tacticalArena(arenaWithSquads(base,4),seed);
    const b=new Battle('local',arena,()=>.5);
    const y=b.robots.map(r=>r.y);
    for(const r of b.robots){
      for (const other of b.robots.slice(r.id+1)) expect(Math.hypot(r.x-other.x,r.y-other.y)).toBeGreaterThanOrEqual(300);
      expect(b.terrain.solid(r.x,r.y+2)).toBe(true);
      for(const dx of [-8,0,8]) expect(b.terrain.solid(r.x+dx,r.y-20)).toBe(false);
    }
    expect(new Set(y).size).toBeGreaterThan(2);
    advance(b,.3);
    expect(b.robots.map(r=>r.y)).toEqual(y);
    let raw:string|null=null;
    const slot=new MatchSlot({getItem:()=>raw,setItem:(_,s)=>{raw=s;},removeItem:()=>{raw=null;}});
    b.select('drill'); b.setAim({angle:-20}); b.fire(); advance(b,1);
    slot.save(b);
    const restored=slot.read()!;
    expect(restored.checkpoint()).toEqual(b.checkpoint());
    advance(restored,1.55);
    expect(restored.terrain.craters.length).toBe(25);
    expect(restored.retreat).toBeGreaterThan(3);
  }
});

it('allows repeated high jumps with empty boost fuel and safe landings at takeoff height',()=>{
  const base = ARENAS[0];
  const b = new Battle('local',{...base,horizon:[[0,470],[base.width,470]],spawn:[[400],[900]]}, () => .5, 'normal', undefined, undefined, undefined, false);
  b.fuel = 0;
  b.setAim({angle:-100});
  expect(b.aim.angle).toBe(-85);
  b.setAim({angle:100});
  expect(b.aim.angle).toBe(90);
  for (const backflip of [false,true,true]) {
    const {x,y} = b.active;
    b.jump(backflip);
    advance(b,.65);
    expect(y-b.active.y).toBeGreaterThan(backflip ? 170 : 130);
    if (backflip) expect(x-b.active.x).toBeGreaterThan(30);
    else expect(b.active.x).toBe(x);
    advance(b,1.3);
    expect(b.active.hp).toBe(100);
    expect(b.phase).toBe('aim');
  }
});

it('detonates a fuel barrel on a direct hit and retains the crater on resume',()=>{
  const arena = tacticalArena(ARENAS[0],71);
  const b = new Battle('local',arena);
  const barrel = b.barrels[0];
  b.fire();
  Object.assign(b.projectile!,{x:barrel.x,y:barrel.y-17,vx:0,vy:0});
  b.step();
  expect(b.barrels).not.toContain(barrel);
  expect(b.effects.some(e=>e.type==='blast' && e.weapon==='hammer')).toBe(true);
  const restored = Battle.resume(b.checkpoint()!,arena);
  expect(restored.barrels).toEqual(b.barrels);
  expect(restored.terrain.craters).toEqual(b.terrain.craters);
});

it('walks up a rasterized 65 degree slope after exhausting boost fuel',()=>{
  const base = ARENAS[0];
  const crest = 510-100*Math.tan(65*Math.PI/180);
  const b = new Battle('local',{...base,horizon:[[0,510],[200,510],[300,crest],[base.width,crest]],spawn:[[148],[900]]});
  b.fuel = 0;
  b.moveDirection = 1;
  advance(b,2);
  expect(b.active.x).toBeGreaterThan(350);
  expect(b.active.y).toBeLessThanOrEqual(crest+1);
});

it('accepts a jump just after leaving a ledge and buffers a backflip just before landing',()=>{
  const b = new Battle('local');
  b.step();
  b.active.y -= 9;
  b.active.vy = 24;
  b.jump();
  expect(b.active.vy).toBe(-500);
  b.active.vx = 0;
  b.active.y = b.terrain.surface(b.active.x)-12;
  b.active.vy = 120;
  b.jump(true);
  expect(b.active.vy).toBe(120);
  advance(b,.13);
  expect(b.active.vy).toBeLessThan(-390);
});

it('shoves without damage and lets the target tumble into another unit',()=>{
  const b = new Battle('local');
  const target = b.robots[2];
  const blocker = b.robots[3];
  Object.assign(target,{x:b.active.x+24,y:b.active.y});
  Object.assign(blocker,{x:target.x+25,y:target.y});
  b.select('prod');
  b.fire();
  expect(target).toMatchObject({hp:100,vx:210,vy:-110,tumbling:true});
  advance(b,.1);
  expect(blocker.vx).toBeGreaterThan(0);
  expect(Math.abs(target.spin)).toBeGreaterThan(0);
});

it('builds safe cavern spawns across varied seeds', {timeout:20_000},()=>{
  for (let i=0;i<12;i++) {
    const arena = tacticalArena(arenaWithSquads(ARENAS[i%ARENAS.length],4),Math.imul(i,2654435761)>>>0);
    const b = new Battle('local',arena);
    for (const robot of b.robots) for (const other of b.robots.slice(robot.id+1)) {
      expect(Math.hypot(robot.x-other.x,robot.y-other.y)).toBeGreaterThanOrEqual(280);
    }
  }
});

it('bounces shatter grenades without wind and releases five bomblets at three seconds',()=>{
  const b = new Battle('local');
  b.select('cluster');
  b.fire();
  const floor = b.terrain.surface(550);
  const shot = b.projectile!;
  Object.assign(shot,{x:550,y:floor-1,vx:80,vy:350});
  const calm = {...shot};
  expect(advanceShot(calm,b.terrain,b.robots,0)).toBe('bounce');
  b.wind = 46;
  b.step();
  expect(shot).toEqual(calm);
  expect(shot.vy).toBeLessThan(0);
  shot.age = 3-STEP;
  b.step();
  expect(b.hazards.droplets.filter(d=>d.kind==='fragment')).toHaveLength(5);
});

it('waits for last words and chain blasts before showing one damage total per unit', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const target = b.robots[2];
  const next = b.robots[3];
  Object.assign(next, { x: target.x + 37, y: target.y });
  b.damageRobot(target, 26);
  b.damageRobot(target, 74);
  b.skip();
  expect(b.lastWords(target)).toBeTruthy();
  advance(b, .55);
  expect(b.terrain.craters).toHaveLength(0);
  expect(b.effects.filter(effect => effect.type === 'damage')).toHaveLength(0);
  advance(b, .1);
  expect(b.terrain.craters).toHaveLength(1);
  expect(next.tumbling).toBe(true);
  for (let tick = 0; tick < 1600 && !b.effects.some(effect => effect.type === 'damage'); tick++) b.step();
  expect(b.turn).toBe(1);
  const totals = b.effects.filter(effect => effect.type === 'damage');
  expect(totals.map(effect => effect.value)).toEqual([100, 100 - next.hp]);
  const restored = Battle.resume(b.checkpoint()!, b.arena);
  expect(restored.effects).toEqual(totals);
  advance(b, 1);
  expect(b.turn).toBe(2);
});

it('immediately detonates a mine struck by a tumbling unit', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const robot = b.active;
  Object.assign(robot, { vx: 430, tumbling: true });
  b.mines.push({ x: robot.x + 22, y: robot.y, armsAt: 2 });
  b.step();
  expect(b.mines).toHaveLength(0);
  expect(b.effects.some(effect => effect.type === 'blast' && effect.weapon === 'mine')).toBe(true);
});

it('keeps new biome props solid and preserves the previous generated layout', () => {
  const islands = ARENAS.find(arena => arena.id === 'sky-islands')!;
  const classic = tacticalArena(islands, 71, 3);
  const meadow = tacticalArena(islands, 71);
  expect([classic.width, classic.height, classic.layoutVersion]).toEqual([2240, 1260, 3]);
  expect([meadow.width, meadow.height, meadow.biome, meadow.layoutVersion]).toEqual([2800, 1400, 'meadow', 4]);
  const { terrain } = new Battle('local', meadow);
  const foliage = terrain.cells.indexOf(4);
  expect(foliage).toBeGreaterThan(-1);
  const x = (foliage % terrain.columns) * meadow.cellSize + 2;
  const y = Math.floor(foliage / terrain.columns) * meadow.cellSize + 2;
  expect(terrain.solid(x, y)).toBe(true);
  terrain.carve(x, y, 14);
  expect(terrain.solid(x, y)).toBe(false);
});

it('steps onto a 12 px ledge without climbing a taller wall', () => {
  const base = ARENAS[0];
  const arena = {
    ...base,
    horizon: [[0, 400], [base.width, 400]] as const,
    spawn: [[155], [900]] as const,
    regions: [
      { material: 1, outline: [[192, 388], [260, 388], [260, 405], [192, 405]] },
      { material: 1, outline: [[260, 368], [330, 368], [330, 405], [260, 405]] },
    ] as NonNullable<typeof base.regions>,
  };
  const b = new Battle('local', arena, () => .5, 'normal', undefined, undefined, undefined, false);
  b.moveDirection = 1;
  advance(b, 1);
  expect(b.active.x).toBeGreaterThan(220);
  expect(b.active.x).toBeLessThan(260);
  expect(b.active.y).toBe(388);
});

it.each([[252, 451], [214, 416]])('drains liquid when a crater opens its basin at %i,%i', (x, y) => {
  const base = ARENAS[0];
  const arena = {
    ...base,
    horizon: [[0, 400], [base.width, 400]] as const,
    regions: [{ material: 0, outline: [[220, 398], [284, 398], [284, 440], [220, 440]] }] as NonNullable<typeof base.regions>,
    hazards: [{ kind: 'lava', x: 220, y: 408, width: 64, depth: 32 }] as const,
  };
  const b = new Battle('local', arena);
  expect(b.hazards.visiblePools(b)).toHaveLength(1);
  b.terrain.carve(x, y, 22);
  expect(b.hazards.visiblePools(b)).toHaveLength(0);
});

it.each(['walking', 'falling'] as const)('ignites a barrel on ordinary %s contact', motion => {
  const base = ARENAS[0];
  const arena = { ...base, horizon: [[0, 400], [base.width, 400]] as const, barrelSites: [210] };
  const b = new Battle('local', arena, () => .5, 'normal', undefined, undefined, undefined, false);
  if (motion === 'falling') Object.assign(b.active, { x: 210, y: 357, vy: 30 });
  else b.moveDirection = 1;
  advance(b, .25);
  expect(b.barrels).toHaveLength(0);
  expect(b.effects.some(effect => effect.type === 'blast' && effect.weapon === 'hammer')).toBe(true);
});

it('resolves a fuse, adjacent mines and a barrel once each in the same step', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const y = b.terrain.surface(430);
  b.mines.push({ x: 430, y, armsAt: 1, fuse: STEP }, { x: 490, y, armsAt: 1 },
    { x: 640, y, armsAt: 1 }, { x: 980, y, armsAt: 1 });
  b.barrels.push({ x: 555, y });
  b.step();
  expect(b.mines.map(mine => mine.x)).toEqual([980]);
  expect(b.barrels).toHaveLength(0);
  expect(b.effects.filter(effect => effect.type === 'blast')).toHaveLength(4);
  b.skip();
  advance(b, 6);
  expect(b.turn).toBe(2);
});

it('slides past a shoulder-height remnant instead of landing on air', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const { x, y } = b.active;
  const { cellSize } = b.arena;
  b.active.y -= 90;
  const row = Math.floor((b.active.y - 20) / cellSize);
  b.terrain.cells[row * b.terrain.columns + Math.floor(x / cellSize)] = 1;
  b.skip();
  advance(b, 2);
  expect(b.robots[0].y).toBeCloseTo(y, -1);
  expect(b.turn).toBe(2);
});

it('steers a vertical jump in both directions without damaging the jumper', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const actor = b.active, x = actor.x;
  b.jump();
  advance(b, .25);
  expect(actor.x).toBe(x);
  b.moveDirection = 1;
  advance(b, .25);
  expect(actor.x).toBeGreaterThan(x + 30);
  b.moveDirection = -1;
  advance(b, .25);
  b.moveDirection = 0;
  advance(b, 1);
  expect(actor.x).toBeCloseTo(x);
  expect(actor.hp).toBe(100);
  expect(b.phase).toBe('aim');
});

it('waits for a barrel falling into a crater before switching teams', () => {
  const b = new Battle('local', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const x = 550, floor = b.terrain.surface(x);
  b.barrels.push({ x, y: floor - 205 });
  b.skip();
  advance(b, .8);
  expect(b.turn).toBe(1);
  advance(b, 1);
  expect(b.turn).toBe(2);
  expect(b.barrels[0].y).toBeCloseTo(floor, -1);
});

it('limits a fragment to its displayed blast radius and persists credited enemy damage', () => {
  const b = new Battle('ai', undefined, () => .5, 'normal', undefined, undefined, undefined, false);
  const enemy = b.robots[2];
  b.detonateFragment({x:enemy.x + 40, y:enemy.y - 22});
  expect(enemy.hp).toBe(100);
  b.detonateFragment({x:enemy.x, y:enemy.y - 22});
  expect(enemy.hp).toBeLessThan(100);
  expect(Battle.resume(b.checkpoint()!, b.arena).active.damageDealt).toBe(100 - enemy.hp);
});
