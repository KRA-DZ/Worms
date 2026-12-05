import { drawWeapon } from './weapon-art';
import Phaser from 'phaser';
import { ROBOT_HEIGHT, STEP, airPower, launch, predict, type Point } from './ballistics';
import { Battle, TURN_SECONDS } from './battle';
import { chooseShot } from './ai';
import { AI_DIFFICULTIES, ARENAS, ART_ASSETS, TEAMS, WEAPONS, type Arena } from './content';
import { paintLandscape } from './landscape-background';
import { paintTerrain } from './paint-terrain';
import type { Skin } from './profile';
import type { Sound } from './sound';
import { assetUrl } from '../platform/assets';

interface FieldUi {
  ready(): void;
  changed(battle: Battle): void;
  startedTurn(battle: Battle): void;
  finished(battle: Battle): void;
}

interface Particle extends Point {
  vx: number;
  vy: number;
  life: number;
  ttl: number;
  size: number;
  color: number;
}

const teamColors = [0xffc34c, 0x83d7f0] as const;

export class Field extends Phaser.Scene {
  battle: Battle | null = null;
  paused = false;
  robotSkin: Skin | null = null;
  weaponSkin: Skin | null = null;
  private displayBattle!: Battle;
  private back!: Phaser.GameObjects.Image;
  private ground!: Phaser.Textures.CanvasTexture;
  private groundImage!: Phaser.GameObjects.Image;
  private graphics!: Phaser.GameObjects.Graphics;
  private robots: Phaser.GameObjects.Image[] = [];
  private health: Phaser.GameObjects.Text[] = [];
  private sparks: Particle[] = [];
  private pulls: (Point & { life: number })[] = [];
  private trail: Point[] = [];
  private aimTrail: Point[] = [];
  private aimKey = '';
  private drawnRevision = -1;
  private accumulator = 0;
  private uiTime = 0;

  constructor(private readonly ui: FieldUi, private readonly effectsSound: Sound) {
    super('arena');
  }

  preload(): void {
    for (const [key, file] of Object.entries(ART_ASSETS)) {
      this.load.image(key, assetUrl(file));
    }
  }

