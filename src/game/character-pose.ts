import type { Robot } from './battle';
import type { Terrain } from './terrain';

export class CharacterPose {
  private clock = 0;
  private lastVy = 0;
  private ground = true;
  private stride = 0;
  private slope = 0;
  private squash = 0;
  private hit = 0;
  private spin = 0;
  private spinRate = 0;
  private takeoff = 0;
  private x: number;
  private y: number;
  private hp: number;
  private facing: number;

  constructor(robot: Robot) {
    this.x = robot.x;
    this.y = robot.y;
    this.hp = robot.hp;
    this.facing = robot.facing;
  }

  backflip(facing: number): void {
    this.spinRate = -facing * 7;
  }

  update(robot: Robot, terrain: Terrain, walking: boolean, dt: number) {
    this.clock+=dt;
    const hurt=robot.hp<this.hp;
    const hardLanding=this.lastVy>350 && robot.vy<=0;
    this.lastVy=robot.vy;
    const grounded = robot.vy === 0;
    const distance = Math.abs(robot.x - this.x);
    const step = walking && grounded && distance > 0.01;
    const blend = 1 - Math.exp(-dt * 16);
    this.facing += (robot.facing - this.facing) * blend;
    const previousStep = Math.floor(this.stride / Math.PI);
    if (step) this.stride += distance * 0.18;
    const left = terrain.surface(robot.x - 7, robot.y - 7);
    const right = terrain.surface(robot.x + 7, robot.y - 7);
    const slope = grounded && Math.max(Math.abs(left - robot.y), Math.abs(right - robot.y)) < 12
      ? Math.atan2(right - left, 14) * 0.55 : 0;
    this.slope += (slope - this.slope) * blend;
    if (this.ground && !grounded && robot.vy < 0) this.takeoff = 0.08;
    if (!this.ground && grounded) this.squash = 0.22;
    if (robot.hp < this.hp) {
      this.hit = 0.44;
      if (Math.hypot(robot.vx, robot.vy) > 90) this.spinRate = Math.sign(robot.vx || robot.facing) * 9;
    }
    if (!grounded) this.spin += this.spinRate * dt;
    else {
      this.spinRate = 0;
      this.spin = Math.atan2(Math.sin(this.spin), Math.cos(this.spin)) * (1 - blend);
    }
    const anticipation = this.takeoff / 0.08;
    const stretch = grounded ? -this.squash+.021*Math.sin(this.clock*3+robot.id) : (1 - anticipation) * Math.min(.13, Math.abs(robot.vy) / 1600) - .18 * anticipation;
    if (grounded) this.y = robot.y;
    const y = robot.y + (this.y - robot.y) * anticipation - (step ? Math.abs(Math.sin(this.stride)) * 2.5 : 0);
    this.x = robot.x;
    this.hp = robot.hp;
    this.ground = grounded;
    this.squash *= 1 - blend;
    this.takeoff = Math.max(0, this.takeoff - dt);
    this.hit = Math.max(0, this.hit - dt);
    return {
      footstep: step && Math.floor(this.stride / Math.PI) !== previousStep,
      hurt, hardLanding, blink:(this.clock+robot.id*.71)%3.9<.105, stride:this.stride, y, rotation: this.slope + this.spin + (step ? Math.sin(this.stride) * Math.PI / 22.5 : 0),
      sx: .4 * this.facing * (1 - stretch), sy: .4 * (1 + stretch),
      flash: this.hit > 0 && Math.floor(this.hit * 18) % 2 === 1,
    };
  }
}
