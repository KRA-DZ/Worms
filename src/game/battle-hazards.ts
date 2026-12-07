import { STEP } from './ballistics';
import type { HazardPool } from './content';
import type { Battle } from './battle';
import type { Terrain } from './terrain';

export interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  kind: HazardPool['kind'] | 'fragment';
}

interface LiquidStrip { x: number; y: number; width: number; depth: number }

function containedLiquid(pool: HazardPool, terrain: Terrain): LiquidStrip[] {
  const size = terrain.arena.cellSize;
  const left = Math.max(0, Math.floor(pool.x / size) - 2);
  const right = Math.min(terrain.columns - 1, Math.ceil((pool.x + pool.width) / size) + 2);
  const top = Math.max(0, Math.ceil(pool.y / size));
  const bottom = Math.min(terrain.rows - 1, Math.ceil((pool.y + pool.depth) / size) + 1);
  const center = Math.floor((pool.x + pool.width / 2) / size);
  if (top > bottom || terrain.cell(center, top)) return [];
  const width = right - left + 1;
  const seen = new Uint8Array(width * (bottom - top + 1));
  const queue = [center - left];
  seen[queue[0]] = 1;
  for (let i = 0; i < queue.length; i++) {
    const index = queue[i], x = index % width, y = Math.floor(index / width);
    if (x === 0 || x === width - 1 || y === bottom - top) return [];
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1]]) {
      const next = index + dx + dy * width;
      if (y + dy < 0 || seen[next] || terrain.cell(left + x + dx, top + y + dy)) continue;
      seen[next] = 1;
      queue.push(next);
    }
  }
  const strips: LiquidStrip[] = [];
  for (let x = 0; x < width; x++) {
    for (let y = 0; y <= bottom - top; y++) {
      if (!seen[y * width + x]) continue;
      const start = y;
      while (seen[(y + 1) * width + x]) y++;
      strips.push({ x: (left + x) * size, y: (top + start) * size, width: size, depth: (y - start + 1) * size });
    }
  }
  return strips;
}

export class BattleHazards {
  readonly droplets: Droplet[] = [];
  readonly puddles: (HazardPool & { life: number })[] = [];
  clock = 0;
  private revision = -1;
  private waterY = Infinity;
  private liquids: { pool: HazardPool; strips: LiquidStrip[] }[] = [];

  visiblePools(battle: Battle): ReadonlyArray<{ pool: HazardPool; strips: LiquidStrip[] }> {
    if (this.revision === battle.terrain.revision && this.waterY === battle.waterY) return this.liquids;
    this.revision = battle.terrain.revision;
    this.waterY = battle.waterY;
    this.liquids = [];
    const update = (pool: HazardPool) => {
      const strips = pool.y < this.waterY ? containedLiquid(pool, battle.terrain)
        .filter(strip => strip.y + strip.depth <= this.waterY) : [];
      if (strips.length) this.liquids.push({ pool, strips });
      return strips.length > 0;
    };
    (battle.arena.hazards ?? []).forEach(update);
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      if (!update(this.puddles[i])) this.puddles.splice(i, 1);
    }
    return this.liquids;
  }

  burst(x: number, y: number, kind: Droplet['kind']): void {
    for (let i=0; i<5; i++) {
      this.droplets.push({x,y:y-8,vx:(i-2)*83,vy:-142-25*(i%3),age:0,kind});
    }
  }

  step(battle: Battle): void {
    const { terrain } = battle;
    for (let i=this.droplets.length-1;i>=0;i--) {
      const drop = this.droplets[i];
      drop.age += STEP;
      drop.vy += 460*STEP;
      drop.x += drop.vx*STEP;
      drop.y += drop.vy*STEP;
      const hit = terrain.solid(drop.x,drop.y);
      if (hit && drop.x >= 0 && drop.x < battle.arena.width && drop.y < battle.waterY) {
        if (drop.kind === 'fragment') battle.detonateFragment(drop);
        else {
          this.puddles.push({kind:drop.kind,x:drop.x-21,y:drop.y+2,width:42,depth:25,life:4});
          terrain.carve(drop.x,drop.y,12);
        }
      }
      if (hit || drop.age > 2.5 || drop.y >= battle.waterY) this.droplets.splice(i,1);
    }
    for (let i=this.puddles.length-1;i>=0;i--) {
      this.puddles[i].life -= STEP;
      if (this.puddles[i].life <= 0) {
        this.puddles.splice(i, 1);
        this.revision = -1;
      }
    }
    this.visiblePools(battle);
    this.clock += STEP;
    if (this.clock < .25) return;
    this.clock -= .25;
    for (const { pool } of this.liquids) {
      for (const robot of battle.robots) {
        if (!robot.hp) continue;
        const liquid = this.visiblePools(battle).find(entry => entry.pool === pool);
        if (!liquid?.strips.some(strip => robot.x >= strip.x && robot.x < strip.x + strip.width &&
            robot.y >= strip.y && robot.y <= strip.y + strip.depth + 2)) continue;
        const damage = Math.min(robot.hp,pool.kind === 'acid' ? 4 : 6);
        battle.damageRobot(robot, damage);
        if (terrain.solid(robot.x,robot.y+2)) terrain.carve(robot.x,robot.y+2,8);
      }
    }
  }
}

export type HazardCheckpoint = Pick<BattleHazards,'droplets'|'puddles'|'clock'>;
