import { damageAt, launch, predict, type Aim } from './ballistics';
import type { Battle } from './battle';
import { AI_DIFFICULTIES, WEAPON_IDS, type Direction, type WeaponId } from './content';

interface Choice {
  aim: Aim;
  weapon: WeaponId;
  score: number;
}

export function chooseShot(battle: Battle): Choice {
  const shooter = battle.active;
  const difficulty = AI_DIFFICULTIES[battle.difficulty];
  const enemies = battle.robots.filter(robot => robot.team !== shooter.team && robot.hp > 0);
  let best: Choice = { aim: battle.aim, weapon: 'bolt', score: -Infinity };
  const directions = new Set<Direction>(enemies.map(robot => robot.x < shooter.x ? -1 : 1));

  function evaluate(aim: Aim, weapon: WeaponId): void {
    const shot = launch(shooter, aim, weapon);
    const outcome = predict(shot, battle.terrain, battle.robots, battle.wind);
    if (outcome !== 'impact') return;
    const distance = Math.min(...enemies.map(robot => Math.hypot(robot.x - shot.x, robot.y - 18 - shot.y)));
    let score = -distance * 0.18 - (weapon === 'hammer' ? 17 : weapon === 'slag' ? 10 : 0);
    for (const robot of battle.robots) {
      if (robot.hp <= 0) continue;
      const damage = Math.min(robot.hp, damageAt(shot, robot, weapon));
      score += robot.team === shooter.team ? -damage * 1.75 : damage + (damage >= robot.hp ? 24 : 0);
    }
    if (score > best.score) best = { aim, weapon, score };
  }

  for (const direction of directions) {
    for (const weapon of WEAPON_IDS) {
      if (battle.ammo[shooter.team][weapon] === 0) continue;
      for (let angle = 12; angle <= 82; angle += difficulty.angleStep) {
        for (let power = 35; power <= 100; power += difficulty.powerStep) evaluate({ angle, power, direction }, weapon);
      }
    }
  }
  if (battle.difficulty === 'easy') return best;
  const coarse = best;
  for (let angle = Math.max(5, coarse.aim.angle - 4); angle <= Math.min(87, coarse.aim.angle + 4); angle += 2) {
    for (let power = Math.max(10, coarse.aim.power - 5); power <= Math.min(100, coarse.aim.power + 5); power += 2) {
      evaluate({ angle, power, direction: coarse.aim.direction }, coarse.weapon);
    }
  }
  return best;
}
