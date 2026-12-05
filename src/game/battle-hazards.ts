import { STEP } from './ballistics';
import type { HazardPool } from './content';
import type { Battle } from './battle';

export interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  kind: HazardPool['kind'] | 'fragment';
}

export class BattleHazards {
  readonly droplets: Droplet[] = [];
  readonly puddles: (HazardPool & { life: number })[] = [];
  clock = 0;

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
          this.puddles.push({kind:drop.kind,x:drop.x-21,y:drop.y-5,width:42,depth:25,life:4});
          terrain.carve(drop.x,drop.y,12);
        }
      }
      if (hit || drop.age > 2.5 || drop.y >= battle.waterY) this.droplets.splice(i,1);
    }
    for (let i=this.puddles.length-1;i>=0;i--) {
      this.puddles[i].life -= STEP;
      if (this.puddles[i].life <= 0) this.puddles.splice(i,1);
    }
    this.clock += STEP;
    if (this.clock < .25) return;
    this.clock -= .25;
    for (const pool of [...(battle.arena.hazards ?? []), ...this.puddles]) {
      for (const robot of battle.robots) {
        if (!robot.hp || robot.x < pool.x || robot.x > pool.x+pool.width ||
            robot.y < pool.y || robot.y > pool.y+pool.depth+8) continue;
        const damage = Math.min(robot.hp,pool.kind === 'acid' ? 4 : 6);
        robot.hp -= damage;
        battle.effects.push({type:'damage',x:robot.x,y:robot.y-35,value:damage});
        if (terrain.solid(robot.x,robot.y+2)) terrain.carve(robot.x,robot.y+2,8);
      }
    }
  }
}

export type HazardCheckpoint = Pick<BattleHazards,'droplets'|'puddles'|'clock'>;
