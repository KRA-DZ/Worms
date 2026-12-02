import { SCRAP_YARD, WEAPONS, type Arena, type Difficulty, type Direction, type Team, type WeaponId } from './content';
import { STEP, ROBOT_HEIGHT, advanceShot, damageAt, launch, type Aim, type Point, type Shot } from './ballistics';
import { Terrain, type Crater } from './terrain';

export const TURN_SECONDS = 28;
export const MOVE_BUDGET = 170;
export const MAX_TURNS = 26;
const BODY_HALF_WIDTH = 9;

export type Mode = 'ai' | 'local';
export type Phase = 'aim' | 'projectile' | 'settling' | 'finished';

export interface Robot extends Point {
  id: number;
  team: Team;
  hp: number;
  vx: number;
  vy: number;
  facing: Direction;
}

export type Effect =
  | { type: 'shot' | 'bounce' | 'jump' }
  | { type: 'blast'; x: number; y: number; weapon: WeaponId }
  | { type: 'damage'; x: number; y: number; value: number }
  | { type: 'fall'; team: Team };

type Ammo = Record<WeaponId, number>;
type LimitedAmmo = Omit<Ammo, 'bolt'>;

export interface BattleCheckpoint {
  version: 1;
  mode: Mode;
  arenaId: string;
  difficulty: Difficulty;
  robots: Robot[];
  ammo: [LimitedAmmo, LimitedAmmo];
  craters: Crater[];
  activeTeam: Team;
  activeId: number;
  lastRobot: [number, number];
  turn: number;
  wind: number;
  phase: Exclude<Phase, 'finished'>;
  remaining: number;
  fuel: number;
  aim: Aim;
  weapon: WeaponId;
  projectile: Shot | null;
  status: string;
  settledFor: number;
  settlingTime: number;
}

function fullAmmo(): Ammo {
  return { bolt: WEAPONS.bolt.charges, slag: WEAPONS.slag.charges, hammer: WEAPONS.hammer.charges };
}

export class Battle {
  readonly terrain: Terrain;
  readonly robots: Robot[];
  readonly ammo: [Ammo, Ammo] = [fullAmmo(), fullAmmo()];
  readonly effects: Effect[] = [];
  activeTeam: Team = 0;
  activeId = 0;
  turn = 1;
  wind = 0;
  phase: Phase = 'aim';
  remaining = TURN_SECONDS;
  fuel = MOVE_BUDGET;
  aim: Aim = { angle: 34, power: 64, direction: 1 };
  weapon: WeaponId = 'bolt';
  projectile: Shot | null = null;
  winner: Team | 'draw' | null = null;
  moveDirection: Direction | 0 = 0;
  status = '';
  private settledFor = 0;
  private settlingTime = 0;
  private readonly lastRobot: [number, number] = [0, -1];

  constructor(
    readonly mode: Mode,
    readonly arena: Arena = SCRAP_YARD,
    private readonly random = Math.random,
    readonly difficulty: Difficulty = 'normal',
  ) {
    this.terrain = new Terrain(arena);
    this.robots = arena.spawn.flatMap((starts, index) => {
      const team = index as Team;
      const facing = team === 0 ? 1 : -1;
      return starts.map((x, slot) => ({
        id: team * arena.spawn[0].length + slot,
        team,
        x,
        y: this.terrain.surface(x),
        vx: 0,
        vy: 0,
        hp: 100,
        facing,
      }));
    });
    this.rollWind();
  }

  get active(): Robot {
    return this.robots[this.activeId];
  }

  checkpoint(): BattleCheckpoint | null {
    if (this.phase === 'finished') return null;
    return {
      version: 1,
      mode: this.mode,
      arenaId: this.arena.id,
      difficulty: this.difficulty,
      robots: this.robots.map(robot => ({ ...robot })),
      ammo: [
        { slag: this.ammo[0].slag, hammer: this.ammo[0].hammer },
        { slag: this.ammo[1].slag, hammer: this.ammo[1].hammer },
      ],
      craters: [...this.terrain.craters],
      activeTeam: this.activeTeam,
      activeId: this.activeId,
      lastRobot: [...this.lastRobot],
      turn: this.turn,
      wind: this.wind,
      phase: this.phase,
      remaining: this.remaining,
      fuel: this.fuel,
      aim: { ...this.aim },
      weapon: this.weapon,
      projectile: this.projectile && { ...this.projectile },
      status: this.status,
      settledFor: this.settledFor,
      settlingTime: this.settlingTime,
    };
  }

