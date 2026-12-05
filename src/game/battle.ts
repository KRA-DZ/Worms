import { BattleHazards, type HazardCheckpoint } from './battle-hazards';
import { DEFAULT_STYLES, restoreStyles, type TeamStyles } from './characters';
import { targetsFromAbove, LIMITED_WEAPONS, SCRAP_YARD, WEAPONS, WEAPON_IDS, type Arena, type Difficulty, type Direction, type Team, type WeaponId } from './content';
import { STEP, ROBOT_HEIGHT, advanceShot, damageAt, launch, type Aim, type Point, type Shot } from './ballistics';
import { Terrain, type Crater } from './terrain';
import { MINE_TRIGGER, REPAIR_HP, SUPPLY_INTERVAL, blastPoints, type Mine, type Supply } from './arena-items';

export const TURN_SECONDS = 45;
export const RETREAT_SECONDS = 4;
export const MOVE_BUDGET = 170;
export const MAX_TURNS = 26;
export const BOOST_COST = 56;
const BODY_HALF_WIDTH = 9;
const JUMP_GRACE = .14;

export type Mode = 'ai' | 'local';
export type Phase = 'aim' | 'drilling' | 'projectile' | 'settling' | 'finished';

export interface Robot extends Point {
  id: number;
  team: Team;
  hp: number;
  vx: number;
  vy: number;
  jumpSpeed?: number;
  tumbling: boolean;
  spin: number;
  facing: Direction;
}

export type Effect =
  | { type: 'shot' | 'bounce' | 'land' | 'tick' }
  | { type: 'jump'; backflip?: boolean }
  | { type: 'blast'; x: number; y: number; weapon: WeaponId; origin?: Point }
  | { type: 'damage'; x: number; y: number; value: number }
  | { type: 'supply'; x: number; y: number; text: string }
  | { type: 'fall'; team: Team; x: number; y: number };

type Ammo = Record<WeaponId, number>;
type LimitedAmmo = Pick<Ammo, 'slag' | 'hammer'> & Partial<Omit<Ammo, 'bolt' | 'slag' | 'hammer'>>;

export interface BattleCheckpoint {
  version: 1;
  teamStyles?: TeamStyles;
  turnSeconds?: number;
  layoutSeed?: number;
  layoutVersion?: Arena['layoutVersion'];
  hazards?: HazardCheckpoint;
  barrels?: Point[];
  retreat?: number;
  blastPause?: number;
  drillSteps?: number;
  drillTime?: number;
  mode: Mode;
  arenaId: string;
  difficulty: Difficulty;
  robots: Robot[];
  ammo: [LimitedAmmo, LimitedAmmo];
  craters: Crater[];
  supplies?: Supply[];
  mines?: Mine[];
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
  return Object.fromEntries(WEAPON_IDS.map(id => [id, WEAPONS[id].charges])) as Ammo;
}

function limitedAmmo(ammo: Ammo): LimitedAmmo {
  return Object.fromEntries(LIMITED_WEAPONS.map(id => [id, ammo[id]])) as LimitedAmmo;
}

