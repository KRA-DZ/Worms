import { landscapeBiome } from './landscape-arenas';
import { Battle, type Robot } from './battle';
import { STEP, launch, predict, type Aim, type Point } from './ballistics';
import { CHARACTER_IDS, type CharacterId } from './characters';
import { arenaWithSquads, type Arena, type Direction } from './content';

const LOOP_SECONDS = 46;
const RESPAWN_DELAY = 1.3;
const BOMB_LIMIT = 7;

interface Bomb extends Point { vy: number }

export class AttractBattle {
  readonly battle: Battle;
  readonly cast: readonly CharacterId[];
  readonly bombs: Bomb[] = [];
  private readonly respawns = new Map<number, number>();
  private age = 0;
  private nextBomb = 1.1;
  private lastDrop = -1;
  private jumped = 0;

  constructor(arena: Arena, castOffset: number, random = Math.random) {
    const setup = arenaWithSquads(arena, 4);
    const barrelSites = [421, 695, 282, 830];
    const scrapyard = arena.id === 'scrap-yard';
    const spawn: Arena['spawn'] = scrapyard ? [[344, 186, 480, 102], [714, 925, 628, 1018]] : setup.spawn;
    this.battle = new Battle('local', { ...setup, biome: landscapeBiome(setup), spawn, barrelSites }, random, 'easy', undefined, 7, 300, false);
    this.cast = this.battle.robots.map((_, index) => CHARACTER_IDS[(castOffset + index) % CHARACTER_IDS.length]);
    if (scrapyard) {
      // Open a channel to the water while keeping both ledges within jumping distance.
      for (let y = 455; y < arena.height + 30; y += 30) this.battle.terrain.carve(553, y, 42);
    }
    for (const robot of this.battle.robots) robot.y = this.battle.terrain.surface(robot.x);
    this.battle.barrels.splice(0, this.battle.barrels.length, ...this.battle.barrels.filter(barrel => barrel.y < this.battle.waterY));
  }

  get finished(): boolean {
    return this.battle.phase === 'finished' || this.age >= LOOP_SECONDS ||
      (this.battle.terrain.craters.length >= 36 && this.battle.phase === 'aim');
  }

  drop(x: number, y: number): void {
    if (this.bombs.length >= BOMB_LIMIT || this.age - this.lastDrop < .2) return;
    this.lastDrop = this.age;
    const px = Math.max(12, Math.min(this.battle.arena.width - 12, x));
    this.bombs.push({ x: px, y: Math.min(this.battle.terrain.surface(px) - 125, y - 100), vy: 115 });
  }

  step(): void {
    const battle = this.battle;
    this.age += STEP;
    if (this.age >= this.nextBomb) {
      const target = battle.barrels.find(barrel => Math.abs(barrel.x - battle.active.x) < 280) ?? battle.barrels[0];
      if (target) this.drop(target.x, target.y - 36);
      this.nextBomb += 5.2;
    }
    for (let index = this.bombs.length - 1; index >= 0; index--) {
      const bomb = this.bombs[index];
      const surface = battle.terrain.surface(bomb.x, bomb.y);
      const barrel = battle.barrels.find(item => Math.abs(item.x - bomb.x) < 15);
      const impact = Math.min(surface, battle.waterY, barrel ? barrel.y - 15 : Infinity);
      bomb.vy += 500 * STEP;
      bomb.y += bomb.vy * STEP;
      if (bomb.y < impact) continue;
      battle.detonateFragment({ x: bomb.x, y: impact - 3 });
      this.bombs.splice(index, 1);
    }
    this.respawn();
    if (battle.phase === 'aim' && battle.active.hp > 0) this.directTurn();
    battle.step();
  }

  private respawn(): void {
    const { battle } = this;
    for (const robot of battle.robots) {
      if (robot.hp > 0 || robot.deathFuse !== undefined) continue;
      const ready = this.respawns.get(robot.id) ?? this.age + RESPAWN_DELAY;
      this.respawns.set(robot.id, ready);
      if (ready > this.age || battle.active === robot && battle.phase !== 'aim') continue;
      const slots = battle.arena.spawn[robot.team];
      const anchor = slots[robot.id % slots.length];
      const home = this.findSpawn(robot, anchor);
      if (!home) continue;
      Object.assign(robot, home, { hp: 100, vx: 0, vy: 0, spin: 0, tumbling: false });
      delete robot.jumpSpeed;
      delete robot.fallStartY;
      this.respawns.delete(robot.id);
    }
  }

  private findSpawn(robot: Robot, anchor: number): Point | undefined {
    const { battle } = this;
    for (const dx of [0, -32, 32, -64, 64, -100, 100, -160, 160]) {
      const x = anchor + dx;
      if (x < 20 || x > battle.arena.width - 20) continue;
      const y = battle.terrain.surface(x);
      if (y >= battle.waterY - 24 || !battle.terrain.solid(x - 7, y + 6) ||
          !battle.terrain.solid(x + 7, y + 6) ||
          battle.robots.some(other => other !== robot && other.hp > 0 && Math.hypot(x - other.x, y - other.y) < 44)) continue;
      return { x, y };
    }
  }

  private directTurn(): void {
    const { battle } = this;
    const actor = battle.active;
    const enemy = battle.robots.filter(robot => robot.hp > 0 && robot.team !== actor.team)
      .sort((a, b) => Math.abs(a.x - actor.x) - Math.abs(b.x - actor.x))[0];
    if (!enemy) return;
    const elapsed = battle.turnSeconds - battle.remaining;
    const direction: Direction = enemy.x < actor.x ? -1 : 1;
    if (elapsed < .38) {
      battle.moveDirection = direction;
      if (elapsed >= .15 && this.jumped !== battle.turn) {
        this.jumped = battle.turn;
        battle.setAim({ direction });
        battle.jump(battle.turn % 4 === 0);
      }
    } else battle.moveDirection = 0;
    if (elapsed < 1.05) return;

    const weapon = battle.turn % 4 < 2 ? 'slag' : 'bolt';
    const target = weapon === 'bolt' ? battle.barrels.find(barrel =>
      Math.sign(barrel.x - actor.x) === direction && Math.abs(barrel.x - actor.x) < 290) : undefined;
    const goal = target ?? enemy;
    let best = Infinity;
    let aim: Aim = { angle: 22, power: 55, direction, fuse: 2 };
    for (const angle of [-25, -8, 12, 27, 44, 60]) {
      for (const power of [32, 52, 72, 92]) {
        const candidate = { angle, power, direction, fuse: 2 };
        const shot = launch(actor, candidate, weapon, battle.arena.width);
        predict(shot, battle.terrain, battle.robots, battle.wind, undefined, 270);
        const distance = Math.hypot(shot.x - goal.x, shot.y - goal.y + 16);
        if (distance < best) {
          best = distance;
          aim = candidate;
        }
      }
    }
    if (weapon === 'slag') battle.ammo[actor.team].slag = Math.max(1, battle.ammo[actor.team].slag);
    battle.select(weapon);
    battle.setAim(aim);
    battle.fire();
  }
}
