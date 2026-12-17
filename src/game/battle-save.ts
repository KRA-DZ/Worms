import { industrialArenaV2 } from './industrial-arena-v2';
import { legacyArena } from './legacy-arena';
import { tacticalArena } from './tactical-arena';
import { Battle, MATCH_SECONDS, MAX_TURNS, MAX_FALL_SPEED, MOVE_BUDGET, TURN_SECONDS, WATER_RISE, type BattleCheckpoint } from './battle';
import { acceptsFuse, arenaWithSquads, AI_DIFFICULTIES, ARENAS, SHIPYARD, LIMITED_WEAPONS, WEAPONS, WEAPON_IDS, type Arena } from './content';
import { MAX_SUPPLY_INTERVAL, MIN_SUPPLY_INTERVAL, MINE_FUSE } from './arena-items';
import { JETPACK_FUEL } from './ballistics';

export const MATCH_KEY = 'last-bolt.match.v1';

type MatchStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type WriteResult = 'written' | 'superseded' | 'unavailable';

function bounded(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

function integer(value: unknown, min: number, max: number): boolean {
  return bounded(value, min, max) && Number.isInteger(value);
}

function direction(value: unknown): boolean {
  return value === -1 || value === 1;
}

function validCheckpoint(checkpoint: BattleCheckpoint, arena: Arena): boolean {
  const count = arena.spawn[0].length + arena.spawn[1].length;
  const { phase, projectile, robots, activeId, activeTeam, aim, ammo, lastRobot, craters, mines, supplies } = checkpoint;
  const dropLimit = Math.floor(MAX_TURNS / MIN_SUPPLY_INTERVAL);

  if (checkpoint.layoutVersion !== undefined && checkpoint.layoutVersion !== 2 && checkpoint.layoutVersion !== 3 && checkpoint.layoutVersion !== 4) return false;
  if (checkpoint.mode !== 'ai' && checkpoint.mode !== 'local') return false;
  if (!Object.hasOwn(AI_DIFFICULTIES, checkpoint.difficulty)) return false;
  if (checkpoint.turnSeconds !== undefined && ![30,45,60].includes(checkpoint.turnSeconds)) return false;
  if (checkpoint.matchSeconds !== undefined && !bounded(checkpoint.matchSeconds, 0, 3600)) return false;
  if (checkpoint.matchRemaining !== undefined && !bounded(checkpoint.matchRemaining, 0, checkpoint.matchSeconds ?? MATCH_SECONDS)) return false;
  if (checkpoint.waterRise !== undefined && (!integer(checkpoint.waterRise, 0, MAX_TURNS * WATER_RISE) ||
    checkpoint.waterRise % WATER_RISE !== 0 || (checkpoint.waterRise > 0 && checkpoint.matchRemaining !== 0))) return false;
  if (checkpoint.jetpackFuel !== undefined && (!bounded(checkpoint.jetpackFuel, 0, JETPACK_FUEL) ||
    (checkpoint.jetpackFuel > 0 && (phase !== 'aim' || checkpoint.weapon === 'jetpack')))) return false;
  const validPoint=(point: {x:number;y:number})=>bounded(point?.x,-arena.width,2*arena.width) && bounded(point.y,-arena.height,2*arena.height);
  if (aim?.target!==undefined && !validPoint(aim.target)) return false;
  if (checkpoint.rope && (phase!=='aim' || !validPoint(checkpoint.rope) || !bounded(checkpoint.rope.length,12,420))) return false;
  if (checkpoint.nextSupplyTurn !== undefined && !integer(checkpoint.nextSupplyTurn, checkpoint.turn + 1, MAX_TURNS + MAX_SUPPLY_INTERVAL)) return false;
  if (checkpoint.damagePause !== undefined && (!bounded(checkpoint.damagePause, 0, .85) || phase !== 'settling')) return false;
  if (checkpoint.blastPause !== undefined && !bounded(checkpoint.blastPause,0,.62)) return false;
  if (checkpoint.retreat !== undefined && !bounded(checkpoint.retreat,0,4)) return false;
  if (checkpoint.drillSteps !== undefined && !integer(checkpoint.drillSteps,0,25)) return false;
  if (checkpoint.drillTime !== undefined && !bounded(checkpoint.drillTime,0,2.52)) return false;
  if (phase === 'drilling' && checkpoint.weapon !== 'drill') return false;
  if (phase !== 'drilling' && phase !== 'aim' && phase !== 'projectile' && phase !== 'settling') return false;
  if (activeTeam !== 0 && activeTeam !== 1) return false;
  if (!integer(activeId, 0, count - 1) || !integer(checkpoint.turn, 1, MAX_TURNS)) return false;

  if (!Array.isArray(robots) || robots.length !== count || !robots.every((robot, index) =>
    robot?.id === index && robot.team === (index < arena.spawn[0].length ? 0 : 1) &&
    bounded(robot.x, 0, arena.width) && bounded(robot.y, -200, arena.height + 35) &&
    (robot.tumbling === undefined || typeof robot.tumbling === 'boolean') &&
    (robot.frozen===undefined || typeof robot.frozen==='boolean') &&
    (robot.burning===undefined || bounded(robot.burning,0,3)) &&
    (robot.spin === undefined || bounded(robot.spin,-7,7)) && bounded(robot.vx, -1000, 1000) && bounded(robot.vy, -1000, 1000) &&
    (robot.fallStartY === undefined || bounded(robot.fallStartY, -200, arena.height + 35)) &&
    (robot.damageDealt === undefined || integer(robot.damageDealt,0,10000)) &&
    (robot.playerDamage === undefined || integer(robot.playerDamage,0,10000)) &&
    (robot.playerElimination === undefined || typeof robot.playerElimination==='boolean') &&
    (robot.playerDrowning === undefined || typeof robot.playerDrowning==='boolean') &&
    (robot.turnDamage === undefined || integer(robot.turnDamage, 0, 1000)) &&
    (robot.deathFuse === undefined || (robot.hp === 0 && bounded(robot.deathFuse, 0, .6))) &&
    (robot.jumpSpeed === undefined || bounded(robot.jumpSpeed, 0, MAX_FALL_SPEED)) && integer(robot.hp, 0, 100) && direction(robot.facing)
  ) || robots[activeId].team !== activeTeam) return false;

  if (!Array.isArray(ammo) || ammo.length !== 2 || !ammo.every(item => item && LIMITED_WEAPONS.every(id =>
    integer(item[id], 0, WEAPONS[id].charges + (id === 'jetpack' ? 0 : dropLimit)) ||
    (id !== 'slag' && id !== 'hammer' && item[id] === undefined)
  ))) return false;

  if (ammo[0].jetpack !== ammo[1].jetpack) return false;

  if (checkpoint.barrels !== undefined && (!Array.isArray(checkpoint.barrels) || checkpoint.barrels.length > 8 ||
    !checkpoint.barrels.every(b => bounded(b?.x,0,arena.width) && bounded(b.y,-200,arena.height) && (b.vx === undefined || bounded(b.vx,-1000,1000)) && (b.vy === undefined || bounded(b.vy,-1000,1500))))) return false;
  const hazard = checkpoint.hazards;
  if (hazard && (!bounded(hazard.clock,0,.25) ||
    !Array.isArray(hazard.droplets) || hazard.droplets.length > 10 || !hazard.droplets.every(d =>
      bounded(d?.x,-600,arena.width+600) && bounded(d.y,-1000,arena.height) &&
      bounded(d.vx,-250,250) && bounded(d.vy,-250,1500) && bounded(d.age,0,2.51) &&
      ['acid','lava','fragment'].includes(d.kind)) ||
    !Array.isArray(hazard.puddles) || hazard.puddles.length > 30 || !hazard.puddles.every(p =>
      bounded(p?.x,-21,arena.width) && bounded(p.y,-1000,arena.height) && p.width === 42 &&
      p.depth === 25 && bounded(p.life,0,4) && ['acid','lava'].includes(p.kind)))) return false;
  if (!Array.isArray(lastRobot) || lastRobot.length !== 2 || !lastRobot.every((value, team) =>
    integer(value, -1, arena.spawn[team].length - 1)
  )) return false;

  if (!Array.isArray(craters) || craters.length > MAX_TURNS * 40 + 80 || !craters.every(crater =>
    Array.isArray(crater) && crater.length === 3 && bounded(crater[0], -72, arena.width + 72) &&
    bounded(crater[1], -1000, arena.height + 28) && bounded(crater[2], 1, 130)
  )) return false;
  if (mines !== undefined && (!Array.isArray(mines) || mines.length > MAX_TURNS + 5 || !mines.every(mine =>
    bounded(mine?.x, 0, arena.width) && bounded(mine.y, -1000, arena.height) &&
    integer(mine.armsAt, 1, MAX_TURNS + 1) &&
    (mine.fuse === undefined || bounded(mine.fuse, 0, MINE_FUSE))
  ))) return false;
  if (supplies !== undefined && (!Array.isArray(supplies) || supplies.length > dropLimit || !supplies.every(supply =>
    bounded(supply?.x, 0, arena.width) && bounded(supply.y, -25, arena.height) &&
    (supply.dropX === undefined || bounded(supply.dropX, 0, arena.width)) &&
    (supply.descent === undefined || bounded(supply.descent, 0, (arena.height + 25) / 132 + 1)) &&
    (supply.kind === 'repair' || (supply.kind === 'ammo' && supply.weapon !== 'jetpack' && LIMITED_WEAPONS.includes(supply.weapon)))
  ))) return false;

  if (!bounded(aim?.angle, -85, 90) || !bounded(aim?.power, 10, 100) || !direction(aim.direction)) return false;
  if (aim.fuse !== undefined && !integer(aim.fuse, 1, 5)) return false;
  if (!WEAPON_IDS.includes(checkpoint.weapon) || !bounded(checkpoint.wind, -46, 46)) return false;
  if (!bounded(checkpoint.remaining, 0, checkpoint.turnSeconds ?? TURN_SECONDS) || !bounded(checkpoint.fuel, 0, MOVE_BUDGET)) return false;
  if (!bounded(checkpoint.settledFor, 0, 0.53) || !bounded(checkpoint.settlingTime, 0, 8.01)) return false;
  if (typeof checkpoint.status !== 'string' || checkpoint.status.length > 50) return false;
  if (phase !== 'projectile') return projectile === null;
  return !!projectile && projectile.shooter === activeId && projectile.weapon === checkpoint.weapon &&
    (projectile.target===undefined || validPoint(projectile.target)) &&
    (projectile.pulses===undefined || (projectile.weapon==='flame' && integer(projectile.pulses,0,3))) &&
    (projectile.arcDirection===undefined || direction(projectile.arcDirection)) &&
    typeof projectile.bounced === 'boolean' &&
    (projectile.fuse === undefined || (acceptsFuse(projectile.weapon) && integer(projectile.fuse, 1, 5))) &&
    bounded(projectile.age, 0, projectile.fuse ?? (projectile.weapon === 'slag' ? 3.2 : WEAPONS[projectile.weapon].fuse)) &&
    bounded(projectile.x, -72, arena.width + 72) && bounded(projectile.y, -1000, arena.height + 28) &&
    bounded(projectile.vx, -1000, 1000) && bounded(projectile.vy, -1000, 3000);
}

export class MatchSlot {
  private raw: string | null = null;

  constructor(private readonly storage: MatchStorage) {}

  read(random = Math.random): Battle | null {
    try {
      this.raw = this.storage.getItem(MATCH_KEY);
      const checkpoint = JSON.parse(this.raw ?? 'null') as BattleCheckpoint | null;
      if (checkpoint?.version !== 1) return null;
      const arena = [...ARENAS, SHIPYARD].find(candidate => candidate.id === checkpoint.arenaId);
      const size = Array.isArray(checkpoint.robots) ? checkpoint.robots.length / 2 : 0;
      if (!arena || ![2, 3, 4].includes(size)) return null;
      const base = arenaWithSquads(arena, size);
      if (checkpoint.layoutSeed !== undefined && !integer(checkpoint.layoutSeed,0,0xffffffff)) return null;
      const matchArena = checkpoint.layoutSeed === undefined ? base : (checkpoint.layoutVersion === 4 ? tacticalArena : checkpoint.layoutVersion === 3 ? (a: Arena, seed: number) => tacticalArena(a, seed, 3) : checkpoint.layoutVersion === 2 ? industrialArenaV2 : legacyArena)(base,checkpoint.layoutSeed);
      return validCheckpoint(checkpoint, matchArena) ? Battle.resume(checkpoint, matchArena, random) : null;
    } catch {
      return null;
    }
  }

  save(battle: Battle): WriteResult {
    const checkpoint = battle.checkpoint();
    return checkpoint ? this.write(JSON.stringify(checkpoint)) : 'unavailable';
  }

  clear(): WriteResult {
    return this.write(null);
  }

  private write(raw: string | null): WriteResult {
    try {
      if (this.storage.getItem(MATCH_KEY) !== this.raw) return 'superseded';
      if (raw === null) this.storage.removeItem(MATCH_KEY);
      else this.storage.setItem(MATCH_KEY, raw);
      this.raw = raw;
      return 'written';
    } catch {
      return 'unavailable';
    }
  }
}