  create(): void {
    const arena = ARENAS[0];
    this.back = this.add.image(0, 0, arena.background).setOrigin(0);
    this.ground = this.textures.createCanvas('destructible-ground', arena.width, arena.height)!;
    this.groundImage = this.add.image(0, 0, this.ground.key).setOrigin(0);
    this.graphics = this.add.graphics().setDepth(3);
    this.selectArena(new Battle('local', arena));
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => this.pointerAim(pointer));
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (pointer.isDown) this.pointerAim(pointer);
    });
    this.ui.ready();
  }

  start(battle: Battle): void {
    this.battle = battle;
    this.paused = false;
    this.selectArena(battle);
    this.ui.changed(battle);
  }

  menu(arena: Arena): void {
    this.battle = null;
    this.paused = false;
    this.selectArena(new Battle('local', arena));
  }

  get playerCanAim(): boolean {
    const battle = this.battle;
    return !!battle && !this.paused && battle.phase === 'aim' &&
      (battle.mode === 'local' || battle.activeTeam === 0);
  }

  private selectArena(battle: Battle): void {
    const arena = battle.arena;
    this.displayBattle = battle;
    this.scale.setGameSize(arena.width, arena.height);
    this.cameras.main.setBackgroundColor(arena.palette.air);
    const backdrop = arena.landscape ? arena.id : arena.background;
    if (arena.landscape && !this.textures.exists(backdrop)) {
      const texture = this.textures.createCanvas(backdrop, arena.width, arena.height)!;
      paintLandscape(texture.context, arena);
      texture.refresh();
    }
    this.back.setTexture(backdrop).setDisplaySize(arena.width, arena.height);
    if (this.ground.width !== arena.width || this.ground.height !== arena.height) {
      this.ground.setSize(arena.width, arena.height);
      this.groundImage.setSizeToFrame();
    }
    this.robots.forEach(sprite => sprite.destroy());
    this.health.forEach(text => text.destroy());
    this.health = [];
    this.robots = battle.robots.map((robot, index) => {
      const sprite = this.add.image(0, 0, TEAMS[robot.team].sprite).setOrigin(0.5, 1).setDepth(2);
      sprite.setScale((ROBOT_HEIGHT + 5) / sprite.height);
      const text = this.add.text(0, 0, '', {
        fontFamily: 'monospace', fontSize: '16px', fontStyle: 'bold', color: '#f5eee4',
        stroke: '#211923', strokeThickness: 3,
      }).setOrigin(0.5).setDepth(4);
      this.health[index] = text;
      return sprite;
    });
    this.trail = [];
    this.sparks = [];
    this.pulls = [];
    this.aimKey = '';
    this.accumulator = 0;
    this.uiTime = 0;
    this.drawnRevision = -1;
    this.draw(0);
  }

  private pointerAim(pointer: Phaser.Input.Pointer): void {
    if (!this.playerCanAim || !this.battle) return;
    const battle = this.battle;
    if (battle.weapon === 'air') {
      battle.setAim({ power: airPower(battle.arena.width, pointer.x) });
      this.ui.changed(battle);
      return;
    }
    const dx = pointer.x - battle.active.x;
    const dy = battle.active.y - 24 - pointer.y;
    if (Math.hypot(dx, dy) < 18) return;
    battle.setAim({
      direction: dx < 0 ? -1 : 1,
      angle: Math.round(Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI),
    });
    this.ui.changed(battle);
  }

  update(time: number, elapsed: number): void {
    const battle = this.battle;
    if (battle && !this.paused && battle.phase !== 'finished') {
      const previousTurn = battle.turn;
      const previousPhase = battle.phase;
      this.accumulator += Math.min(elapsed / 1000, 0.25);
      if (battle.mode === 'ai' && battle.activeTeam === 1 && battle.phase === 'aim') this.takeAiTurn(battle);

      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        battle.step();
        if (battle.turn !== previousTurn || battle.winner !== null) break;
      }
      this.playEffects(battle);
      if (battle.turn !== previousTurn) {
        this.ui.startedTurn(battle);
      }
      if (battle.winner !== null) this.ui.finished(battle);

      if (time - this.uiTime > 85 || battle.phase !== previousPhase || battle.turn !== previousTurn) {
        this.uiTime = time;
        this.ui.changed(battle);
      }
    }
    if (!this.paused) this.tickParticles(Math.min(elapsed / 1000, 0.06));
    this.draw(time);
  }

  private takeAiTurn(battle: Battle): void {
    const elapsed = TURN_SECONDS - battle.remaining;
    if (elapsed < 0.7) return;
    const supply = battle.supplies.find(item =>
      (item.kind === 'ammo' || battle.active.hp < 100) &&
      Math.abs(item.x - battle.active.x) < Math.min(115, battle.fuel + 20)
    );
    if (supply && elapsed < 3 && Math.abs(supply.y - battle.active.y) < 70) {
      const dx = supply.x - battle.active.x;
      battle.moveDirection = Math.abs(dx) < 14 ? 0 : dx < 0 ? -1 : 1;
      return;
    }
    const enemy = battle.robots
      .filter(robot => robot.team === 0 && robot.hp > 0)
      .sort((a, b) => Math.abs(a.x - battle.active.x) - Math.abs(b.x - battle.active.x))[0];

    if (elapsed < 1.18 && enemy && Math.abs(enemy.x - battle.active.x) > 540) {
      battle.moveDirection = enemy.x < battle.active.x ? -1 : 1;
    }
    if (elapsed < 1.38) return;
    battle.moveDirection = 0;
    const choice = chooseShot(battle);
    const difficulty = AI_DIFFICULTIES[battle.difficulty];
    battle.select(choice.weapon);
    battle.setAim({
      ...choice.aim,
      angle: choice.aim.angle + (Math.random() - 0.5) * difficulty.angleError,
      power: choice.aim.power + (Math.random() - 0.5) * difficulty.powerError,
    });
    battle.fire();
  }

  private playEffects(battle: Battle): void {
    for (const effect of battle.effects.splice(0)) {
      if (effect.type === 'shot') {
        this.trail = [];
        this.effectsSound.play('shot');
      } else if (effect.type === 'bounce' || effect.type === 'jump') {
        this.effectsSound.play(effect.type);
      } else if (effect.type === 'blast') {
        this.effectsSound.play('blast');
        this.scatter(effect.x, effect.y, WEAPONS[effect.weapon].color, WEAPONS[effect.weapon].radius);
        if (effect.weapon === 'magnet') this.pulls.push({ x: effect.x, y: effect.y, life: 0.46 });
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.cameras.main.shake(170, WEAPONS[effect.weapon].radius / 28000);
        }
      } else if (effect.type === 'damage' || effect.type === 'supply') {
        const supply = effect.type === 'supply';
        if (supply) this.effectsSound.play('select');
        const label = this.add.text(effect.x, effect.y - 22, supply ? effect.text : String(-effect.value), {
          fontFamily: 'monospace', fontSize: supply ? '18px' : '23px', fontStyle: 'bold', color: supply ? '#c1ffe2' : '#fff3d4',
          stroke: '#552e2f', strokeThickness: 6,
        }).setOrigin(0.5).setDepth(6);
        this.tweens.add({ targets: label, y: label.y - 46, alpha: 0, duration: 900, onComplete: () => label.destroy() });
      }
    }
  }

  private tickParticles(dt: number): void {
    for (const pulse of this.pulls) pulse.life -= dt;
    this.pulls = this.pulls.filter(pulse => pulse.life > 0);
    this.sparks = this.sparks.filter(particle => particle.life > 0);
    for (const particle of this.sparks) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vy += 420 * dt;
    }
  }

  private scatter(x: number, y: number, color: number, radius: number): void {
    for (let index = 0; index < 39; index++) {
      const direction = Math.random() * Math.PI * 2;
      const speed = 42 + Math.random() * radius * 2.6;
      const ttl = 0.18 + Math.random() * 0.48;
      this.sparks.push({
        x, y,
        vx: Math.cos(direction) * speed,
        vy: Math.sin(direction) * speed - 48,
        life: ttl, ttl,
        size: index % 4 === 0 ? 10 : 4 + Math.random() * 4,
        color: index % 3 === 0 ? 0xfff0b2 : index % 4 === 0 ? 0x7d514d : color,
      });
    }
  }

  private robotTexture(skin: Skin): string {
    const key = 'skin-' + skin.id;
    if (this.textures.exists(key)) return key;
    const source = this.textures.get(TEAMS[0].sprite).getSourceImage() as HTMLImageElement;
    const texture = this.textures.createCanvas(key, source.width, source.height)!;
    const context = texture.context;
    context.drawImage(source, 0, 0);
    const image = context.getImageData(0, 0, source.width, source.height);
    for (let index = 0; index < image.data.length; index += 4) {
      const [red, green, blue, alpha] = image.data.subarray(index, index + 4);
      if (alpha === 0 || red - blue < 34 || red - green < 13) continue;
      const light = (red * 0.62 + green * 0.30 + blue * 0.08) / 220;
      image.data[index] = (skin.tint >> 16 & 255) * light;
      image.data[index + 1] = (skin.tint >> 8 & 255) * light;
      image.data[index + 2] = (skin.tint & 255) * light;
    }
    context.putImageData(image, 0, 0);
    texture.refresh();
    return key;
  }

  private draw(time: number): void {
    const battle = this.displayBattle;
    if (this.drawnRevision !== battle.terrain.revision) {
      paintTerrain(this.ground.context, battle.terrain);
      this.ground.refresh();
      this.drawnRevision = battle.terrain.revision;
    }

    const graphics = this.graphics.clear();
    battle.robots.forEach((robot, index) => {
      const sprite = this.robots[index];
      const label = this.health[index];
      const isActive = this.battle !== null && robot.id === battle.activeId && battle.phase !== 'finished';
      sprite.setVisible(robot.hp > 0);
      label.setVisible(robot.hp > 0 && this.battle !== null);
      if (robot.hp <= 0) return;

      const walking = isActive && battle.moveDirection !== 0 && battle.phase === 'aim' && !this.paused;
      const bob = walking ? Math.abs(Math.sin(time * 0.02)) * 2.5 : 0;
      const x = Math.round(robot.x);
      const y = Math.round(robot.y - bob);
      const texture = robot.team === 0 && this.robotSkin ? this.robotTexture(this.robotSkin) : TEAMS[robot.team].sprite;
      if (sprite.texture.key !== texture) sprite.setTexture(texture);
      const tilt = walking ? Math.sin(time * 0.02) * 0.06 : Math.max(-0.2, Math.min(0.2, robot.vx / 1100));
      sprite.setPosition(x, y).setFlipX(robot.facing === -1).setRotation(tilt);
      const color = teamColors[robot.team];
      const angle = isActive ? battle.aim.angle * Math.PI / 180 : 0.12;
      const startX = x + robot.facing * 10;
      const startY = y - 24;
      const weapon = isActive ? battle.weapon : 'bolt';
      const barrel = (robot.team === 0 ? this.weaponSkin?.tint : undefined) ??
        (isActive ? WEAPONS[weapon].color : color);
      const rotation = robot.facing === 1 ? -angle : Math.PI + angle;
      drawWeapon(graphics, weapon, startX + robot.facing * 12, startY, rotation, barrel, 3);

      if (!this.battle) return;
      graphics.fillStyle(0x24212a, 0.9).fillRect(x - 21, y - 55, 42, 7);
      graphics.fillStyle(color).fillRect(x - 19, y - 53, Math.round(robot.hp * 0.38), 3);
      label.setText(String(robot.hp)).setPosition(x, y - 64);
      if (isActive) {
        const top = y - 78 - (this.paused ? 0 : Math.round(Math.sin(time * 0.007) * 2));
        graphics.fillStyle(color).fillTriangle(x - 6, top - 4, x + 6, top - 4, x, top + 3);
      }
    });

    for (const mine of battle.mines) {
      const x = Math.round(mine.x);
      const y = Math.round(mine.y);
      const armed = battle.turn >= mine.armsAt;
      const led = armed && Math.floor(time / 300) % 2 === 0 ? 0xff7c73 : 0xffb76b;
      graphics.fillStyle(0x231e27).fillRect(x - 11, y - 10, 22, 10);
      graphics.fillStyle(0xa9826c).fillRect(x - 8, y - 8, 16, 5);
      graphics.fillStyle(led).fillRect(x - 2, y - 11, 4, 5);
    }
    for (const supply of battle.supplies) {
      const x = Math.round(supply.x);
      const y = Math.round(supply.y);
      const color = supply.kind === 'ammo' ? 0xffcc75 : 0x9fe0c6;
      if (supply.y < battle.terrain.surface(supply.x, supply.y)) {
        graphics.lineStyle(2, 0xf2e5d7, 0.8);
        graphics.lineBetween(x - 17, y - 37, x - 8, y - 20);
        graphics.lineBetween(x + 17, y - 37, x + 8, y - 20);
        graphics.fillStyle(color).fillRect(x - 16, y - 45, 32, 8);
        graphics.fillRect(x - 11, y - 49, 22, 5);
      }
      graphics.fillStyle(0x211c23).fillRect(x - 13, y - 22, 26, 22);
      graphics.fillStyle(color).fillRect(x - 11, y - 20, 22, 17);
      graphics.fillStyle(0x44332f).fillRect(x - 7, y - 13, 14, 4);
      if (supply.kind === 'repair') graphics.fillRect(x - 2, y - 18, 4, 14);
    }

    if (this.playerCanAim) {
      const { active, aim, weapon, terrain, wind } = battle;
      const key = [Math.round(active.x / 2), Math.round(active.y / 2), aim.angle, aim.power, aim.direction, aim.fuse, weapon, wind, terrain.revision].join(',');
      if (key !== this.aimKey) {
        this.aimKey = key;
        this.aimTrail = [];
        predict(launch(active, aim, weapon, battle.arena.width), terrain, battle.robots, wind, this.aimTrail, weapon === 'air' ? 180 : 49);
      }
      this.aimTrail.forEach((point, index) => {
        if (index < 1 || point.y < 0) return;
        const alpha = weapon === 'air' ? 0.72 : 0.85 - index * 0.049;
        graphics.fillStyle(0xffefd0, alpha).fillRect(Math.round(point.x), Math.round(point.y), 4, 4);
      });
      const target = this.aimTrail.at(-1);
      if (weapon === 'air' && target) {
        graphics.lineStyle(3, WEAPONS.air.color, 0.92).strokeCircle(target.x, target.y, 13);
        graphics.lineBetween(target.x - 19, target.y, target.x + 19, target.y);
      }
    }

    if (battle.projectile) {
      const { x, y, weapon } = battle.projectile;
      if (!this.paused) {
        this.trail.push({ x, y });
        if (this.trail.length > 10) this.trail.shift();
      }
      const color = WEAPONS[weapon].color;
      this.trail.forEach((point, index) => graphics.fillStyle(color, (index + 1) * 0.06).fillRect(point.x - 2, point.y - 2, 4, 4));
      const { vx, vy } = battle.projectile;
      drawWeapon(graphics, weapon, x, y, weapon === 'slag' || weapon === 'mine' ? time * 0.012 : Math.atan2(vy, vx), color, 2);
    }

    for (const particle of this.sparks) {
      graphics.fillStyle(particle.color, Math.min(1, particle.life / particle.ttl * 1.8))
        .fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
    }
    for (const pulse of this.pulls) {
      const fraction = pulse.life / 0.46;
      graphics.lineStyle(3, WEAPONS.magnet.color, fraction)
        .strokeCircle(pulse.x, pulse.y, Math.max(12, fraction * WEAPONS.magnet.radius));
    }
  }
}