  static resume(checkpoint: BattleCheckpoint, arena: Arena, random = Math.random): Battle {
    const battle = new Battle(checkpoint.mode, arena, random, checkpoint.difficulty);
    for (const [x, y, radius] of checkpoint.craters) battle.terrain.carve(x, y, radius);
    checkpoint.robots.forEach(({ id, team, hp, x, y, vx, vy, facing }, index) => {
      battle.robots[index] = { id, team, hp, x, y, vx, vy, facing };
    });
    for (const team of [0, 1] as const) {
      battle.ammo[team].slag = checkpoint.ammo[team].slag;
      battle.ammo[team].hammer = checkpoint.ammo[team].hammer;
      battle.lastRobot[team] = checkpoint.lastRobot[team];
    }
    battle.activeTeam = checkpoint.activeTeam;
    battle.activeId = checkpoint.activeId;
    battle.turn = checkpoint.turn;
    battle.wind = checkpoint.wind;
    battle.phase = checkpoint.phase;
    battle.remaining = checkpoint.remaining;
    battle.fuel = checkpoint.fuel;
    battle.aim = { ...checkpoint.aim };
    battle.weapon = checkpoint.weapon;
    battle.projectile = checkpoint.projectile && { ...checkpoint.projectile };
    battle.status = checkpoint.status;
    battle.settledFor = checkpoint.settledFor;
    battle.settlingTime = checkpoint.settlingTime;
    return battle;
  }

  totalHp(team: Team): number {
    return this.robots.reduce((sum, robot) => sum + (robot.team === team ? robot.hp : 0), 0);
  }

  setAim(change: Partial<Aim>): void {
    if (this.phase !== 'aim') return;
    if (change.angle !== undefined) this.aim.angle = Math.max(5, Math.min(87, change.angle));
    if (change.power !== undefined) this.aim.power = Math.max(10, Math.min(100, change.power));
    if (change.direction !== undefined) {
      this.aim.direction = change.direction;
      this.active.facing = change.direction;
    }
  }

  select(weapon: WeaponId): void {
    if (this.phase === 'aim' && this.ammo[this.activeTeam][weapon] > 0) this.weapon = weapon;
  }

  jump(): void {
    if (this.phase !== 'aim' || this.fuel < 22 || !this.grounded(this.active)) return;
    this.fuel -= 22;
    this.active.vy = -218;
    this.effects.push({ type: 'jump' });
  }

  fire(): boolean {
    if (this.phase !== 'aim' || this.ammo[this.activeTeam][this.weapon] <= 0 || this.active.hp <= 0) return false;
    this.ammo[this.activeTeam][this.weapon]--;
    this.projectile = launch(this.active, this.aim, this.weapon);
    this.moveDirection = 0;
    this.phase = 'projectile';
    this.status = 'Снаряд в полёте';
    this.effects.push({ type: 'shot' });
    return true;
  }

  step(): void {
    if (this.phase === 'finished') return;

    if (this.phase === 'aim' && this.moveDirection !== 0 && this.fuel > 0) {
      const distance = Math.min(116 * STEP, this.fuel);
      this.setAim({ direction: this.moveDirection });
      if (this.moveX(this.active, distance * this.moveDirection)) this.fuel -= distance;
    }
    for (const robot of this.robots) if (robot.hp > 0) this.stepRobot(robot);

    if (this.phase === 'aim') {
      if (this.active.hp <= 0) {
        this.settle('Робот выбыл');
      } else {
        this.remaining = Math.max(0, this.remaining - STEP);
        if (this.remaining === 0) this.settle('Время вышло');
      }
    } else if (this.phase === 'projectile' && this.projectile) {
      const result = advanceShot(this.projectile, this.terrain, this.robots, this.wind);
      if (result === 'bounce') this.effects.push({ type: 'bounce' });
      if (result === 'impact') {
        this.explode(this.projectile, this.projectile.weapon);
        this.settle('Разбираем завалы');
      } else if (result === 'miss') {
        this.settle('Мимо');
      }
    } else if (this.phase === 'settling') {
      this.settlingTime += STEP;
      const atRest = this.robots.every(robot => robot.hp <= 0 || (this.grounded(robot) && Math.abs(robot.vx) < 5));
      this.settledFor = atRest ? this.settledFor + STEP : 0;
      if (this.settledFor >= 0.52 || this.settlingTime >= 2.6) this.nextTurn();
    }
  }

