import { AttractBattle } from './attract';
import { BattleCamera } from './battle-camera';
import { SkyLayers } from './sky-layers';
import { CharacterPose } from './character-pose';
import { CHARACTERS } from './characters';
import { arenaBackdrop, BLAST_FRAMES, blastSprite, IMAGE_FILES, projectileSprite, SPRITES, weaponSprite } from '../config/assets';
import { BLAST_DURATION, drawBlast, drawShot, type BlastAnimation } from './weapon-effects';
import Phaser from 'phaser';
import { ROBOT_HEIGHT, STEP, directFire, JETPACK_FUEL, airPower, launch, predict, type Point } from './ballistics';
import { Battle } from './battle';
import { chooseShot } from './ai';
import { AI_DIFFICULTIES, targetsFromAbove, ARENAS, WEAPONS, robotNicknames, type Arena } from './content';
import { BIOME_TILES } from './biome-art';
import { paintTerrain } from './paint-terrain';
import type { Skin } from './profile';
import type { Sound } from './audio';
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
  private attract: AttractBattle | null = null;
  private attractArena: Arena = ARENAS[0];
  private castOffset = 0;
  private cameraRig = new BattleCamera();
  private sky!: SkyLayers;
  private charge: { source: 'pointer' | 'key'; start: number; turn: number } | null = null;
  private chargeAim: Point | null = null;
  private gesture: { id: number; x: number; y: number; lastX: number; lastY: number; pan: boolean } | null = null;
  private back!: Phaser.GameObjects.Image;
  private ground!: Phaser.Textures.CanvasTexture;
  private groundImage!: Phaser.GameObjects.Image;
  private feet!: Phaser.GameObjects.Graphics;
  private recoil = 0;
  private graphics!: Phaser.GameObjects.Graphics;
  private robots: Phaser.GameObjects.Image[] = [];
  private poses: CharacterPose[] = [];
  private weapons: Phaser.GameObjects.Image[] = [];
  private overlays: Phaser.GameObjects.Image[] = [];
  private overlayCount = 0;
  private floating = new Set<Phaser.GameObjects.Text>();
  private health: Phaser.GameObjects.Text[] = [];
  private nicknames: string[] = [];
  private sparks: Particle[] = [];
  private blasts: BlastAnimation[] = [];
  private trail: Point[] = [];
  private drawnRevision = -1;
  private accumulator = 0;
  private uiTime = 0;

  constructor(private readonly ui: FieldUi, private readonly effectsSound: Sound) {
    super('arena');
  }

  preload(): void {
    for (const tile of Object.values(BIOME_TILES)) {
      const file='textures/biome_'+tile+'.png';
      this.load.image(tile,window.lastBoltAssets?.[file] ?? import.meta.env.BASE_URL+file);
    }
    for (const [key, file] of Object.entries(IMAGE_FILES)) {
      this.load.image(key, assetUrl(file));
    }
    for (const { key, file, frameWidth, frameHeight } of BLAST_FRAMES) {
      this.load.spritesheet(key, assetUrl(file), { frameWidth, frameHeight });
    }
  }

  create(): void {
    const arena = ARENAS[0];
    this.back = this.add.image(0, 0, arenaBackdrop(arena)).setOrigin(0).setDepth(-4);
    this.sky = new SkyLayers(this);
    this.ground = this.textures.createCanvas('destructible-ground', arena.width, arena.height)!;
    this.groundImage = this.add.image(0, 0, this.ground.key).setOrigin(0);
    this.feet=this.add.graphics().setDepth(1.7);
    this.graphics = this.add.graphics().setDepth(3);
    this.menu(arena);
    this.bindCanvas(this.game.canvas);
    this.ui.ready();
  }

  start(battle: Battle): void {
    this.attract = null;
    this.battle = battle;
    this.paused = false;
    this.selectArena(battle);
    this.ui.changed(battle);
  }

  menu(arena: Arena): void {
    this.battle = null;
    this.paused = false;
    this.attractArena = arena;
    this.restartAttract();
  }

  private restartAttract(): void {
    this.attract = new AttractBattle(this.attractArena, this.castOffset++);
    this.selectArena(this.attract.battle);
  }

  dropAt(clientX: number, clientY: number): void {
    if (!this.attract || this.paused) return;
    const canvas = this.game.canvas;
    const bounds = canvas.getBoundingClientRect();
    const point = this.cameras.main.getWorldPoint((clientX - bounds.left) * canvas.width / bounds.width,
      (clientY - bounds.top) * canvas.height / bounds.height);
    this.attract.drop(point.x, point.y);
  }

  get playerCanAim(): boolean {
    const battle = this.battle;
    return !!battle && !this.paused && battle.canAim &&
      (battle.mode === 'local' || battle.activeTeam === 0);
  }

  get playerCanMove(): boolean {
    const b = this.battle;
    return !!b && b.canMove && !this.paused && (b.mode === 'local' || b.activeTeam === 0);
  }

  inspect(dx: number, dy: number): void {
    this.cameraRig.pan(dx, dy, this.cameras.main.zoom);
  }

  private selectArena(battle: Battle): void {
    const arena = battle.arena;
    this.displayBattle = battle;
    this.cameraRig.reset(battle);
    this.cameraRig.update(this.cameras.main, battle, !!this.battle, 0);

    this.gesture = null;
    this.cancelCharge();
    this.cameras.main.setBackgroundColor(arena.palette.air);
    this.sky.reset(arena, this.back);
    if (this.ground.width !== arena.width || this.ground.height !== arena.height) {
      this.ground.setSize(arena.width, arena.height);
      this.groundImage.setSizeToFrame();
    }
    this.robots.forEach(sprite => sprite.destroy());
    this.weapons.forEach(sprite => sprite.destroy());
    this.weapons = [];
    for (const label of this.floating) {
      this.tweens.killTweensOf(label);
      label.destroy();
    }
    this.floating.clear();
    this.health.forEach(text => text.destroy());
    this.health = [];
    this.nicknames = robotNicknames(battle.teamStyles, battle.arena.spawn[0].length, battle.arena.layoutSeed ?? 0);
    this.recoil=0;
    this.poses = battle.robots.map(robot => new CharacterPose(robot));
    this.robots = battle.robots.map((robot, index) => {
      const sprite = this.add.image(0, 0, (this.attract?.cast[index] ?? battle.teamStyles[robot.team]))
        .setOrigin(0.5, 126 / 128).setDepth(2);
      this.weapons.push(this.add.image(0, 0, weaponSprite('bolt')).setDepth(4).setDisplaySize(41, 20));
      const text = this.add.text(0, 0, '', {
        fontFamily: '"Rubik", "Segoe UI", sans-serif', fontSize: '13px', fontStyle: 'bold',
        color: '#fff8ed', stroke: '#111', strokeThickness: 3, resolution: 4,
      }).setOrigin(0.5).setDepth(4);
      text.texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
      this.health[index] = text;
      return sprite;
    });
    this.trail = [];
    this.sparks = [];
    this.blasts = [];
    this.accumulator = 0;
    this.uiTime = 0;
    this.drawnRevision = -1;
    this.draw(0);
  }

  cancelCharge(): void { this.charge = null; this.chargeAim = null; }

  beginCharge(source: 'pointer' | 'key'): void {
    if (this.playerCanMove && this.battle?.rope) { this.battle.releaseRope(); return; }
    if (source === 'pointer' && this.playerCanMove && this.battle?.jetpackFuel) {
      this.battle.dropJetpack();
      return;
    }
    if (this.playerCanAim && this.battle && !this.charge) {
      // A pointer click commits on release so dragging can still pan the camera.
      if (source === 'key' && directFire(this.battle.weapon)) {
        this.battle.setAim({power:100});
        this.battle.fire();
        this.ui.changed(this.battle);
        return;
      }
      this.charge = { source, start: performance.now(), turn: this.battle.turn };
    }
  }

  private chargePower(): number {
    return Math.min(100, 10 + (performance.now() - this.charge!.start) * .065);
  }

  releaseCharge(source: 'pointer' | 'key'): void {
    if (this.charge?.source !== source) return;
    const battle = this.battle;
    if (battle && this.playerCanAim && battle.turn === this.charge.turn) {
      if (!targetsFromAbove(battle.weapon)) battle.setAim({ power: directFire(battle.weapon) ? 100 : this.chargePower() });
      battle.fire();
      this.ui.changed(battle);
    }
    this.cancelCharge();
  }

  private bindCanvas(canvas: HTMLCanvasElement): void {
    const aim = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) * canvas.width / rect.width;
      const y = (e.clientY - rect.top) * canvas.height / rect.height;
      this.chargeAim = { x, y };
      this.pointerAim(this.cameras.main.getWorldPoint(x, y));
    };
    canvas.addEventListener('pointerdown', e => {
      if (!this.battle || this.paused || e.button > 1 || this.gesture) return;
      const pan = e.button === 1 || e.shiftKey;
      this.gesture = { id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,pan };
      canvas.setPointerCapture(e.pointerId);
      if (!pan) { aim(e); this.beginCharge('pointer'); }
    });
    canvas.addEventListener('pointermove', e => {
      const g = this.gesture;
      if (!g) { if (e.pointerType === 'mouse') aim(e); return; }
      if (g.id !== e.pointerId || this.paused) return;
      if (Math.hypot(e.clientX-g.x,e.clientY-g.y)>8) g.pan = true;
      if (g.pan) {
        this.cancelCharge();
        this.cameraRig.pan(e.clientX-g.lastX,e.clientY-g.lastY,this.cameras.main.zoom);
      }
      g.lastX=e.clientX; g.lastY=e.clientY;
    });
    canvas.addEventListener('pointerup', e => {
      if (this.gesture?.id !== e.pointerId) return;
      if (!this.gesture.pan) {
        aim(e);
        const battle=this.battle;
        if (battle && this.playerCanAim && ['homing','rope','teleport'].includes(battle.weapon) && this.chargeAim) {
          const point=this.cameras.main.getWorldPoint(this.chargeAim.x,this.chargeAim.y);
          const old=battle.aim.target;
          battle.setAim({target:{x:point.x,y:point.y}});
          if (battle.weapon==='homing' && (!old || Math.hypot(old.x-point.x,old.y-point.y)>18)) this.cancelCharge();
        }
        this.releaseCharge('pointer');
      }
      this.gesture = null;
    });
    const cancel = () => { this.gesture = null; this.cancelCharge(); };
    canvas.addEventListener('pointercancel', cancel);
    canvas.addEventListener('lostpointercapture', () => { if (this.gesture) cancel(); });
    window.addEventListener('blur', cancel);
    canvas.addEventListener('wheel', e => {
      if (!this.battle || this.paused) return;
      e.preventDefault();
      this.cameraRig.zoom(e.deltaY);
    }, { passive: false });
  }

  private pointerAim(pointer: Point): void {
    if (!this.playerCanAim || !this.battle || this.battle.inventoryOpen) return;
    const battle = this.battle;
    if (targetsFromAbove(battle.weapon)) {
      battle.setAim({ power: airPower(battle.arena.width, pointer.x) });
      return;
    }
    const dx = pointer.x - battle.active.x;
    const dy = battle.active.y - 24 - pointer.y;
    if (Math.hypot(dx, dy) < 18) return;
    battle.setAim({
      direction: dx < 0 ? -1 : 1,
      angle: battle.weapon === 'scarab' ? undefined : Math.round(Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI),
    });
  }

  update(time: number, elapsed: number): void {
    const battle = this.battle;
    if (battle && !this.paused && battle.phase !== 'finished') {
      const previousTurn = battle.turn;
      const previousPhase = battle.phase;
      this.accumulator += Math.min(elapsed / 1000, 0.25);
      if (battle.mode === 'ai' && battle.activeTeam === 1 && battle.canAim) this.takeAiTurn(battle);

      if (battle.mode === 'ai' && battle.activeTeam === 1 && battle.retreat > 0) {
        const dir = battle.aim.direction === 1 ? -1 : 1;
        const ahead = battle.active.x + dir*23;
        battle.moveDirection = Math.abs(battle.terrain.surface(ahead,battle.active.y-12)-battle.active.y) < 14 ? dir : 0;
      }
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        battle.step();
        if (battle.turn !== previousTurn || battle.winner !== null) break;
      }
      this.playEffects(battle);
      if (!this.playerCanAim || battle.turn !== previousTurn) this.cancelCharge();
      if (battle.turn !== previousTurn) {
        this.ui.startedTurn(battle);
      }
      if (battle.winner !== null) this.ui.finished(battle);

      if (time - this.uiTime > 85 || battle.phase !== previousPhase || battle.turn !== previousTurn) {
        this.uiTime = time;
        this.ui.changed(battle);
      }
    } else if (this.attract && !this.paused) {
      this.accumulator += Math.min(elapsed / 1000, .15);
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.attract.step();
        if (this.attract.finished) {
          this.restartAttract();
          break;
        }
      }
      this.playEffects(this.attract.battle);
    }
    if (!this.paused) this.tickParticles(Math.min(elapsed / 1000, 0.06));
    if (!this.paused) {
      const dt = Math.min(elapsed / 1000, .1);
      if (this.attract) this.cameraRig.updateAttract(this.cameras.main, this.displayBattle, dt);
      else this.cameraRig.update(this.cameras.main, this.displayBattle, true, dt);
    }
    if (this.charge?.source === 'pointer' && this.chargeAim) {
      this.pointerAim(this.cameras.main.getWorldPoint(this.chargeAim.x, this.chargeAim.y));
    }
    if (!this.paused) this.draw(time, Math.min(elapsed / 1000, 0.06));
  }

  private takeAiTurn(battle: Battle): void {
    const elapsed = battle.turnSeconds - battle.remaining;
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
      power: directFire(choice.weapon) ? 100 : choice.aim.power + (Math.random() - 0.5) * difficulty.powerError,
    });
    battle.fire();
  }

  private playEffects(battle: Battle): void {
    const sound = this.battle ? this.effectsSound : null;
    const damage = battle.effects.filter(effect => effect.type === 'damage');
    if (this.battle && damage.length) this.cameraRig.showDamage(damage);
    for (const effect of battle.effects.splice(0)) {
      if (effect.type === 'land' || effect.type === 'tick' || effect.type === 'mine-beep' || effect.type === 'sudden-death') sound?.play(effect.type);
      else if (effect.type === 'voice') sound?.voice(effect.skin, effect.hurt);
      else if (effect.type === 'fall') {
        sound?.play('splash');
        this.reaction(effect.x,effect.y-16,'👻',1050);
        for (let i=0;i<20;i++) {
          const life = .3 + Math.random()*.4;
          this.sparks.push({x:effect.x,y:effect.y,vx:(Math.random()-.5)*115,vy:-50-Math.random()*130,
            life,ttl:life,size:3+i%3,color:i%2 ? 0xb9f9ff : 0x55c7e9});
        }
      } else if (effect.type === 'shot') {
        this.trail = [];
        this.recoil=.2;
        if (battle.turn%3===1) this.reaction(battle.active.x+24,battle.active.y-42,'😏',680);
        sound?.play('shot');
      } else if (effect.type === 'bounce' || effect.type === 'jump') {
        if (effect.type === 'jump' && effect.backflip) this.poses[battle.activeId].backflip(battle.active.facing);
        sound?.play(effect.type === 'jump' && effect.backflip ? 'backflip' : effect.type);
      } else if (effect.type === 'blast') {
        this.cameraRig.explode(effect);
        sound?.play('blast');
        this.scatter(effect.x, effect.y, WEAPONS[effect.weapon].color, effect.radius);
        this.blasts.push({ x: effect.x, y: effect.y, weapon: effect.weapon, origin: effect.origin, radius: effect.radius, age: 0 });
        if (this.battle && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          this.cameras.main.shake(170, effect.radius / 28000);
        }
      } else if (effect.type === 'damage' || effect.type === 'supply') {
        const supply = effect.type === 'supply';
        if (supply) sound?.play('select');
        const label = this.add.text(effect.x, effect.y - (supply ? 22 : 42), supply ? effect.text : String(-effect.value), {
          fontFamily: 'Rubik, "Segoe UI", sans-serif' , fontSize: supply ? '18px' : '30px', fontStyle: 'bold', color: supply ? '#c1ffe2' : '#ffdc85',
          stroke: '#552e2f', strokeThickness: 6,
        }).setOrigin(0.5).setDepth(6);
        this.floatLabel(label, 46, 900);
      }
    }
  }

  private reaction(x:number,y:number,text:string,duration:number): void {
    const bubble=this.add.text(x,y,text,{fontFamily:'Rubik, sans-serif',fontSize:'18px',backgroundColor:'#302638',padding:{x:4,y:2},resolution:2}).setOrigin(.5,1).setDepth(6);
    this.floatLabel(bubble, 30, duration);
  }

  private floatLabel(label: Phaser.GameObjects.Text, rise: number, duration: number): void {
    this.floating.add(label);
    this.tweens.add({ targets: label, y: label.y - rise, alpha: 0, duration, onComplete: () => {
      this.floating.delete(label);
      label.destroy();
    }});
  }

  private tickParticles(dt: number): void {
    this.recoil=Math.max(0,this.recoil-dt);
    for (const blast of this.blasts) blast.age += dt;
    this.blasts = this.blasts.filter(blast => blast.age < BLAST_DURATION);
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

  private recolorTexture(sourceKey: string, tint: number): string {
    const key = `${sourceKey}-tint-${tint}`;
    if (this.textures.exists(key)) return key;
    const source = this.textures.get(sourceKey).getSourceImage() as HTMLImageElement;
    const texture = this.textures.createCanvas(key, source.width, source.height)!;
    const context = texture.context;
    context.drawImage(source, 0, 0);
    const image = context.getImageData(0, 0, source.width, source.height);
    for (let index = 0; index < image.data.length; index += 4) {
      const [red, green, blue, alpha] = image.data.subarray(index, index + 4);
      if (alpha === 0 || red - blue < 34 || red - green < 13) continue;
      const light = (red * 0.62 + green * 0.30 + blue * 0.08) / 220;
      image.data[index] = (tint >> 16 & 255) * light;
      image.data[index + 1] = (tint >> 8 & 255) * light;
      image.data[index + 2] = (tint & 255) * light;
    }
    context.putImageData(image, 0, 0);
    texture.refresh();
    return key;
  }

  private overlay(key: string, x: number, y: number, depth: number, frame?: number): Phaser.GameObjects.Image {
    const index = this.overlayCount++;
    const image = this.overlays[index] ?? (this.overlays[index] = this.add.image(x, y, key));
    return image.setTexture(key, frame).setPosition(x, y).setDepth(depth).setOrigin(0.5).setRotation(0)
      .setFlip(false, false).setAlpha(1).setVisible(true);
  }

  private drawLabelPill(graphics: Phaser.GameObjects.Graphics, label: Phaser.GameObjects.Text): void {
    graphics.fillStyle(0x17141c, .9)
      .fillRoundedRect(label.x - label.displayWidth / 2 - 5, label.y - label.displayHeight / 2 - 2,
        label.displayWidth + 10, label.displayHeight + 4, 8);
  }

  private draw(time: number, dt = 0): void {
    const battle = this.displayBattle;
    if (this.drawnRevision !== battle.terrain.revision) {
      const context = this.ground.context;
      const { craters, columns, rows } = battle.terrain;
      const size = battle.arena.cellSize;
      const dirty = this.drawnRevision < 0 ? [] : craters.slice(this.drawnRevision);
      const rect = dirty.length ? {
        left: Math.max(0, Math.floor(Math.min(...dirty.map(([x,,r]) => x-r-12))/size)),
        top: Math.max(0, Math.floor(Math.min(...dirty.map(([,y,r]) => y-r-12))/size)),
        right: Math.min(columns, Math.ceil(Math.max(...dirty.map(([x,,r]) => x+r+12))/size)),
        bottom: Math.min(rows, Math.ceil(Math.max(...dirty.map(([,y,r]) => y+r+12))/size)),
      } : { left:0,top:0,right:columns,bottom:rows };
      context.save();
      context.beginPath();
      context.rect(rect.left*size,rect.top*size,(rect.right-rect.left)*size,(rect.bottom-rect.top)*size);
      context.clip();
      const tile=battle.arena.biome && BIOME_TILES[battle.arena.biome];
      const surface=tile ? context.createPattern(this.textures.get(tile).getSourceImage() as HTMLImageElement,'repeat') : null;
      surface?.setTransform(new DOMMatrix().scale(.56));
      paintTerrain(context, battle.terrain,rect,surface);
      const grain = this.textures.get(SPRITES.terrain).getSourceImage() as HTMLImageElement;
      const pattern = context.createPattern(grain, 'repeat');
      if (pattern && !battle.arena.biome) {
        context.save();
        context.globalCompositeOperation = 'source-atop';
        context.fillStyle = pattern;
        context.fillRect(0, 0, battle.arena.width, battle.arena.height);
        context.restore();
      }
      context.save();
      context.globalCompositeOperation = 'source-atop';
      for (const [x,y,r] of battle.terrain.craters) {
        context.strokeStyle = '#281c23bb'; context.lineWidth = 9;
        context.beginPath(); context.arc(x,y,r,0,Math.PI*2); context.stroke();
      }
      context.restore();
      context.restore();
      this.ground.refresh();
      this.drawnRevision = battle.terrain.revision;
    }

    const cam = this.cameras.main;
    const backY = cam.scrollY * .26 - battle.arena.height * .15;
    const viewTop = cam.scrollY + cam.height * .5 * (1 - 1 / cam.zoom);
    const top = Math.min(backY, viewTop);
    const backdropHeight = Math.max(battle.arena.height * 1.35, viewTop + cam.height / cam.zoom - top);
    this.back.setDisplaySize(battle.arena.width * 1.35, backdropHeight)
      .setPosition(cam.scrollX * .34 - battle.arena.width * .18, top);
    this.sky.update(battle.arena, cam, time);
    const graphics = this.graphics.clear();
    this.feet.clear();
    this.overlayCount = 0;
    const placed: Phaser.GameObjects.Text[] = [];
    const placeLabel = (label: Phaser.GameObjects.Text, x: number, feet: number, aimSide = 0) => {
      const scale = Phaser.Math.Clamp(1 / cam.zoom, .45, 1.85);
      label.setScale(scale).setDepth(5);
      const edge = label.displayWidth / 2 + 6;
      const left = cam.scrollX + cam.width * .5 * (1 - 1 / cam.zoom);
      const right = left + cam.width / cam.zoom;
      if (x < left || x > right || feet < viewTop || feet > viewTop + cam.height / cam.zoom + ROBOT_HEIGHT) {
        label.setVisible(false);
        return;
      }
      x = Phaser.Math.Clamp(x - aimSide * edge, left + edge, right - edge);
      const minY = viewTop + (battle.retreat ? 90 : 57) / cam.zoom + label.displayHeight / 2;
      let y = feet - 59 - label.displayHeight / 2;
      const below = y < minY;
      if (below) y = Math.max(minY, feet + 8 + label.displayHeight / 2);
      for (let i = 0; i < placed.length; i++) {
        const overlap = placed.find(other => Math.abs(x - other.x) < edge + other.displayWidth / 2 + 6 &&
          Math.abs(y - other.y) < label.displayHeight + 6);
        if (!overlap) break;
        y = overlap.y + (below ? 1 : -1) * (label.displayHeight + 7);
      }
      label.setPosition(x, y);
      placed.push(label);
      this.drawLabelPill(graphics, label);
    };
    battle.robots.forEach((robot, index) => {
      const sprite = this.robots[index];
      const label = this.health[index];
      const held = this.weapons[index];
      held.setVisible(robot.hp > 0);
      const isActive = robot.id === battle.activeId && battle.phase !== 'finished';
      sprite.setVisible(robot.hp > 0 || robot.deathFuse !== undefined);
      label.setVisible(robot.hp > 0 && this.battle !== null);
      if (robot.hp <= 0) {
        if (robot.deathFuse === undefined) return;
        sprite.setPosition(robot.x, robot.y).setAlpha(.72).setRotation(0);
        const words = battle.lastWords(robot);
        if (words) {
          placeLabel(label.setVisible(true).setText(words), robot.x, robot.y);
        }
        return;
      }

      const flying = isActive && battle.jetpackFuel > 0;
      const walking = !flying && isActive && battle.moveDirection !== 0 && battle.canMove && !this.paused;
      const id = this.attract?.cast[index] ?? battle.teamStyles[robot.team];
      const pose = this.poses[index].update(robot, battle.terrain, walking, dt);
      if (this.battle && pose.footstep && !robot.tumbling) this.effectsSound.play('step');
      const x = robot.x, y = pose.y;
      if (pose.hurt) this.reaction(x+18,y-39,robot.tumbling?'😵':'😡',650);
      if (pose.hardLanding) this.reaction(x,y-38,'💫',720);
      if (robot.vy===0) {
        this.feet.fillStyle(0x261726,.35).fillEllipse(x,robot.y,32,6);
        if (walking) for (const side of [-1,1]) {
          const stride=side*Math.sin(pose.stride);
          this.feet.fillStyle(0x332732).fillEllipse(x+side*7+stride*4,y-2-Math.max(0,stride)*3,12,6);
          this.feet.fillStyle(0xbfa28a,.38).fillCircle(x-robot.facing*(14+7*stride),y-2,2);
        }
      }
      if (robot.tumbling) for (let i=1;i<=4;i++) {
        this.feet.fillStyle(0xaf9eaa,.24/i).fillCircle(x-robot.vx*i*.024,y-20-robot.vy*i*.024,3+i);
      }
      const texture = this.battle && robot.team === 0 && this.robotSkin ? this.recolorTexture(id, this.robotSkin.tint) : id;
      const bodyRotation = pose.rotation + robot.spin;
      if (robot.tumbling && Math.abs(robot.vx)>26 && battle.terrain.solid(x,y+3)) {
        for (let i=0;i<5;i++) {
          const age = (time*.007+i*.21)%1;
          graphics.fillStyle(0xc3a584,.52*(1-age)).fillCircle(x-Math.sign(robot.vx)*(7+age*38),y-3-age*10,2+age*4);
        }
      }
      sprite.setTexture(texture).setPosition(x, y).setScale(pose.sx, pose.sy).setRotation(bodyRotation)
        .setAlpha(pose.flash ? 0.5 : 1);
      if (robot.frozen) {
        graphics.fillStyle(0x74deff,.48).fillRoundedRect(x-22,y-49,44,48,7);
        graphics.lineStyle(3,0xdcfaff,.92).strokeRoundedRect(x-22,y-49,44,48,7);
        graphics.lineBetween(x-15,y-35,x-5,y-44).lineBetween(x+1,y-40,x+6,y-45);
      }
      if (robot.burning) for (let i=0;i<5;i++) {
        const lift=(time*.035+i*5)%24;
        graphics.fillStyle(i%2?0xffab29:0xfb5335,1-lift/28).fillCircle(x-10+i*5,y-9-lift,5-lift/7);
      }
      if (isActive && battle.rope) {
        graphics.lineStyle(3,0x45323a).lineBetween(x,y-22,battle.rope.x,battle.rope.y);
        graphics.lineStyle(1.4,0xffdb94).lineBetween(x,y-22,battle.rope.x,battle.rope.y);
      }
      if (pose.blink && !robot.tumbling) {
        const faceX=x+robot.facing*5;
        graphics.lineStyle(2,0x42343b).lineBetween(faceX-4,y-29,faceX,y-29).lineBetween(faceX+3,y-29,faceX+6,y-29);
      }
      const color = teamColors[robot.team];
      const angle = isActive ? battle.aim.angle * Math.PI / 180 : 0.12;
      const [handX, handY] = CHARACTERS[id].hand;
      const dx = (handX - 64) * pose.sx, dy = (handY - 126) * pose.sy;
      const startX = x + dx * Math.cos(bodyRotation) - dy * Math.sin(bodyRotation);
      const startY = y + dx * Math.sin(bodyRotation) + dy * Math.cos(bodyRotation);
      held.setVisible(!flying);
      const weapon = isActive ? (battle.rope ? 'rope' : battle.weapon) : 'bolt';
      const base = weaponSprite(weapon);
      const skinTint = robot.team === 0 ? this.weaponSkin?.tint : teamColors[1];
      const heldTexture = weapon === 'bolt' && skinTint !== undefined ? this.recolorTexture(base, skinTint) : base;
      const facingLeft = pose.sx < 0;
      const rotation = Math.sin(time*.003+index)*.026 + bodyRotation + (facingLeft ? Math.PI + angle : -angle);
      const elapsedStrike = 4 - battle.retreat;
      const swing = isActive && battle.retreat > 0 && elapsedStrike < .32
        ? Math.sin(Math.PI * elapsedStrike/.32) : 0;
      const toolAngle = weapon === 'bat' ? robot.facing*swing*1.6 : 0;
      const reach = weapon === 'prod' ? robot.facing*swing*15 : 0;
      const vibration = isActive && battle.phase === 'drilling' ? Math.sin(time*.09)*2 : 0;
      held.setTexture(heldTexture);
      held.setScale(Math.min(41 / held.width, 26 / held.height))
        .setOrigin(0.14, 0.65).setPosition(startX+reach+vibration-(isActive?this.recoil*45*robot.facing:0), startY).setRotation(held.rotation+Phaser.Math.Angle.Wrap(rotation+toolAngle-held.rotation)*(1-Math.exp(-22*dt))).setFlipY(facingLeft);

      if (isActive && this.playerCanAim && weapon !== 'jetpack' && !targetsFromAbove(weapon)) {
        const ux = Math.cos(angle) * robot.facing, uy = -Math.sin(angle);
        const muzzleX = startX + ux * held.displayWidth * .85, muzzleY = startY + uy * held.displayWidth * .85;
        if (directFire(weapon)) {
          graphics.lineStyle(2,0xffe694,.95).lineBetween(muzzleX,muzzleY,muzzleX+ux*58,muzzleY+uy*58);
        } else if (this.charge && !['teleport','rope'].includes(weapon)) {
          const power=Math.round(this.chargePower());
          const shot=launch(robot,{...battle.aim,power},weapon,battle.arena.width);
          const dots: Point[]=[];
          predict(shot, battle.terrain, battle.robots, battle.wind, dots, 30 + power * 2,
            point => !!battle.projectileObstacle(point, weapon));
          const tint=Phaser.Display.Color.HSLToColor((100-power)/270,.88,.57).color;
          for (const dot of dots) graphics.fillStyle(tint,.94).fillCircle(dot.x,dot.y,2.4);
        }
        const mark=weapon==='homing' && battle.aim.target ? battle.aim.target : {x:muzzleX+ux*56,y:muzzleY+uy*56};
        this.overlay(SPRITES.target,mark.x,mark.y,5).setDisplaySize(20,20);
      }

      if (flying) {
        this.overlay(weaponSprite('jetpack'), x - robot.facing * 17, y - 20, 1.9)
          .setScale(32 / this.textures.getFrame(weaponSprite('jetpack')).height)
          .setFlipX(robot.facing < 0);
      }

      if (!this.battle) return;
      graphics.fillStyle(0x24212a, 0.9).fillRect(x - 21, y - 55, 42, 7);
      graphics.fillStyle(color).fillRect(x - 19, y - 53, Math.round(robot.hp * 0.38), 3);
      const aimingUp = isActive && this.playerCanAim && !targetsFromAbove(weapon) &&
        (directFire(weapon) || this.charge) && battle.aim.angle > 24;
      placeLabel(label.setText(`${this.nicknames[index]} · ${robot.hp}`), x, y, aimingUp ? robot.facing : 0);
      if (flying) {
        graphics.fillStyle(0x24212a).fillRect(x - 21, y - 47, 42, 6);
        graphics.fillStyle(0xffb95c).fillRect(x - 19, y - 45, 38 * battle.jetpackFuel / JETPACK_FUEL, 2);
      }
      if (isActive && label.visible && label.y < y) {
        const top = label.y - label.displayHeight / 2 - 12 - (this.paused ? 0 : Math.round(Math.sin(time * 0.007) * 2));
        this.overlay(SPRITES.turn, x, top, 5).setDisplaySize(16, 16);
      }
    });

    for (const x of battle.arena.signSites ?? []) {
      const y = battle.terrain.surface(x);
      if (y >= battle.waterY) continue;
      graphics.fillStyle(0x453944).fillRect(x-2,y-31,5,31);
      graphics.fillStyle(0xe4ab47).fillTriangle(x-13,y-17,x,y-37,x+13,y-17);
      graphics.fillStyle(0x433543).fillRect(x-1,y-29,3,7);
    }
    for (const {x,y} of battle.barrels) {
      graphics.fillStyle(0x342530).fillRoundedRect(x-14,y-34,28,34,4);
      graphics.fillStyle(0xba5034).fillRoundedRect(x-11,y-31,22,28,3);
      graphics.fillStyle(0xffc258).fillRect(x-12,y-26,24,3).fillRect(x-12,y-9,24,3);
      graphics.fillStyle(0xffda73).fillTriangle(x-5,y-13,x+1,y-22,x+6,y-13);
    }
    for (const mine of battle.mines) {
      const x = Math.round(mine.x);
      const y = Math.round(mine.y);
      const flashing = mine.fuse !== undefined && Math.ceil(mine.fuse * 8) % 2 === 1;
      if (flashing) graphics.fillStyle(0xff2e36, .8).fillCircle(x, y - 8, 8);
      const key = flashing ? SPRITES.mineArmed : SPRITES.mineIdle;
      this.overlay(key, x, y, 2).setOrigin(0.5, 1).setDisplaySize(25, 13);
    }
    for (const supply of battle.supplies) {
      const x = Math.round(supply.x);
      const y = Math.round(supply.y);
      if (supply.y < battle.terrain.surface(supply.x, supply.y)) {
        this.overlay(SPRITES.parachute, x, y - 18, 2).setOrigin(0.5, 1).setDisplaySize(44, 44);
      }
      this.overlay(SPRITES[supply.kind], x, y, 2).setOrigin(0.5, 15 / 16).setDisplaySize(30, 30);
    }

    if (this.playerCanAim && targetsFromAbove(battle.weapon)) {
      const { active, aim, weapon, terrain, wind } = battle;
      const shot = launch(active, aim, weapon, battle.arena.width);
      const trail: Point[] = [];
      const outcome = predict(shot, terrain, battle.robots, wind, trail, Infinity,
        point => !!battle.projectileObstacle(point, weapon));
      for (const point of trail) {
        if (point.y >= 0) graphics.fillStyle(0xffefd0, .72).fillRect(Math.round(point.x), Math.round(point.y), 4, 4);
      }
      if (outcome === 'impact') this.overlay(SPRITES.target, shot.x, shot.y, 5).setDisplaySize(30, 30);
    }

    for (const { pool, strips } of battle.hazards.visiblePools(battle)) {
      const acid = pool.kind === 'acid';
      graphics.fillStyle(acid ? 0x97e433 : 0xff6a24, .83);
      for (const strip of strips) graphics.fillRect(strip.x, strip.y, strip.width, strip.depth);
      graphics.fillStyle(acid ? 0xe9ffab : 0xffe477, .76);
      const surface = Math.ceil(pool.y / battle.arena.cellSize) * battle.arena.cellSize;
      for (const strip of strips) {
        if (strip.y !== surface) continue;
        const wave = 1 + Math.sin(time * .008 + strip.x * .11);
        graphics.fillRect(strip.x, strip.y + wave, strip.width, 2);
      }
    }
    for (const droplet of battle.hazards.droplets) {
      const color = droplet.kind === 'acid' ? 0xb9f048 : droplet.kind === 'lava' ? 0xff8e32 : 0xf96ca8;
      graphics.lineStyle(4,color,.45).lineBetween(droplet.x,droplet.y,droplet.x-droplet.vx*.043,droplet.y-droplet.vy*.043);
      graphics.fillStyle(color,1).fillCircle(droplet.x,droplet.y,4);
    }
    if (battle.projectile) {
      const { x, y } = battle.projectile;
      const weapon = battle.projectile.weapon;
      const rocket = weapon === 'bolt' || weapon === 'hammer' || weapon === 'homing';
      if (!this.paused) {
        this.trail.push({ x, y });
        if (this.trail.length > (rocket ? 28 : 10) && battle.projectile.weapon !== 'prism') this.trail.shift();
      }
      this.trail.forEach((point,i) => {
        const age = 1 - i / this.trail.length;
        graphics.fillStyle(rocket ? 0x8c7f87 : WEAPONS[weapon].color,(rocket ? .43 : .26)*(1-age)).fillCircle(point.x,point.y-age*8,rocket ? 5+age*14 : 2+age*4);
        if (i%3===0) graphics.fillStyle(0xffca79,.8*(1-age)).fillRect(point.x-2,point.y+3,2,2);
      });
      const origin = this.trail[0] ?? battle.projectile;
      const sprite = this.overlay(projectileSprite(battle.projectile.weapon), Math.round(x), Math.round(y), 5);
      drawShot(graphics, sprite, battle.projectile, this.trail, origin);
    }

    for (const bomb of this.attract?.bombs ?? []) {
      this.overlay(projectileSprite('slag'), bomb.x, bomb.y, 5).setDisplaySize(16, 16);
      graphics.fillStyle(0xffc054, .85).fillCircle(bomb.x + 4, bomb.y - 7, 2 + Math.sin(time * .05));
    }

    const water = battle.waterY;
    graphics.fillStyle(0x25698a,.92).fillRect(0,water+2,battle.arena.width,battle.arena.height-water+2);
    for (let x=0;x<battle.arena.width;x+=12) {
      const wave = water + Math.sin(x*.038+time*.003)*2;
      graphics.fillStyle(0x86dce7,.95).fillRect(x,wave,12,4);
    }
    for (const particle of this.sparks) {
      graphics.fillStyle(particle.color, Math.min(1, particle.life / particle.ttl * 1.8))
        .fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
    }
    for (const blast of this.blasts) {
      const wave = blast.age / BLAST_DURATION;
      graphics.lineStyle(3*(1-wave)+1,WEAPONS[blast.weapon].color,1-wave).strokeCircle(blast.x,blast.y,blast.radius*wave);
      if (wave > .26) graphics.lineStyle(2,WEAPONS[blast.weapon].color,(1-wave)*.66)
        .strokeCircle(blast.x,blast.y,blast.radius*(wave-.26)*.82);
      if (wave < .2) graphics.fillStyle(0xffefc6,.7-wave*3).fillCircle(blast.x,blast.y,18+wave*50);
      drawBlast(graphics, blast);
      const progress = blast.age / BLAST_DURATION;
      const size = 2 * blast.radius * (0.32 + progress * 0.65);
      this.overlay(blastSprite(blast.weapon), blast.x, blast.y, 5, Math.min(3, Math.floor(progress * 4)))
        .setAlpha(1 - progress * 0.9).setDisplaySize(size, size);
    }
    for (let index = this.overlayCount; index < this.overlays.length; index++) this.overlays[index].setVisible(false);
  }
}
