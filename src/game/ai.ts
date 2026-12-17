import { airPower, damageAt, directFire, launch, predict, type Aim } from './ballistics';
import type { Battle } from './battle';
import { AI_DIFFICULTIES, targetsFromAbove, WEAPON_IDS, type Direction, type WeaponId } from './content';
import { MINE_TRIGGER, blastPoints } from './arena-items';

interface Choice {
  aim: Aim;
  weapon: WeaponId;
  score: number;
}
const scarcity: Record<WeaponId, number> = { homing: 8, boomerang: 4, flame: 6, rope: 0, teleport: 0, prod: 0, bat: 4, drill: 5, jetpack: 0, bolt: 0, slag: 10, hammer: 17, magnet: 7, mine: 9, air: 23, toaster: 15, cluster: 15, frost: 12, scarab: 12, prism: 19, stamp: 26 };

export function chooseShot(battle: Battle): Choice {
  const shooter = battle.active;
  const difficulty = AI_DIFFICULTIES[battle.difficulty];
  const enemies = battle.robots.filter(robot => robot.team !== shooter.team && robot.hp > 0);
  let best: Choice = { aim: battle.aim, weapon: 'bolt', score: -Infinity };
  const directions = new Set<Direction>(enemies.map(robot => robot.x < shooter.x ? -1 : 1));

  function evaluate(aim: Aim, weapon: WeaponId): void {
    const shot = launch(shooter, aim, weapon, battle.arena.width);
    const outcome = predict(shot, battle.terrain, battle.robots, battle.wind);
    if (outcome !== 'impact') return;
    const distance = Math.min(...enemies.map(robot => Math.hypot(robot.x - shot.x, robot.y - 18 - shot.y)));
    const ground = weapon === 'mine' ? battle.terrain.surface(shot.x, shot.y) : shot.y;
    const impacts = blastPoints(weapon, { x: shot.x, y: weapon === 'mine' ? ground - 7 : ground }, battle.terrain);
    let score = -distance * 0.18 - scarcity[weapon];
    for (const robot of battle.robots) {
      if (robot.hp <= 0) continue;
      const mineReach = weapon !== 'mine' || (Math.abs(robot.x - shot.x) <= MINE_TRIGGER && Math.abs(ground - robot.y) < 22);
      const damage = mineReach
        ? Math.min(robot.hp, impacts.reduce((total, point) => total + damageAt(point, robot, weapon), 0))
        : 0;
      score += robot.team === shooter.team ? -damage * 1.75 : damage + (damage >= robot.hp ? 24 : 0);
    }
    if (score > best.score) best = { aim, weapon, score };
  }

  const close = enemies.find(enemy => Math.abs(enemy.x-shooter.x) < 48 && Math.abs(enemy.y-shooter.y) < 35);
  if (close && battle.ammo[shooter.team].bat > 0) {
    const direction = close.x > shooter.x ? 1 : -1;
    if (!battle.terrain.solid((close.x+shooter.x)/2, shooter.y-20))
      return { weapon:'bat', aim:{direction,angle:38,power:100}, score:40 };
  }
  for (const direction of directions) {
    for (const weapon of WEAPON_IDS) {
      if (weapon === 'rope' || weapon === 'teleport' || weapon === 'homing' || weapon === 'prod' || weapon === 'drill' || weapon === 'jetpack' || weapon === 'bat') continue;
      if (targetsFromAbove(weapon) || battle.ammo[shooter.team][weapon] === 0) continue;
      const maxAngle = weapon === 'scarab' ? 5 : 82;
      for (let angle = weapon === 'scarab' ? 5 : enemies.some(enemy => enemy.y > shooter.y + 48) ? -85 : 0; angle <= maxAngle; angle += difficulty.angleStep) {
        for (let power = directFire(weapon) ? 100 : 35; power <= 100; power += difficulty.powerStep) evaluate({ angle, power, direction }, weapon);
      }
    }
  }
  for (const weapon of ['air', 'stamp'] as const) {
    if (battle.ammo[shooter.team][weapon] === 0) continue;
    for (const enemy of enemies) {
      for (const offset of [-26, 0, 26]) {
        const power = Math.max(10, Math.min(100, airPower(battle.arena.width, enemy.x + offset)));
        evaluate({ angle: 45, power, direction: enemy.x < shooter.x ? -1 : 1 }, weapon);
      }
    }
  }
  if (battle.difficulty !== 'hard' || !Number.isFinite(best.score)) return best;
  const coarse = best;
  const angleRange = targetsFromAbove(coarse.weapon) || coarse.weapon === 'scarab' ? 0 : 4;
  for (let angle = Math.max(-85, coarse.aim.angle - angleRange); angle <= Math.min(90, coarse.aim.angle + angleRange); angle += 2) {
    for (let power = directFire(coarse.weapon) ? 100 : Math.max(10, coarse.aim.power - 5); power <= Math.min(100, coarse.aim.power + 5); power += 2) {
      evaluate({ angle, power, direction: coarse.aim.direction }, coarse.weapon);
    }
  }
  return best;
}
