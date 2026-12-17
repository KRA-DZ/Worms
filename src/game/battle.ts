import { BattleHazards, type HazardCheckpoint } from './battle-hazards';
import { DEFAULT_STYLES, restoreStyles, type CharacterId, type TeamStyles } from './characters';
import { targetsFromAbove, LIMITED_WEAPONS, SCRAP_YARD, WEAPONS, WEAPON_IDS, type Arena, type Difficulty, type Direction, type Team, type WeaponId } from './content';
import { STEP, ROBOT_HEIGHT, JETPACK_FUEL, jetpackVelocity, advanceShot, damageAt, launch, type Aim, type Point, type Shot } from './ballistics';
import { Terrain, type Crater } from './terrain';
import { MINE_TRIGGER, MINE_FUSE, REPAIR_HP, MIN_SUPPLY_INTERVAL, MAX_SUPPLY_INTERVAL, blastPoints, type Mine, type Supply } from './arena-items';

export const TURN_SECONDS = 45;
export const MATCH_SECONDS = 300;
export const WATER_RISE = 28;
const SUPPLY_WEAPONS = ['hammer', 'air', 'cluster', 'stamp'] as const;
export const RETREAT_SECONDS = 4;
export const MOVE_BUDGET = 170;
export const MAX_TURNS = 26;
export const BOOST_COST = 56;
export const MAX_FALL_SPEED = 680;
const BODY_HALF_WIDTH = 9;
const STEP_UP = 12;
const SIDE_CLEARANCE = 1.5;
const BARREL_CONTACT_MARGIN = 8;
const JUMP_GRACE = .14;
const SAFE_DROP = 190;
const GRAVITY = 850;
const DEATH_FUSE = .6;
const DAMAGE_PAUSE = .85;
const CRASH_SPEED = 205;
const LAST_WORDS = ['Увидимся!', 'Сюрприз!', 'Я ещё вернусь!'] as const;

interface Barrel extends Point { vx?: number; vy?: number }

export type Mode = 'ai' | 'local';
export type Phase = 'aim' | 'drilling' | 'projectile' | 'settling' | 'finished';

export interface Robot extends Point {
  id: number;
  team: Team;
  hp: number;
  vx: number;
  vy: number;
  frozen?: boolean;
  burning?: number;
  jumpSpeed?: number;
  fallStartY?: number;
  turnDamage?: number;
  damageDealt?: number;
  playerDamage?: number;
  playerElimination?: boolean;
  playerDrowning?: boolean;
  deathFuse?: number;
  tumbling: boolean;
  spin: number;
  facing: Direction;
}

export type Effect =
  | { type: 'shot' | 'bounce' | 'land' | 'tick' | 'mine-beep' | 'sudden-death' }
  | { type: 'voice'; skin: CharacterId; hurt: boolean }
  | { type: 'jump'; backflip?: boolean }
  | { type: 'blast'; x: number; y: number; radius: number; weapon: WeaponId; origin?: Point }
  | { type: 'damage'; x: number; y: number; value: number }
  | { type: 'supply'; x: number; y: number; text: string }
  | { type: 'fall'; team: Team; x: number; y: number };

type Ammo = Record<WeaponId, number>;
type LimitedAmmo = Pick<Ammo, 'slag' | 'hammer'> & Partial<Omit<Ammo, 'bolt' | 'slag' | 'hammer'>>;

