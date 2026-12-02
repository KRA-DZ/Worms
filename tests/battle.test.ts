import { describe, expect, it } from 'vitest';
import { Battle, MOVE_BUDGET } from '../src/game/battle';
import { chooseShot } from '../src/game/ai';
import { launch, predict } from '../src/game/ballistics';

function afterTurn(battle: Battle): void {
  const turn = battle.turn;
  for (let tick = 0; tick < 4_000 && battle.turn === turn && battle.winner === null; tick++) battle.step();
  expect(battle.turn > turn || battle.winner !== null).toBe(true);
}

describe('battle', () => {
  it('moves and jumps using a bounded movement budget', () => {
    const battle = new Battle('local');
    const startX = battle.active.x;
    const floor = battle.active.y;
    battle.moveDirection = 1;
    for (let tick = 0; tick < 30; tick++) battle.step();
    expect(battle.active.x).toBeGreaterThan(startX);
    expect(battle.fuel).toBeLessThan(MOVE_BUDGET);
    battle.moveDirection = 0;
    battle.jump();
    for (let tick = 0; tick < 12; tick++) battle.step();
    expect(battle.active.y).toBeLessThan(floor - 10);
  });

  it('uses the same trajectory for prediction and combat and carves the terrain', () => {
    const battle = new Battle('ai', undefined, () => 0.5);
    const choice = chooseShot(battle);
    battle.select(choice.weapon);
    battle.setAim(choice.aim);
    const shot = launch(battle.active, battle.aim, battle.weapon, battle.arena.width);
    expect(predict(shot, battle.terrain, battle.robots, battle.wind)).toBe('impact');
    const solidBefore = battle.terrain.cells.reduce((count, cell) => count + cell, 0);
    expect(battle.fire()).toBe(true);
    expect(battle.fire()).toBe(false);
    afterTurn(battle);
    const impact = battle.effects.find(effect => effect.type === 'blast');
    expect(impact).toMatchObject({ x: shot.x, y: shot.y });
    expect(battle.terrain.cells.reduce((count, cell) => count + cell, 0)).toBeLessThan(solidBefore);
    expect(battle.totalHp(1)).toBeLessThan(200);
    expect(battle.activeTeam).toBe(1);
  });

  it('rotates both teams and ends a local stalemate at the turn limit', () => {
    const battle = new Battle('local', undefined, () => 0.5);
    const firstFour: number[] = [];
    while (battle.winner === null) {
      if (firstFour.length < 4) firstFour.push(battle.activeId);
      battle.remaining = 0.005;
      afterTurn(battle);
    }
    expect(firstFour).toEqual([0, 2, 1, 3]);
    expect(battle.winner).toBe('draw');
  });

  it('can play a complete battle with an AI using human controls', () => {
    const battle = new Battle('ai', undefined, () => 0.5);
    while (battle.winner === null) {
      const choice = chooseShot(battle);
      battle.select(choice.weapon);
      battle.setAim(choice.aim);
      expect(battle.fire()).toBe(true);
      afterTurn(battle);
    }
    expect(battle.turn).toBeLessThanOrEqual(26);
    expect(battle.totalHp(0) + battle.totalHp(1)).toBeLessThan(200);
    expect(battle.winner).not.toBe('draw');
  });
});
