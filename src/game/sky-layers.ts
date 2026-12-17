import Phaser from 'phaser';
import type { Arena } from './content';
import { arenaBackdrop } from '../config/assets';

// The original painted sky sits behind drifting vapor and the nearer silhouettes.
export class SkyLayers {
  private clouds: Phaser.GameObjects.Graphics;
  private skyline: Phaser.GameObjects.Graphics;
  private cranes: Phaser.GameObjects.Graphics;
  private luminary: Phaser.GameObjects.Image;
  private lightX = 0;
  private lightY = 0;
  constructor(private readonly scene: Phaser.Scene) {
    this.luminary = scene.add.image(0, 0, '__WHITE').setDepth(-3.5);
    this.clouds = scene.add.graphics().setDepth(-3);
    this.skyline = scene.add.graphics().setDepth(-2);
    this.cranes = scene.add.graphics().setDepth(-1);
  }
  reset(arena: Arena, back: Phaser.GameObjects.Image): void {
    // Lift the painted sun or moon from its sky once, keeping the original palette and cloud bands.
    const sourceKey = arenaBackdrop(arena);
    const skyKey = sourceKey + '-sky', lightKey = sourceKey + '-light';
    const night = arena.background === 'shipyard' && !arena.landscape;
    this.lightX = arena.landscape ? .777 : night ? .116 : .636;
    this.lightY = arena.landscape ? .231 : night ? .147 : .388;
    const source = this.scene.textures.get(sourceKey).getSourceImage() as HTMLImageElement;
    const radius = Math.ceil(source.height * (arena.landscape ? .154 : night ? .106 : .119));
    if (!this.scene.textures.exists(skyKey)) {
      const w = source.width, h = source.height;
      const x = Math.round(w * this.lightX) - radius, y = Math.round(h * this.lightY) - radius;
      const sky = this.scene.textures.createCanvas(skyKey,w,h)!;
      const light = this.scene.textures.createCanvas(lightKey,2*radius,2*radius)!;
      light.context.drawImage(source,x,y,2*radius,2*radius,0,0,2*radius,2*radius);
      const mask = light.context.createRadialGradient(radius,radius,radius*.84,radius,radius,radius);
      mask.addColorStop(0,'white'); mask.addColorStop(1,'transparent');
      light.context.globalCompositeOperation = 'destination-in';
      light.context.fillStyle = mask; light.context.fillRect(0,0,2*radius,2*radius);
      sky.context.drawImage(source,0,0);
      sky.context.save();
      sky.context.beginPath(); sky.context.arc(x+radius,y+radius,radius*.98,0,Math.PI*2); sky.context.clip();
      sky.context.drawImage(source,night ? x+radius*2.1 : x-radius*1.1,y,1,2*radius,x,y,2*radius,2*radius);
      sky.context.restore(); sky.refresh(); light.refresh();
    }
    if (arena.biome) {
      const key='painted-sky-'+arena.biome;
      if (!this.scene.textures.exists(key)) {
        const texture=this.scene.textures.createCanvas(key,1024,512)!;
        const c=texture.context;
        const tones={meadow:['#3189ba','#99e4eb','#ecedbb'],industrial:['#655483','#ef977c','#ffd58c'],
          ruins:['#6d9fc6','#f5cd9f','#ffd188'],cavern:['#211c50','#68538c','#8ec2be']}[arena.biome];
        const gradient=c.createLinearGradient(0,0,0,512);
        tones.forEach((tone,i)=>gradient.addColorStop(i*.5,tone));
        c.fillStyle=gradient;c.fillRect(0,0,1024,512);
        if (arena.biome==='cavern') for (let i=0;i<130;i++) {
          c.fillStyle=i%3?'#ece2ffaa':'#c3fff8';
          c.beginPath();c.arc(i*173%1024,i*i*11%290,i%4===0?1.5:.7,0,Math.PI*2);c.fill();
        }
        for (let layer=0;layer<2;layer++) {
          c.fillStyle=layer?'#40527436':'#6d749433';
          c.beginPath();c.moveTo(0,512);
          for (let x=0;x<=1040;x+=16) c.lineTo(x,290+layer*52+Math.sin(x*.014+layer*2)*34+Math.cos(x*.033)*14);
          c.lineTo(1024,512);c.fill();
        }
        texture.refresh();
      }
      back.setTexture(key);
    } else back.setTexture(skyKey);
    this.luminary.setTexture(lightKey).setDisplaySize(2*radius/source.width*arena.width*1.35,
      2*radius/source.height*arena.height*1.35);

    if (arena.biome) {
      const night=arena.biome==='cavern', key=night?'pearl-moon':'amber-sun';
      if (!this.scene.textures.exists(key)) {
        const disc=this.scene.textures.createCanvas(key,160,160)!;
        const c=disc.context, halo=c.createRadialGradient(80,80,40,80,80,80);
        halo.addColorStop(0,night?'#c2bbff88':'#fff4c599');halo.addColorStop(1,'transparent');
        c.fillStyle=halo;c.fillRect(0,0,160,160);
        c.fillStyle=night?'#e7e1ff':'#fff8c6';c.beginPath();c.arc(80,80,42,0,Math.PI*2);c.fill();
        if (night) for (const [x,y,r] of [[62,60,8],[96,74,6],[82,103,10]]) {
          c.fillStyle='#cec8ef';c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
        }
        disc.refresh();
      }
      this.lightX=.68;this.lightY=.25;
      this.luminary.setTexture(key).setDisplaySize(arena.height*.26,arena.height*.26);
    }

    const city = this.skyline.clear(), rig = this.cranes.clear();
    if (arena.biome && arena.biome!=='industrial') {
      const magic=arena.biome==='cavern', temple=arena.biome==='ruins';
      const tint=magic?0x635082:temple?0xb5916e:0x688f99;
      for (let i=0;i<13;i++) {
        const x=i*arena.width/11-100, y=arena.height*(.4+Math.sin(i*17)*.09);
        city.fillStyle(tint,.48).fillTriangle(x-220,arena.height*.85,x,y,x+250,arena.height*.85);
        if (temple) {
          rig.fillStyle(0x9b795e,.5).fillRect(x-21,y+65,42,110).fillRect(x-28,y+58,56,11);
        } else {
          rig.fillStyle(magic?0x544366:0x657a83,.58).fillTriangle(x-65,y+57,x+74,y+54,x+12,y+108);
          rig.fillStyle(magic?0x8dbdc7:0x9db98a,.72).fillEllipse(x+4,y+55,138,13);
          rig.fillStyle(0xa6e7ea,.36).fillRect(x+32,y+57,7,90+i%3*22);
        }
      }
      return;
    }
    if (arena.landscape) return;
    const horizon = arena.height * .76;
    for (let i = 0; i < arena.width / 36; i++) {
      const x = i * 36, h = 16 + (i * 43) % 62;
      city.fillStyle(0x443146, .57).fillRect(x, horizon - h, 31, h + 40);
      for (let k = 0; k < 3; k++) city.fillStyle(0xffbf79,.55).fillRect(x + 5 + k * 8, horizon - h + 7, 3, 5);
    }
    const chimneyX = arena.width * .54;
    city.fillStyle(0x513947,.8).fillRect(chimneyX-5,horizon-105,10,112)
      .fillRect(chimneyX-7,horizon-107,14,4);
    for (const x of [arena.width * .23, arena.width * .85]) {
      const y = horizon - 125;
      const steel = arena.background === 'shipyard' ? 0x243b4b : 0x71515a;
      rig.lineStyle(3, steel, .86).lineBetween(x-5,horizon+16,x-5,y)
        .lineBetween(x+5,horizon+16,x+5,y).lineBetween(x-19,y+9,x+89,y-24)
        .lineBetween(x+89,y-24,x+4,y-10).lineBetween(x+4,y-10,x-19,y+9);
      rig.lineStyle(1.5, steel, .86);
      for (let k=0;k<5;k++) {
        const a=k*16;
        rig.lineBetween(x+a,y+3-a*.3,x+a+8,y-10-(a+8)*.16)
          .lineBetween(x+a+8,y-10-(a+8)*.16,x+a+16,y+3-(a+16)*.3);
      }
      for (let h=0;h<112;h+=16) rig.lineBetween(x-5,y+h,x+5,y+h+16);
      rig.lineBetween(x+76,y-20,x+76,y+20).strokeCircle(x+76,y+23,4);
    }
  }
  update(arena: Arena, camera: Phaser.Cameras.Scene2D.Camera, time: number): void {
    const x = camera.scrollX, y = camera.scrollY;
    this.luminary.setPosition(arena.width*(1.35*this.lightX-.18)+x*.43, arena.height*(1.35*this.lightY-.15)+y*.32);
    this.skyline.setPosition(x*.19,y*.12);
    this.cranes.setPosition(x*.09,y*.06);
    const g = this.clouds.clear().setPosition(x*.32,y*.21);
    for(let i=0;i<7;i++){
      const left = ((i*273 + time*(.004+i*.0004)) % (arena.width+180))-90;
      const top = arena.height*(.16+(i%4)*.067);
      const tint=arena.biome==='cavern'?0xafa6d9:0xfff1de;
      g.fillStyle(tint,.32).fillEllipse(left,top,105,19)
        .fillEllipse(left-19,top-5,49,22).fillEllipse(left+9,top-10,46,29);

    }
    if (arena.biome === 'industrial' || (!arena.biome && !arena.landscape)) for(let i=0;i<10;i++){
      const age = (time*.00024+i/10)%1;
      g.fillStyle(0x776278,(1-age)*.27).fillEllipse(arena.width*.54-x*.13+age*55,arena.height*.76-107-y*.09-age*85,10+age*30,8+age*16);
    }
  }
}