export interface BattleCheckpoint {
  version: 1;
  teamStyles?: TeamStyles;
  turnSeconds?: number;
  matchSeconds?: number;
  matchRemaining?: number;
  waterRise?: number;
  rope?: Point & { length: number };
  jetpackFuel?: number;
  nextSupplyTurn?: number;
  layoutSeed?: number;
  layoutVersion?: Arena['layoutVersion'];
  hazards?: HazardCheckpoint;
  barrels?: Barrel[];
  damagePause?: number;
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
  readonly barrels: Barrel[];
  private damagePause = 0;
  activeTeam: Team = 0;
  activeId = 0;
  turn = 1;
  wind = 0;
  phase: Phase = 'aim';
  remaining: number;
  matchRemaining: number;
  waterRise = 0;
  jetpackFuel = 0;
  flightInput: Point = { x: 0, y: 0 };
  nextSupplyTurn = MAX_SUPPLY_INTERVAL;
  retreat = 0;
  drillTime = 0;
  drillSteps = 0;
  rope?: Point & { length: number };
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
    readonly matchSeconds = MATCH_SECONDS,
    spawnItems = true,
  ) {
    this.remaining = turnSeconds;
    this.matchRemaining = matchSeconds;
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
    if (spawnItems) {
      this.nextSupplyTurn = this.turn + this.supplyInterval();
      this.spawnMines();
    }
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
      version: 1, rope: this.rope && { ...this.rope },
      hazards: {clock:this.hazards.clock,droplets:this.hazards.droplets.map(d=>({...d})),puddles:this.hazards.puddles.map(p=>({...p}))},
      damagePause: this.damagePause || undefined,
      barrels: this.barrels.map(b => ({...b})), layoutVersion:this.arena.layoutVersion,
      turnSeconds: this.turnSeconds, layoutSeed: this.arena.layoutSeed, retreat: this.retreat, blastPause: this.blastPause,
      drillSteps: this.drillSteps, drillTime: this.drillTime,
      matchSeconds: this.matchSeconds, matchRemaining: this.matchRemaining,
      waterRise: this.waterRise, jetpackFuel: this.jetpackFuel, nextSupplyTurn: this.nextSupplyTurn,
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
    const battle = new Battle(checkpoint.mode, arena, random, checkpoint.difficulty, restoreStyles(checkpoint.teamStyles), checkpoint.turnSeconds, checkpoint.matchSeconds, false);
    battle.rope = checkpoint.rope && { ...checkpoint.rope };
    battle.retreat = checkpoint.retreat ?? 0;
    battle.damagePause = checkpoint.damagePause ?? 0;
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
    battle.matchRemaining = checkpoint.matchRemaining ?? battle.matchSeconds;
    battle.waterRise = checkpoint.waterRise ?? 0;
    battle.jetpackFuel = checkpoint.jetpackFuel ?? 0;
    battle.nextSupplyTurn = checkpoint.nextSupplyTurn ??
      (Math.floor(battle.turn / MAX_SUPPLY_INTERVAL) + 1) * MAX_SUPPLY_INTERVAL;
    battle.fuel = checkpoint.fuel;
    battle.aim = { ...checkpoint.aim };
    battle.weapon = checkpoint.weapon;
    battle.projectile = checkpoint.projectile && { ...checkpoint.projectile };
    battle.status = checkpoint.status;
    battle.settledFor = checkpoint.settledFor;
    battle.settlingTime = checkpoint.settlingTime;
    if (battle.damagePause) battle.emitDamageTotals();
    return battle;
  }

  totalHp(team: Team): number {
    return this.robots.reduce((sum, robot) => sum + (robot.team === team ? robot.hp : 0), 0);
  }

  setAim(change: Partial<Aim>): void {
    if (this.phase !== 'aim') return;
    if (change.target) this.aim.target = { ...change.target };
    if (change.fuse !== undefined) this.aim.fuse = Math.min(5, Math.max(1, Math.round(change.fuse)));
    if (change.angle !== undefined) this.aim.angle = Math.max(-85, Math.min(90, change.angle));
    if (change.power !== undefined) this.aim.power = Math.max(10, Math.min(100, change.power));
    if (change.direction !== undefined) {
      this.aim.direction = change.direction;
      this.active.facing = change.direction;
    }
  }

  select(weapon: WeaponId): void {
    if (!this.canAim || this.ammo[this.activeTeam][weapon] <= 0) return;
    if (weapon !== this.weapon) delete this.aim.target;
    this.weapon = weapon;
    this.setAim({ angle: this.aim.angle });
  }

  get canAim(): boolean {
    return !this.rope && !this.active.frozen && this.phase === 'aim' && this.active.hp > 0 && !this.jetpackFuel && !this.hasPendingDeaths();
  }

  get canMove(): boolean {
    return !this.active.frozen && !this.hasPendingDeaths() && this.active.hp > 0 && !this.inventoryOpen && (this.phase === 'aim' || this.retreat > 0);
  }

  get suddenDeath(): boolean { return this.matchRemaining === 0; }

  get waterY(): number { return this.arena.height - 24 - this.waterRise; }

  dropJetpack(): void {
    if (!this.jetpackFuel) return;
    this.active.jumpSpeed = MAX_FALL_SPEED;
    this.cancelJetpack();
  }

  private cancelJetpack(): void {
    this.jetpackFuel = 0;
    this.flightInput = { x: 0, y: 0 };
  }

  private voice(robot: Robot, hurt: boolean): void {
    this.effects.push({ type: 'voice', skin: this.teamStyles[robot.team], hurt });
  }

  damageRobot(robot: Robot, damage: number): void {
    const lost = Math.min(robot.hp, damage);
    if (lost <= 0) return;
    robot.hp -= lost;
    this.creditDamage(robot, lost);
    robot.turnDamage = (robot.turnDamage ?? 0) + lost;
    if (robot.hp === 0) robot.deathFuse = DEATH_FUSE;
    this.voice(robot, true);
  }

  private creditDamage(robot: Robot, lost: number): void {
    if (robot.team === this.activeTeam) return;
    this.active.damageDealt = (this.active.damageDealt ?? 0) + lost;
    if (this.activeTeam === 0) {
      robot.playerDamage = (robot.playerDamage ?? 0) + lost;
      if (!robot.hp) robot.playerElimination = true;
    }
  }

  lastWords(robot: Robot): string | undefined {
    if (robot.deathFuse !== undefined && this.grounded(robot) && robot.y < this.waterY) {
      return LAST_WORDS[(robot.id + this.turn) % LAST_WORDS.length];
    }
  }

  private startRetreat(): void {
    this.retreat = RETREAT_SECONDS;
    this.fuel = Math.max(this.fuel, 130);
    this.effects.push({ type: 'tick' });
  }

  jump(backflip = false): void {
    if (!this.canMove || this.jetpackFuel > 0) return;
    this.bufferedBackflip = backflip;
    this.jumpBufferTimer = JUMP_GRACE;
    this.tryJump();
  }

  private tryJump(): void {
    if (!this.canMove || !this.jumpBufferTimer || this.active.tumbling ||
        (!this.grounded(this.active) && (this.coyoteTimer <= 0 || this.active.vy < 0))) return;
    const backflip = this.bufferedBackflip;
    this.jumpBufferTimer = this.coyoteTimer = 0;
    this.active.vx = this.active.facing * (backflip ? -78 : 0);
    this.active.vy = backflip ? -575 : -500;
    this.active.fallStartY = this.active.y;
    this.active.jumpSpeed = -this.active.vy;
    this.effects.push({ type: 'jump', backflip });
  }

  boost(): void {
    if (!this.canMove || this.jetpackFuel > 0 || this.fuel < BOOST_COST || !this.grounded(this.active)) return;
    this.fuel -= BOOST_COST;
    this.active.vx = this.aim.direction * 190;
    this.active.fallStartY = this.active.y;
    this.active.vy = -320;
    this.effects.push({ type: 'jump' });
  }

  skip(): void {
    if (this.phase === 'aim') this.settle('Ход пропущен');
  }

  fire(): boolean {
    if (!this.canAim || this.inventoryOpen || this.ammo[this.activeTeam][this.weapon] <= 0) return false;
    const target = this.aim.target;
    if (this.weapon === 'homing' && !target) return false;
    if (this.weapon === 'rope') {
      if (!target) return false;
      const dx = target.x-this.active.x, dy = target.y-(this.active.y-22);
      const distance = Math.hypot(dx,dy);
      for (let length=12; length<=Math.min(distance+4,420); length+=3) {
        const x=this.active.x+dx/distance*length, y=this.active.y-22+dy/distance*length;
        if (!this.terrain.solid(x,y)) continue;
        this.rope={x,y,length};
        this.active.vy=-105;
        this.active.vx=this.active.facing*95;
        break;
      }
      if (!this.rope) return false;
    }
    if (this.weapon === 'teleport') {
      if (!target || target.x<14 || target.x>this.arena.width-14 || target.y<0) return false;
      const y=this.terrain.surface(target.x,target.y);
      if (y>=this.waterY || this.collision(target.x,y) ||
        this.robots.some(unit=>unit!==this.active && unit.hp && Math.abs(unit.x-target.x)<22 && Math.abs(unit.y-y)<44)) return false;
      this.effects.push({type:'supply', x:this.active.x,y:this.active.y,text:'✦'});
      Object.assign(this.active,{x:target.x,y,vx:0,vy:0,fallStartY:y});
      this.effects.push({type:'supply',x:target.x,y,text:'✦'});
    }
    this.ammo[this.activeTeam][this.weapon]--;
    if (this.weapon === 'rope' || this.weapon === 'teleport') {
      this.weapon='bolt';
      delete this.aim.target;
      return true;
    }
    if (this.weapon === 'jetpack') {
      this.ammo[this.activeTeam === 0 ? 1 : 0].jetpack = this.ammo[this.activeTeam].jetpack;
      this.jetpackFuel = JETPACK_FUEL;
      this.moveDirection = 0;
      this.jumpBufferTimer = 0;
      this.active.vx = 0;
      this.active.vy = 0;
      delete this.active.jumpSpeed;
      this.weapon = 'bolt';
      return true;
    }
    this.voice(this.active, false);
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

  releaseRope(): void {
    this.rope = undefined;
  }

  private swing(robot: Robot): void {
    const anchor=this.rope!;
    if (!this.terrain.solid(anchor.x,anchor.y)) { this.releaseRope(); return; }
    robot.vx=Math.max(-410,Math.min(410,robot.vx+this.moveDirection*360*STEP));
    robot.vy+=GRAVITY*STEP;
    const dx=robot.x+robot.vx*STEP-anchor.x, dy=robot.y-22+robot.vy*STEP-anchor.y;
    const distance=Math.hypot(dx,dy);
    const scale=Math.min(1,anchor.length/Math.max(1,distance));
    const x=Math.max(12,Math.min(this.arena.width-12,anchor.x+dx*scale)), y=anchor.y+dy*scale+22;
    if (!this.collision(x,robot.y)) robot.x=x; else robot.vx=0;
    if (!this.collision(robot.x,y)) robot.y=y; else robot.vy=0;
    if (scale<1) {
      const radial=(robot.vx*dx+robot.vy*dy)/(distance*distance);
      robot.vx-=dx*radial; robot.vy-=dy*radial;
    }
    this.hitExplosives(robot,true);
    if (robot.y>=this.waterY) this.drown(robot);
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
    target.fallStartY = target.y;
    target.tumbling = true;
    target.vx = dir * (weapon === 'prod' ? 210 : 460);
    target.vy = weapon === 'prod' ? -110 : -360;
    if (weapon === 'bat') {
      const damage = Math.min(target.hp,WEAPONS.bat.damage);
      this.damageRobot(target, damage);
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
      this.hitExplosives(actor, true);
      if (this.phase !== 'drilling') return;
    }
    if (this.active.y >= this.waterY) this.drown(this.active);
    else if (this.drillTime >= 2.5) {
      this.settle('Проход готов');
      this.startRetreat();
    }
  }

  projectileObstacle(point: Point, weapon: WeaponId): Supply | Barrel | undefined {
    const supply = this.supplies.find(item => Math.abs(item.x - point.x) <= 14 &&
      point.y >= item.y - 28 && point.y <= item.y);
    if (supply || weapon === 'slag' || weapon === 'cluster') return supply;
    return this.barrels.find(item => Math.abs(item.x - point.x) <= 14 && Math.abs(item.y - 17 - point.y) <= 17);
  }

  step(): void {
    if (this.phase === 'finished') return;
    if (this.damagePause > 0) {
      this.damagePause = Math.max(0, this.damagePause - STEP);
      if (this.damagePause <= 1e-9) {
        this.damagePause = 0;
        this.nextTurn();
      }
      return;
    }

    if (!this.suddenDeath) {
      this.matchRemaining = this.matchRemaining <= STEP + 1e-9 ? 0 : this.matchRemaining - STEP;
      if (this.suddenDeath) this.effects.push({ type: 'sudden-death' });
    }
    this.blastPause = Math.max(0,this.blastPause-STEP);
    if (this.retreat > 0 && !this.hasPendingDeaths()) {
      const second = Math.ceil(this.retreat);
      this.retreat = Math.max(0,this.retreat-STEP);
      if (this.retreat > 0 && Math.ceil(this.retreat) < second) this.effects.push({type:'tick'});
    }
    this.coyoteTimer = this.grounded(this.active) ? JUMP_GRACE : Math.max(0,this.coyoteTimer-STEP);
    this.tryJump();
    this.jumpBufferTimer = this.canMove ? Math.max(0,this.jumpBufferTimer-STEP) : 0;
    let walked = false;
    if (!this.rope && !this.jetpackFuel && this.canMove && !this.active.tumbling && this.moveDirection !== 0) {
      const distance = (this.grounded(this.active) ? 116 : 155) * STEP;
      this.active.facing = this.moveDirection;
      if (this.phase === 'aim') this.setAim({ direction: this.moveDirection });
      walked = this.moveX(this.active, distance * this.moveDirection);
    }
    for (const robot of this.robots) {
      if (robot.hp <= 0 || (this.phase === 'drilling' && robot === this.active)) continue;
      if (robot.burning) {
        const before=Math.ceil(robot.burning);
        robot.burning=Math.max(0,robot.burning-STEP);
        if (Math.ceil(robot.burning)<before) this.damageRobot(robot,4);
        if (!robot.hp) continue;
      }
      if (robot.frozen) continue;
      if (robot === this.active && this.rope) { this.swing(robot); continue; }
      if (robot === this.active && this.jetpackFuel > 0) {
        if (robot.tumbling) this.cancelJetpack();
        else {
          this.stepJetpack(robot);
          continue;
        }
      }
      this.stepRobot(robot, robot === this.active && walked);
    }
    this.stepBarrels();
    this.stepDeaths();
    this.hazards.step(this);
    this.stepMines();
    this.stepSupplies();

    if (this.phase === 'drilling') this.drill();
    else if (this.phase === 'aim') {
      if (this.active.hp <= 0) {
        this.settle('Робот выбыл');
      } else if (this.totalHp(this.activeTeam === 0 ? 1 : 0) === 0) {
        this.settle('Команда выбыла');
      } else if (!this.inventoryOpen && this.blastPause === 0 && !this.hasPendingDeaths()) {
        this.remaining = Math.max(0, this.remaining - STEP);
        if (this.remaining === 0) this.settle('Время вышло');
      }
    } else if (this.phase === 'projectile' && this.projectile) {
      const shot = this.projectile;
      let obstacle: Supply | Barrel | undefined;
      const result = advanceShot(shot, this.terrain, this.robots, this.wind, point => {
        obstacle = this.projectileObstacle(point, shot.weapon);
        return !!obstacle;
      });
      if (obstacle) {
        if ('kind' in obstacle) this.explodeSupply(obstacle);
        else this.ignite(obstacle);
      }
      if (result === 'bounce') this.effects.push({ type: 'bounce' });
      if (result === 'impact') {
        if (obstacle && shot.weapon === 'mine') {
          this.settle('Цель уничтожена');
        } else if (this.projectile.weapon === 'mine') {
          const x = Math.max(12, Math.min(this.arena.width - 12, this.projectile.x));
          this.mines.push({ x, y: Math.min(this.projectile.y, this.terrain.surface(x, this.projectile.y)), armsAt: this.turn + 1 });
          this.settle('Мина установлена');
        } else {
          const weapon = this.projectile.weapon;
          const origin = weapon === 'prism'
            ? launch(this.active, this.aim, weapon, this.arena.width)
            : this.projectile;
          if (weapon === 'flame' && shot.pulses) {
            this.explode(shot,weapon,origin,.55);
            this.projectile=launch(this.active,this.aim,weapon,this.arena.width);
            this.projectile.pulses=shot.pulses-1;
            return;
          }
          if (weapon === 'flame') this.hazards.burst(shot.x,shot.y,'lava');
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
    } else if (this.phase === 'settling' && this.retreat === 0 && !this.hazards.droplets.length && !this.mines.some(mine => mine.fuse !== undefined) && !this.hasPendingDeaths()) {
      this.settlingTime = Math.min(8, this.settlingTime + STEP);
      const fallingBarrel = this.barrels.some(barrel => barrel.vy !== undefined ||
        !this.terrain.solid(barrel.x, barrel.y + 1));
      const moving = fallingBarrel || this.robots.some(robot => robot.hp > 0 && !robot.frozen &&
        (Math.abs(robot.vx) >= 5 || Math.abs(robot.vy) >= 5 || !this.grounded(robot)));
      const atRest = !moving;
      this.settledFor = atRest ? this.settledFor + STEP : 0;
      const driftOnly = this.robots.every(robot => robot.hp <= 0 ||
        (this.grounded(robot) && Math.hypot(robot.vx, robot.vy) < 30)) &&
        !fallingBarrel;
      if (this.settledFor >= .52 || (this.settlingTime >= 8 && driftOnly)) this.finishTurn();
    }
  }

  private settle(status: string): void {
    this.releaseRope();
    this.cancelJetpack();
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

  private explode(point: Point, weapon: WeaponId, origin?: Point, scale = 1, deathBlast = false): void {
    this.blastPause = .62;
    const pulling = weapon === 'magnet';
    const radius = WEAPONS[weapon].radius * scale;
    this.terrain.carve(point.x, point.y, radius * (pulling ? .33 : .86));
    this.settledFor = this.settlingTime = 0;
    this.effects.push({ type: 'blast', x: point.x, y: point.y, radius, weapon, origin });
    for (const robot of this.robots) {
      if (robot.hp <= 0) continue;
      const damage = Math.min(robot.hp, damageAt(point, robot, weapon, scale));
      if (damage === 0) continue;
      delete robot.jumpSpeed;
      robot.fallStartY = robot.y;
      this.damageRobot(robot, damage);
      if (robot === this.active) this.interruptMovement();
      if (weapon === 'frost') {
        robot.frozen = robot.team !== this.activeTeam && robot.hp > 0;
        robot.burning = 0;
        robot.vx = 0;
        robot.vy = 0;
        robot.tumbling = false;
      } else {
        robot.frozen = false;
        if (weapon === 'flame') robot.burning=3;
        robot.tumbling = true;
        const side = robot.x >= point.x ? 1 : -1;
        robot.vx = pulling ? -side * (120 + damage * 4.4) : side * (105 + damage * 4.1);
        robot.vy = (pulling ? -110 : -105) - damage * 2.7;
      }
    }
    for (const barrel of [...this.barrels]) {
      const distance = Math.hypot(barrel.x - point.x, barrel.y - 17 - point.y);
      if (!this.barrels.includes(barrel) || distance > radius) continue;
      if (!deathBlast || distance < 25) this.ignite(barrel);
      else {
        const force = 1 - distance / radius;
        barrel.vx = (barrel.x < point.x ? -1 : 1) * (135 + force * 230);
        barrel.vy = -120 - force * 150;
      }
    }
    for (const mine of [...this.mines]) {
      if (Math.hypot(mine.x - point.x, mine.y - 7 - point.y) <= radius) this.detonateMine(mine);
    }
    for (const supply of [...this.supplies]) {
      if (this.supplies.includes(supply) && Math.hypot(supply.x - point.x, supply.y - 14 - point.y) <= radius) {
        this.explodeSupply(supply);
      }
    }
  }

  private ignite(barrel: Barrel): void {
    this.barrels.splice(this.barrels.indexOf(barrel),1);
    this.explode({x:barrel.x,y:barrel.y-17}, 'hammer');
  }

  private explodeSupply(supply: Supply): void {
    this.supplies.splice(this.supplies.indexOf(supply), 1);
    this.explode({ x: supply.x, y: supply.y - 14 }, 'hammer', undefined, .55);
  }

  private surfaceSites(): Point[] {
    const sites: Point[] = [];
    for (let x = 26; x <= this.arena.width - 26; x += 16) {
      const y = this.terrain.surface(x);
      if (y < this.waterY && [-12, 12].every(dx => Math.abs(this.terrain.surface(x + dx) - y) <= 8)) sites.push({ x, y });
    }
    return sites;
  }

  private spawnMines(): void {
    let sites = this.surfaceSites().filter(site =>
      this.robots.every(robot => Math.hypot(robot.x - site.x, robot.y - site.y) > 85));
    const count = 3 + Math.floor(this.random() * 3);
    while (this.mines.length < count && sites.length) {
      const site = sites[Math.floor(this.random() * sites.length)];
      this.mines.push({ ...site, armsAt: 1 });
      sites = sites.filter(other => Math.abs(other.x - site.x) >= 70);
    }
  }

  private detonateMine(mine: Mine): void {
    const index = this.mines.indexOf(mine);
    if (index < 0) return; // A nested blast already consumed this mine.
    this.mines.splice(index, 1);
    this.explode({ x: mine.x, y: mine.y - 7 }, 'mine');
  }

  private stepMines(): void {
    for (const mine of [...this.mines]) {
      const index = this.mines.indexOf(mine);
      if (index < 0) continue;
      const floor = this.terrain.surface(mine.x, mine.y);
      mine.y = Math.min(floor, mine.y + 240 * STEP);
      if (mine.y >= this.waterY) {
        this.mines.splice(index, 1);
        continue;
      }
      if (mine.fuse === undefined) {
        if (mine.y !== floor || this.turn < mine.armsAt || !this.robots.some(robot =>
          robot.hp > 0 && Math.hypot(robot.x - mine.x, robot.y - mine.y) <= MINE_TRIGGER
        )) continue;
        mine.fuse = MINE_FUSE;
        this.effects.push({ type: 'mine-beep' });
        continue;
      }
      const beat = Math.ceil(mine.fuse * 4);
      mine.fuse -= STEP;
      if (mine.fuse <= 1e-9) {
        this.detonateMine(mine);
      } else if (Math.ceil(mine.fuse * 4) < beat) this.effects.push({ type: 'mine-beep' });
    }
  }

  private stepSupplies(): void {
    const robot = this.active;
    for (let index = this.supplies.length - 1; index >= 0; index--) {
      const supply = this.supplies[index];
      let floor = this.terrain.surface(supply.x, supply.y);
      if (supply.y < floor) {
        if (supply.dropX !== undefined) {
          supply.descent = (supply.descent ?? 0) + STEP;
          supply.x = supply.dropX + Math.sin(supply.descent * 4) * 8;
          floor = this.terrain.surface(supply.x, supply.y);
        }
        supply.y = Math.min(floor, supply.y + 132 * STEP);
      }
      if (supply.y >= this.waterY) {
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

  private supplyInterval(): number {
    return this.random() < .5 ? MIN_SUPPLY_INTERVAL : MAX_SUPPLY_INTERVAL;
  }

  private dropSupply(): void {
    const sites = this.surfaceSites();
    if (!sites.length) return;
    const clear = sites.filter(site => this.mines.every(mine => Math.hypot(mine.x - site.x, mine.y - site.y) > 65));
    const candidates = clear.length ? clear : sites;
    const { x } = candidates[Math.floor(this.random() * candidates.length)];
    const drop = { x, y: -25, dropX: x, descent: 0 };
    if (this.random() < .5) this.supplies.push({ ...drop, kind: 'repair' });
    else {
      const weapon = SUPPLY_WEAPONS[Math.floor(this.random() * SUPPLY_WEAPONS.length)];
      this.supplies.push({ ...drop, kind: 'ammo', weapon });
    }
  }

  private finishTurn(): void {
    if (this.suddenDeath) {
      this.waterRise += WATER_RISE;
      for (const robot of this.robots) if (robot.hp > 0 && robot.y >= this.waterY) this.drown(robot, false);
    }
    if (this.robots.some(robot => robot.turnDamage)) {
      this.damagePause = DAMAGE_PAUSE;
      this.emitDamageTotals();
    } else this.nextTurn();
  }

  private emitDamageTotals(): void {
    for (const robot of this.robots) {
      if (!robot.turnDamage) continue;
      this.effects.push({ type: 'damage', x: robot.x, y: Math.min(robot.y, this.waterY) - ROBOT_HEIGHT, value: robot.turnDamage });
    }
  }

  private nextTurn(): void {
    for (const robot of this.robots) delete robot.turnDamage;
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
    if (next.frozen) {
      next.frozen=false;
      this.settle('Заморозка · ход пропущен');
      this.effects.push({type:'supply',x:next.x,y:next.y,text:'Оттаиваю!'});
    }
    if (this.turn >= this.nextSupplyTurn) {
      this.dropSupply();
      this.nextSupplyTurn = this.turn + this.supplyInterval();
    }
  }

  private rollWind(): void {
    this.wind = Math.round((this.random() - 0.5) * 92) || 0;
  }

  private collision(x: number, feet: number): boolean {
    for (const dx of [-BODY_HALF_WIDTH, 0, BODY_HALF_WIDTH]) {
      for (const dy of [1, 20, ROBOT_HEIGHT - 5]) {
        const offset = dy === 1 || dx === 0 ? dx : dx - Math.sign(dx) * SIDE_CLEARANCE;
        if (this.terrain.solid(x + offset, feet - dy)) return true;
      }
    }
    return false;
  }

  private floorAt(x: number, y: number): boolean {
    return this.terrain.solid(x - BODY_HALF_WIDTH, y) || this.terrain.solid(x, y) ||
      this.terrain.solid(x + BODY_HALF_WIDTH, y);
  }

  private grounded(robot: Robot): boolean {
    return robot.vy >= 0 && this.floorAt(robot.x, robot.y + 1.1);
  }

  private moveX(robot: Robot, distance: number): boolean {
    const x = Math.max(13, Math.min(this.arena.width - 13, robot.x + distance));
    if (x === robot.x) return false;
    const maxRise = this.grounded(robot) ? STEP_UP : 0;
    for (let rise = 0; rise <= maxRise; rise++) {
      if (rise && this.collision(robot.x, robot.y - rise)) break;
      if (!this.collision(x, robot.y - rise)) {
        robot.x = x;
        robot.y -= rise;
        return true;
      }
    }
    return false;
  }

  private stepJetpack(robot: Robot): void {
    const velocity = jetpackVelocity(robot.vx, robot.vy, this.flightInput);
    const x = Math.max(13, Math.min(this.arena.width - 13, robot.x + velocity.x * STEP));
    const y = Math.max(ROBOT_HEIGHT, robot.y + velocity.y * STEP);
    robot.vx = this.collision(x, robot.y) ? 0 : velocity.x;
    if (robot.vx) robot.x = x;
    robot.vy = this.collision(robot.x, y) ? 0 : velocity.y;
    if (robot.vy) robot.y = y;
    if (this.flightInput.x) this.setAim({ direction: this.flightInput.x < 0 ? -1 : 1 });
    this.bumpUnits(robot);
    this.hitExplosives(robot);
    if (this.jetpackFuel <= STEP + 1e-9) this.dropJetpack();
    else this.jetpackFuel -= STEP;
    if (robot.y >= this.waterY) this.drown(robot);
  }

  private hasPendingDeaths(): boolean {
    return this.robots.some(robot => robot.hp === 0 && robot.deathFuse !== undefined);
  }

  private stepDeaths(): void {
    for (const robot of this.robots) {
      if (robot.hp > 0 || robot.deathFuse === undefined) continue;
      if (!this.grounded(robot)) {
        const nextY = Math.min(this.terrain.surface(robot.x, robot.y), robot.y + 410 * STEP);
        if (nextY >= this.waterY) this.drown(robot);
        else { robot.y = nextY; robot.vy = 0; }
        continue;
      }
      robot.deathFuse -= STEP;
      if (robot.deathFuse > 1e-9) continue;
      delete robot.deathFuse;
      this.explode({ x: robot.x, y: robot.y - 8 }, 'hammer', undefined, .72, true);
    }
  }

  private stepBarrels(): void {
    for (const barrel of [...this.barrels]) {
      if (!this.barrels.includes(barrel)) continue;
      const oldX = barrel.x, oldY = barrel.y;
      if (barrel.vy !== undefined) {
        const x = barrel.x + (barrel.vx ?? 0) * STEP;
        barrel.vy += GRAVITY * STEP;
        const y = barrel.y + barrel.vy * STEP;
        if (x < 9 || x > this.arena.width - 9 || this.terrain.solid(x, y - 10) ||
          (barrel.vy > 0 && this.terrain.solid(x, y))) {
          this.ignite(barrel);
          continue;
        }
        barrel.x = x;
        barrel.y = y;
      } else if (!this.terrain.solid(barrel.x, barrel.y + 1)) {
        barrel.y = Math.min(barrel.y + 200 * STEP, this.terrain.surface(barrel.x, barrel.y));
      }
      if (barrel.y >= this.waterY) this.barrels.splice(this.barrels.indexOf(barrel), 1);
      else if ((oldX !== barrel.x || oldY !== barrel.y) &&
          this.robots.some(robot => robot.hp > 0 && this.touchesBarrel(robot, barrel))) this.ignite(barrel);
    }
  }

  private touchesBarrel(robot: Robot, barrel: Barrel): boolean {
    return Math.abs(barrel.x - robot.x) <= BODY_HALF_WIDTH + 14 + BARREL_CONTACT_MARGIN &&
      robot.y >= barrel.y - 34 - BARREL_CONTACT_MARGIN &&
      robot.y - ROBOT_HEIGHT <= barrel.y + BARREL_CONTACT_MARGIN;
  }

  private hitExplosives(robot: Robot, moved = false): void {
    if (robot.hp <= 0) return;
    if (moved || robot.tumbling || Math.hypot(robot.vx, robot.vy) > .1) {
      const barrel = this.barrels.find(item => this.touchesBarrel(robot, item));
      if (barrel) this.ignite(barrel);
    }
    if (Math.hypot(robot.vx, robot.vy) < CRASH_SPEED) return;
    const hit = this.mines.find(mine => Math.abs(mine.x - robot.x) < 21 && Math.abs(mine.y - robot.y) < 22);
    if (hit && robot.hp > 0) this.detonateMine(hit);
  }

  private stepRobot(robot: Robot, walked: boolean): void {
    const startY = robot.y;
    const startX = robot.x;
    const moving = walked || robot.tumbling || Math.hypot(robot.vx, robot.vy) > .1;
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
      this.hitExplosives(robot, moving || robot.x !== startX || robot.y !== startY);
      if (robot.hp > 0 && robot.vy >= 0) this.land(robot);
      return;
    }

    robot.fallStartY ??= startY;
    robot.vy = Math.min(MAX_FALL_SPEED, robot.vy + GRAVITY * STEP);
    const travel = robot.vy * STEP;
    const slices = Math.max(1, Math.ceil(Math.abs(travel) / 2));
    for (let index = 0; index < slices; index++) {
      const y = robot.y + travel / slices;
      // Only a foot contact can stop descent. A tunnel lip against the
      // shoulder used to keep settling forever with no ground underfoot.
      if (robot.vy < 0 ? this.collision(robot.x, y) : this.floorAt(robot.x, y - 1)) {
        if (robot.vy < 0) robot.vy = 0;
        else {
          this.hitExplosives(robot, moving || robot.x !== startX || robot.y !== startY);
          if (robot.hp > 0 && robot.vy >= 0) this.land(robot);
          return;
        }
        break;
      }
      robot.y = y;
    }
    if (robot.y >= this.waterY) this.drown(robot);
    else this.hitExplosives(robot, moving || robot.x !== startX || robot.y !== startY);
  }

  private bumpUnits(robot: Robot): void {
    for (const other of this.robots) {
      if (other === robot || other.hp <= 0 || Math.abs(robot.y-other.y) >= 29) continue;
      const dx = other.x-robot.x;
      const overlap = 18-Math.abs(dx);
      if (overlap <= 0) continue;
      if (other.frozen) { robot.vx *= -.25; continue; }
      const side = Math.sign(dx) || (robot.id < other.id ? 1 : -1);
      const closing = side*(robot.vx-other.vx);
      const toward = robot === this.active && this.canMove && this.moveDirection === side;
      if (!this.moveX(other,side*overlap*.5)) this.moveX(robot,-side*overlap);
      else this.moveX(robot,-side*overlap*.5);
      const verticalImpact = other.y - robot.y > 8 ? Math.max(0, robot.vy - other.vy - 170) : 0;
      const impulse = side * Math.max(toward ? 34 : 0, closing * .78, verticalImpact * .68);
      if (verticalImpact && Math.abs(impulse) > 100) robot.vy *= -.38;
      robot.vx -= impulse;
      other.vx += impulse;
      if (Math.abs(impulse) > 100) {
        other.tumbling = true;
        other.vy = Math.min(other.vy, -.45 * Math.abs(impulse) + Math.min(0, robot.vy) * .35);
        other.fallStartY ??= other.y;
        delete other.jumpSpeed;
      }
    }
  }

  private interruptMovement(): void {
    this.cancelJetpack();
    this.retreat = 0;
    this.moveDirection = 0;
    if (this.phase === 'aim' || this.phase === 'drilling') this.settle('Ход прерван');
  }

  private land(robot: Robot): void {
    const incoming = robot.vy;
    const drop = robot.y - (robot.fallStartY ?? robot.y);
    const protectedLanding = robot.jumpSpeed === MAX_FALL_SPEED;
    delete robot.jumpSpeed;
    delete robot.fallStartY;
    robot.vy = 0;
    if (protectedLanding || drop <= SAFE_DROP || incoming <= Math.sqrt(2 * GRAVITY * SAFE_DROP)) {
      if (robot.tumbling && incoming > 72) robot.vy = -incoming * .34;
      return;
    }
    const damage = Math.min(robot.hp, 8 + Math.floor((drop - SAFE_DROP) * .16));
    this.damageRobot(robot, damage);
    robot.tumbling = true;
    robot.vy = -incoming * .26;
    this.effects.push({ type: 'land' });
    if (robot === this.active) this.interruptMovement();
  }

  private drown(robot: Robot, credit = true): void {
    const lost = robot.hp;
    robot.hp = 0;
    if (lost && credit) {
      this.creditDamage(robot, lost);
      if (robot.team === 1 && this.activeTeam === 0) robot.playerDrowning = true;
    }
    if (lost) robot.turnDamage = (robot.turnDamage ?? 0) + lost;
    delete robot.deathFuse;
    this.effects.push({type:'fall',team:robot.team,x:robot.x,y:this.waterY});
    if (robot === this.active) this.interruptMovement();
  }
}
