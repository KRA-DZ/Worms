import { expect, it } from 'vitest';
import { Battle, RETREAT_SECONDS } from '../src/game/battle';
import { STEP } from '../src/game/ballistics';
import { ARENAS, arenaWithSquads } from '../src/game/content';
import { tacticalArena } from '../src/game/tactical-arena';
import { MatchSlot } from '../src/game/battle-save';

function advance(b:Battle,seconds:number) {
  for (let i=0;i<Math.ceil(seconds/STEP);i++) b.step();
}

it('pauses the aim clock in inventory and lets the shooter retreat exactly once',()=>{
  const b = new Battle('local',undefined,Math.random,'normal',undefined,60);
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
  advance(b,.85);
  expect(actor.hp).toBeLessThan(95);
  expect(b.phase).toBe('settling');
  expect(b.canMove).toBe(false);
  const enemy=b.robots[2]; enemy.y=b.waterY;
  b.step();
  expect(enemy.hp).toBe(0);
  expect(b.effects.some(e=>e.type==='fall')).toBe(true);
});

it.each(ARENAS)('spawns mixed teams on stable open floors and restores the same vaults in $id',base=>{
  for (const seed of [0,93,0xffffffff]){
    const arena=tacticalArena(arenaWithSquads(base,4),seed);
    const b=new Battle('local',arena);
    const y=b.robots.map(r=>r.y);
    for(const r of b.robots){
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