  private settle(status: string): void {
    this.projectile = null;
    this.moveDirection = 0;
    this.phase = 'settling';
    this.status = status;
    this.settledFor = 0;
    this.settlingTime = 0;
  }

  private explode(point: Point, weapon: WeaponId): void {
    this.terrain.carve(point.x, point.y, WEAPONS[weapon].radius * 0.70);
    this.effects.push({ type: 'blast', x: point.x, y: point.y, weapon });
    for (const robot of this.robots) {
      if (robot.hp <= 0) continue;
      const damage = Math.min(robot.hp, damageAt(point, robot, weapon));
      if (damage === 0) continue;
      robot.hp -= damage;
      const side = robot.x >= point.x ? 1 : -1;
      robot.vx = side * (44 + damage * 2.5);
      robot.vy = -55 - damage * 1.6;
      this.effects.push({ type: 'damage', x: robot.x, y: robot.y - ROBOT_HEIGHT, value: damage });
    }
  }

  private nextTurn(): void {
    const copper = this.totalHp(0);
    const steel = this.totalHp(1);
    if (copper === 0 || steel === 0 || this.turn === MAX_TURNS) {
      this.winner = copper === steel ? 'draw' : copper > steel ? 0 : 1;
      this.phase = 'finished';
      return;
    }

    this.turn++;
    this.activeTeam = this.activeTeam === 0 ? 1 : 0;
    const team = this.robots.filter(robot => robot.team === this.activeTeam);
    let position = this.lastRobot[this.activeTeam];
    do {
      position = (position + 1) % team.length;
    } while (team[position].hp <= 0);

    const next = team[position];
    this.lastRobot[this.activeTeam] = position;
    this.activeId = next.id;
    this.weapon = 'bolt';
    this.aim = { angle: 34, power: 64, direction: next.team === 0 ? 1 : -1 };
    next.facing = this.aim.direction;
    this.remaining = TURN_SECONDS;
    this.fuel = MOVE_BUDGET;
    this.phase = 'aim';
    this.status = '';
    this.rollWind();
  }

  private rollWind(): void {
    this.wind = Math.round((this.random() - 0.5) * 92);
  }

  private collision(x: number, feet: number): boolean {
    for (const dx of [-BODY_HALF_WIDTH, 0, BODY_HALF_WIDTH]) {
      for (const dy of [1, 20, ROBOT_HEIGHT - 5]) {
        if (this.terrain.solid(x + dx, feet - dy)) return true;
      }
    }
    return false;
  }

  private grounded(robot: Robot): boolean {
    return robot.vy >= 0 && this.collision(robot.x, robot.y + 2.1);
  }

  private moveX(robot: Robot, distance: number): boolean {
    const x = Math.max(13, Math.min(this.arena.width - 13, robot.x + distance));
    if (x === robot.x) return false;
    const maxRise = this.grounded(robot) ? 8 : 0;
    for (let rise = 0; rise <= maxRise; rise++) {
      if (!this.collision(x, robot.y - rise)) {
        robot.x = x;
        robot.y -= rise;
        return true;
      }
    }
    return false;
  }

  private stepRobot(robot: Robot): void {
    if (Math.abs(robot.vx) > 0.1) {
      if (!this.moveX(robot, robot.vx * STEP)) robot.vx = 0;
      robot.vx *= this.grounded(robot) ? 0.87 : 0.99;
    }
    if (this.grounded(robot) && robot.vy >= 0) {
      robot.vy = 0;
      return;
    }

    robot.vy = Math.min(540, robot.vy + 570 * STEP);
    const travel = robot.vy * STEP;
    const slices = Math.max(1, Math.ceil(Math.abs(travel) / 2));
    for (let index = 0; index < slices; index++) {
      const y = robot.y + travel / slices;
      if (this.collision(robot.x, y)) {
        robot.vy = 0;
        break;
      }
      robot.y = y;
    }
    if (robot.y > this.arena.height + 28) {
      robot.hp = 0;
      this.effects.push({ type: 'fall', team: robot.team });
    }
  }
}