export class Battle {
  readonly terrain: Terrain;
  readonly robots: Robot[];
  readonly ammo: [Ammo, Ammo] = [fullAmmo(), fullAmmo()];
  readonly hazards = new BattleHazards();
  coyoteTimer = JUMP_GRACE;
  jumpBufferTimer = 0;
  private bufferedBackflip = false;
  readonly effects: Effect[] = [];
  readonly supplies: Supply[] = [];
  readonly mines: Mine[] = [];
  readonly barrels: Point[];
  activeTeam: Team = 0;
  activeId = 0;
  turn = 1;
  wind = 0;
  phase: Phase = 'aim';
  remaining: number;
  retreat = 0;
  drillTime = 0;
  drillSteps = 0;
  inventoryOpen = false;
  private blastPause = 0;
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
    readonly teamStyles: TeamStyles = DEFAULT_STYLES,
    readonly turnSeconds = TURN_SECONDS,
  ) {
    this.remaining = turnSeconds;
    this.terrain = new Terrain(arena);
    this.barrels = (arena.barrelSites ?? []).map(x => ({x, y:this.terrain.surface(x)}));
    this.robots = arena.spawn.flatMap((starts, index) => {
      const team = index as Team;
      const facing = team === 0 ? 1 : -1;
      return starts.map((x, slot) => ({
        id: team * arena.spawn[0].length + slot,
        team,
        x,
        y: this.terrain.surface(x, arena.spawnDepth?.[x]),
        spin: 0, tumbling: false,
        vx: 0,
        vy: 0,
        hp: 100,
        facing,
      }));
    });
    if (arena.layoutSeed !== undefined) {
      for (const robot of this.robots) robot.facing = this.enemyDirection(robot);
      this.aim.direction = this.active.facing;
    }
    this.rollWind();
  }

  private enemyDirection(actor: Robot): Direction {
    const foes = this.robots.filter(r=>r.team !== actor.team && r.hp > 0);
    const distance = (r: Robot) => Math.hypot(r.x-actor.x,r.y-actor.y);
    const nearest = foes.sort((a,b)=>distance(a)-distance(b))[0];
    return nearest && nearest.x < actor.x ? -1 : 1;
  }

  get active(): Robot {
    return this.robots[this.activeId];
  }

  checkpoint(): BattleCheckpoint | null {
    if (this.phase === 'finished') return null;
    return {
      version: 1,
      hazards: {clock:this.hazards.clock,droplets:this.hazards.droplets.map(d=>({...d})),puddles:this.hazards.puddles.map(p=>({...p}))},
      barrels: this.barrels.map(b => ({...b})), layoutVersion:this.arena.layoutVersion,
      turnSeconds: this.turnSeconds, layoutSeed: this.arena.layoutSeed, retreat: this.retreat, blastPause: this.blastPause,
      drillSteps: this.drillSteps, drillTime: this.drillTime,
      teamStyles: this.teamStyles,
      mode: this.mode,
      arenaId: this.arena.id,
      difficulty: this.difficulty,
      robots: this.robots.map(robot => ({ ...robot })),
      ammo: [limitedAmmo(this.ammo[0]), limitedAmmo(this.ammo[1])],
      craters: [...this.terrain.craters],
      supplies: this.supplies.map(supply => ({ ...supply })),
      mines: this.mines.map(mine => ({ ...mine })),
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
    const battle = new Battle(checkpoint.mode, arena, random, checkpoint.difficulty, restoreStyles(checkpoint.teamStyles), checkpoint.turnSeconds);
    battle.retreat = checkpoint.retreat ?? 0;
    battle.blastPause = checkpoint.blastPause ?? 0;
    battle.drillTime = checkpoint.drillTime ?? 0;
    battle.drillSteps = checkpoint.drillSteps ?? 0;
    for (const [x, y, radius] of checkpoint.craters) battle.terrain.carve(x, y, radius);
    if (checkpoint.barrels) battle.barrels.splice(0,battle.barrels.length,...checkpoint.barrels.map(b => ({...b})));
    if (checkpoint.hazards) {
      battle.hazards.clock = checkpoint.hazards.clock;
      battle.hazards.droplets.push(...checkpoint.hazards.droplets.map(d=>({...d})));
      battle.hazards.puddles.push(...checkpoint.hazards.puddles.map(p=>({...p})));
    }
    checkpoint.robots.forEach((robot, index) => {
      battle.robots[index] = {...robot,tumbling:robot.tumbling ?? false,spin:robot.spin ?? 0};
    });
    for (const team of [0, 1] as const) {
      for (const id of LIMITED_WEAPONS) battle.ammo[team][id] = checkpoint.ammo[team][id] ?? WEAPONS[id].charges;
      battle.lastRobot[team] = checkpoint.lastRobot[team];
    }
    battle.supplies.push(...(checkpoint.supplies ?? []).map(supply => ({ ...supply })));
    battle.mines.push(...(checkpoint.mines ?? []).map(mine => ({ ...mine })));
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
    if (change.fuse !== undefined) this.aim.fuse = Math.min(5, Math.max(1, Math.round(change.fuse)));
    if (change.angle !== undefined) this.aim.angle = Math.max(-85, Math.min(90, change.angle));
    if (change.power !== undefined) this.aim.power = Math.max(10, Math.min(100, change.power));
    if (change.direction !== undefined) {
      this.aim.direction = change.direction;
      this.active.facing = change.direction;
    }
  }

  select(weapon: WeaponId): void {
    if (this.phase !== 'aim' || this.ammo[this.activeTeam][weapon] <= 0) return;
    this.weapon = weapon;
    this.setAim({ angle: this.aim.angle });
  }

  get canMove(): boolean {
    return this.active.hp > 0 && !this.inventoryOpen && (this.phase === 'aim' || this.retreat > 0);
  }

  get waterY(): number { return this.arena.height - 24; }

  private startRetreat(): void {
    this.retreat = RETREAT_SECONDS;
    this.fuel = Math.max(this.fuel, 130);
    this.effects.push({ type: 'tick' });
  }

  jump(backflip = false): void {
    if (!this.canMove) return;
    this.bufferedBackflip = backflip;
    this.jumpBufferTimer = JUMP_GRACE;
    this.tryJump();
  }

  private tryJump(): void {
    if (!this.canMove || !this.jumpBufferTimer || this.active.tumbling ||
        (!this.grounded(this.active) && (this.coyoteTimer <= 0 || this.active.vy < 0))) return;
    const backflip = this.bufferedBackflip;
    this.jumpBufferTimer = this.coyoteTimer = 0;
    this.active.vx = this.active.facing * (backflip ? -78 : 236);
    this.active.vy = backflip ? -475 : -406;
    this.active.jumpSpeed = -this.active.vy;
    this.effects.push({ type: 'jump', backflip });
  }

  boost(): void {
    if (!this.canMove || this.fuel < BOOST_COST || !this.grounded(this.active)) return;
    this.fuel -= BOOST_COST;
    this.active.vx = this.aim.direction * 190;
    this.active.vy = -320;
    this.effects.push({ type: 'jump' });
  }

  skip(): void {
    if (this.phase === 'aim') this.settle('Ход пропущен');
  }

  fire(): boolean {
    if (this.inventoryOpen || this.phase !== 'aim' || this.ammo[this.activeTeam][this.weapon] <= 0 || this.active.hp <= 0) return false;
    this.ammo[this.activeTeam][this.weapon]--;
    if (this.weapon === 'drill') {
      this.phase = 'drilling';
      this.drillTime = this.drillSteps = 0;
      this.moveDirection = 0;
      this.effects.push({ type: 'shot' });
      return true;
    }
    this.startRetreat();
    if (this.weapon === 'bat' || this.weapon === 'prod') {
      this.strike(this.weapon);
      this.settle('После удара');
      this.effects.push({ type: 'shot' });
      return true;
    }
    this.projectile = launch(this.active, this.aim, this.weapon, this.arena.width);
    this.moveDirection = 0;
    this.phase = 'projectile';
    this.status = targetsFromAbove(this.weapon) ? 'Удар сверху' : this.weapon === 'scarab' ? 'Скарабей на подходе' : 'Снаряд в полёте';
    this.effects.push({ type: 'shot' });
    return true;
  }

  private strike(weapon: 'prod' | 'bat'): void {
    const actor = this.active, dir = this.aim.direction;
    const target = this.robots.filter(other => other !== actor && other.hp > 0 &&
      (other.x-actor.x)*dir >= 0 && Math.abs(other.x-actor.x) <= WEAPONS[weapon].radius &&
      Math.abs(other.y-actor.y) < 34).sort((a,b) => Math.abs(a.x-actor.x)-Math.abs(b.x-actor.x))[0];
    if (!target) return;
    const length = Math.max(1, Math.ceil(Math.hypot(target.x-actor.x,target.y-actor.y)/3));
    for (let i=1;i<length;i++) {
      if (this.terrain.solid(actor.x+(target.x-actor.x)*i/length,actor.y-20+(target.y-actor.y)*i/length)) return;
    }
    delete target.jumpSpeed;
    target.tumbling = true;
    target.vx = dir * (weapon === 'prod' ? 210 : 460);
    target.vy = weapon === 'prod' ? -110 : -360;
    if (weapon === 'bat') {
      const damage = Math.min(target.hp,WEAPONS.bat.damage);
      target.hp -= damage;
      this.effects.push({type:'damage',x:target.x,y:target.y-24,value:damage});
    }
  }

  private drill(): void {
    this.drillTime += STEP;
    // Discrete overlapping cuts keep the collision mask and saved tunnel identical.
    if (this.drillSteps < 25 && this.drillTime >= this.drillSteps / 10) {
      const actor = this.active, a = this.aim.angle*Math.PI/180;
      const dx = this.aim.direction*Math.cos(a), dy = -Math.sin(a);
      const x = Math.max(15,Math.min(this.arena.width-15,actor.x+dx*9));
      const y = Math.max(32,actor.y+dy*9);
      this.terrain.carve(x+dx*10,y-21+dy*9,34);
      Object.assign(actor,{x,y,vx:0,vy:0});
      this.drillSteps++;
    }
    if (this.active.y >= this.waterY) this.drown(this.active);
    else if (this.drillTime >= 2.5) {
      this.settle('Проход готов');
      this.startRetreat();
    }
  }

  step(): void {
    if (this.phase === 'finished') return;

    this.blastPause = Math.max(0,this.blastPause-STEP);
    if (this.retreat > 0) {
      const second = Math.ceil(this.retreat);
      this.retreat = Math.max(0,this.retreat-STEP);
      if (this.retreat > 0 && Math.ceil(this.retreat) < second) this.effects.push({type:'tick'});
    }
    this.coyoteTimer = this.grounded(this.active) ? JUMP_GRACE : Math.max(0,this.coyoteTimer-STEP);
    this.tryJump();
    this.jumpBufferTimer = this.canMove ? Math.max(0,this.jumpBufferTimer-STEP) : 0;
    if (this.canMove && !this.active.tumbling && this.moveDirection !== 0) {
      const distance = 116 * STEP;
      this.active.facing = this.moveDirection;
      if (this.phase === 'aim') this.setAim({ direction: this.moveDirection });
      this.moveX(this.active, distance * this.moveDirection);
    }
    for (const robot of this.robots) if (robot.hp > 0 && !(this.phase === 'drilling' && robot === this.active)) this.stepRobot(robot);
    for (const barrel of [...this.barrels]) {
      if (!this.terrain.solid(barrel.x,barrel.y+1)) barrel.y = Math.min(barrel.y+200*STEP,this.terrain.surface(barrel.x,barrel.y));
      if (barrel.y >= this.waterY) this.barrels.splice(this.barrels.indexOf(barrel),1);
    }
    this.hazards.step(this);
    this.stepMines();
    this.stepSupplies();

    if (this.phase === 'drilling') this.drill();
    else if (this.phase === 'aim') {
      if (this.active.hp <= 0) {
        this.settle('Робот выбыл');
      } else if (this.totalHp(this.activeTeam === 0 ? 1 : 0) === 0) {
        this.settle('Команда выбыла');
      } else if (!this.inventoryOpen && this.blastPause === 0) {
        this.remaining = Math.max(0, this.remaining - STEP);
        if (this.remaining === 0) this.settle('Время вышло');
      }
    } else if (this.phase === 'projectile' && this.projectile) {
      let result = advanceShot(this.projectile, this.terrain, this.robots, this.wind);
      const shot = this.projectile;
      const barrel = this.barrels.find(b => Math.abs(b.x-shot.x) <= 14 && Math.abs(b.y-17-shot.y) <= 17);
      if (barrel && shot.weapon !== 'slag' && shot.weapon !== 'cluster') {
        this.ignite(barrel);
        result = 'impact';
      }
      if (result === 'bounce') this.effects.push({ type: 'bounce' });
      if (result === 'impact') {
        if (this.projectile.weapon === 'mine') {
          const x = Math.max(12, Math.min(this.arena.width - 12, this.projectile.x));
          this.mines.push({ x, y: Math.min(this.projectile.y, this.terrain.surface(x, this.projectile.y)), armsAt: this.turn + 1 });
          this.settle('Мина установлена');
        } else {
          const weapon = this.projectile.weapon;
          const origin = weapon === 'prism'
            ? launch(this.active, this.aim, weapon, this.arena.width)
            : this.projectile;
          if (weapon === 'cluster' || weapon === 'toaster' || weapon === 'air') {
            this.hazards.burst(shot.x,shot.y,weapon === 'cluster' ? 'fragment' : weapon === 'air' ? 'lava' : 'acid');
            this.explode(shot,weapon,origin);
          } else {
            for (const impact of blastPoints(weapon, shot, this.terrain)) this.explode(impact,weapon,origin);
          }
          this.settle('Разбираем завалы');
        }
      } else if (result === 'miss') {
        this.settle('Мимо');
      }
    } else if (this.phase === 'settling' && this.retreat === 0 && !this.hazards.droplets.length) {
      this.settlingTime += STEP;
      const atRest = this.robots.every(robot => robot.hp <= 0 || (this.grounded(robot) && Math.abs(robot.vx) < 5));
      this.settledFor = atRest ? this.settledFor + STEP : 0;
      if (this.settledFor >= 0.52 || this.settlingTime >= 2.6) this.nextTurn();
    }
  }

  private settle(status: string): void {
    this.projectile = null;
    if (!this.retreat) this.moveDirection = 0;
    this.phase = 'settling';
    this.status = status;
    this.settledFor = 0;
    this.settlingTime = 0;
  }

  detonateFragment(point: Point): void {
    this.explode(point,'cluster',undefined,.48);
  }

  private explode(point: Point, weapon: WeaponId, origin?: Point, scale = 1): void {
    this.blastPause = .62;
    const pulling = weapon === 'magnet';
    this.terrain.carve(point.x, point.y, WEAPONS[weapon].radius * scale * (pulling ? 0.3 : 0.7));
    this.effects.push({ type: 'blast', x: point.x, y: point.y, weapon, origin });
    for (const robot of this.robots) {
      if (robot.hp <= 0) continue;
      const damage = Math.min(robot.hp, Math.round(damageAt(point, robot, weapon)*scale));
      if (damage === 0) continue;
      delete robot.jumpSpeed;
      robot.hp -= damage;
      if (robot === this.active) this.interruptMovement();
      if (weapon === 'frost') {
        robot.vx = 0;
        robot.vy = 0;
        robot.tumbling = false;
      } else {
        robot.tumbling = true;
        const side = robot.x >= point.x ? 1 : -1;
        robot.vx = pulling ? -side * (96 + damage * 3.8) : side * (44 + damage * 2.5);
        robot.vy = (pulling ? -88 : -55) - damage * 1.6;
      }
      this.effects.push({ type: 'damage', x: robot.x, y: robot.y - ROBOT_HEIGHT, value: damage });
    }
    const near = this.barrels.filter(b => Math.hypot(b.x-point.x,b.y-17-point.y) <= WEAPONS[weapon].radius);
    for (const barrel of near) if (this.barrels.includes(barrel)) this.ignite(barrel);
  }

  private ignite(barrel: Point): void {
    this.barrels.splice(this.barrels.indexOf(barrel),1);
    this.explode({x:barrel.x,y:barrel.y-17}, 'hammer');
  }

  private stepMines(): void {
    for (let index = this.mines.length - 1; index >= 0; index--) {
      const mine = this.mines[index];
      const floor = this.terrain.surface(mine.x, mine.y);
      mine.y = Math.min(floor, mine.y + 240 * STEP);
      if (mine.y >= this.arena.height) {
        this.mines.splice(index, 1);
      } else if (mine.y === floor && this.turn >= mine.armsAt && this.robots.some(robot =>
        robot.hp > 0 && Math.abs(robot.x - mine.x) <= MINE_TRIGGER && Math.abs(robot.y - mine.y) < 22
      )) {
        this.mines.splice(index, 1);
        this.explode({ x: mine.x, y: mine.y - 7 }, 'mine');
      }
    }
  }

  private stepSupplies(): void {
    const robot = this.active;
    for (let index = this.supplies.length - 1; index >= 0; index--) {
      const supply = this.supplies[index];
      let floor = this.terrain.surface(supply.x, supply.y);
      if (supply.y < floor) {
        supply.x = Math.max(18, Math.min(this.arena.width - 18, supply.x + this.wind * 0.17 * STEP));
        floor = this.terrain.surface(supply.x, supply.y);
        supply.y = Math.min(floor, supply.y + 132 * STEP);
      }
      if (supply.y >= this.arena.height) {
        this.supplies.splice(index, 1);
      } else if (this.phase === 'aim' && robot.hp > 0 && supply.y === floor &&
        Math.abs(robot.x - supply.x) <= 23 && Math.abs(robot.y - supply.y) < 24) {
        const repair = Math.min(REPAIR_HP, 100 - robot.hp);
        if (supply.kind === 'repair' && repair === 0) continue;
        if (supply.kind === 'ammo') this.ammo[robot.team][supply.weapon]++;
        else robot.hp += repair;
        this.supplies.splice(index, 1);
        const text = supply.kind === 'ammo' ? `+1 · ${WEAPONS[supply.weapon].name}` : `+${repair} прочности`;
        this.effects.push({ type: 'supply', x: robot.x, y: robot.y - ROBOT_HEIGHT, text });
      }
    }
  }

  private dropSupply(): void {
    const width = this.arena.width;
    const inward = this.active.x < width / 2 ? 1 : -1;
    const x = Math.max(18, Math.min(width - 18, this.active.x + inward * (66 + 42 * this.random())));
    const drop = Math.floor(this.turn / SUPPLY_INTERVAL);
    const weapon = LIMITED_WEAPONS[Math.min(LIMITED_WEAPONS.length - 1, Math.floor(this.random() * LIMITED_WEAPONS.length))];
    this.supplies.push(drop % 2 === 1 ? { x, y: -25, kind: 'ammo', weapon } : { x, y: -25, kind: 'repair' });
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
    this.coyoteTimer = this.jumpBufferTimer = 0;
    this.weapon = 'bolt';
    this.aim = { angle: 34, power: 64, direction: this.enemyDirection(next) };
    next.facing = this.aim.direction;
    this.remaining = this.turnSeconds;
    this.fuel = MOVE_BUDGET;
    this.phase = 'aim';
    this.moveDirection = 0;
    this.status = '';
    this.rollWind();
    if (this.turn % SUPPLY_INTERVAL === 0) this.dropSupply();
  }

  private rollWind(): void {
    this.wind = Math.round((this.random() - 0.5) * 92) || 0;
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
    const maxRise = this.grounded(robot) ? Math.ceil(Math.tan(65*Math.PI/180) * Math.max(this.arena.cellSize, Math.abs(distance)) / this.arena.cellSize) * this.arena.cellSize : 0;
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
      if (!this.moveX(robot, robot.vx * STEP)) robot.vx *= robot.tumbling ? -.52 : 0;
      robot.vx *= this.grounded(robot) ? robot.tumbling ? .965 : .87 : robot.jumpSpeed ? 0.997 : 0.99;
    }
    this.bumpUnits(robot);
    if (robot.tumbling) {
      robot.spin = (robot.spin + robot.vx*STEP/16) % (2*Math.PI);
      if (this.grounded(robot) && Math.abs(robot.vx) < 10 && robot.vy < 15) robot.tumbling = false;
    }
    if (!robot.tumbling) robot.spin *= .8;
    if (robot.y >= this.waterY) { this.drown(robot); return; }
    if (this.grounded(robot) && robot.vy >= 0) {
      this.land(robot);
      return;
    }

    robot.vy = Math.min(540, robot.vy + 570 * STEP);
    const travel = robot.vy * STEP;
    const slices = Math.max(1, Math.ceil(Math.abs(travel) / 2));
    for (let index = 0; index < slices; index++) {
      const y = robot.y + travel / slices;
      if (this.collision(robot.x, y)) {
        if (robot.vy < 0) robot.vy = 0;
        else this.land(robot);
        break;
      }
      robot.y = y;
    }
    if (robot.y >= this.waterY) this.drown(robot);
  }

  private bumpUnits(robot: Robot): void {
    for (const other of this.robots) {
      if (other === robot || other.hp <= 0 || Math.abs(robot.y-other.y) >= 29) continue;
      const dx = other.x-robot.x;
      const overlap = 18-Math.abs(dx);
      if (overlap <= 0) continue;
      const side = Math.sign(dx) || (robot.id < other.id ? 1 : -1);
      const closing = side*(robot.vx-other.vx);
      const toward = robot === this.active && this.canMove && this.moveDirection === side;
      if (!this.moveX(other,side*overlap*.5)) this.moveX(robot,-side*overlap);
      else this.moveX(robot,-side*overlap*.5);
      const impulse = side*Math.max(toward ? 34 : 0,closing*.78);
      robot.vx -= impulse;
      other.vx += impulse;
      if (Math.abs(impulse)>100) other.tumbling = true;
    }
  }

  private interruptMovement(): void {
    this.retreat = 0;
    this.moveDirection = 0;
    if (this.phase === 'aim' || this.phase === 'drilling') this.settle('Ход прерван');
  }

  private land(robot: Robot): void {
    const incoming = robot.vy;
    const impact = Math.sqrt(Math.max(0,robot.vy ** 2 - (robot.jumpSpeed ?? 0) ** 2));
    delete robot.jumpSpeed;
    robot.vy = 0;
    if (impact < 335) {
      if (robot.tumbling && incoming > 72) robot.vy = -incoming*.34;
      return;
    }
    const damage = Math.min(robot.hp, 5 + Math.floor((impact-335)*.31));
    robot.hp -= damage;
    robot.tumbling = true;
    robot.vy = -impact*.26;
    this.effects.push({type:'land'},{type:'damage',x:robot.x,y:robot.y-28,value:damage});
    if (robot === this.active) this.interruptMovement();
  }

  private drown(robot: Robot): void {
    robot.hp = 0;
    this.effects.push({type:'fall',team:robot.team,x:robot.x,y:this.waterY});
    if (robot === this.active) this.interruptMovement();
  }
}
