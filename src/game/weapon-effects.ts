import type Phaser from 'phaser';
import type { Point, Shot } from './ballistics';
import { WEAPONS, type WeaponId } from './content';
import { accents } from './weapon-art';

export type BlastAnimation = Point & { weapon: WeaponId; age: number; origin?: Point };
export const BLAST_DURATION = 0.62;

export function drawShot(
  graphics: Phaser.GameObjects.Graphics, sprite: Phaser.GameObjects.Image, shot: Shot, trail: readonly Point[], origin: Point,
): void {
  const { x, y, vx, vy, weapon, age } = shot;
  const color = WEAPONS[weapon].color;
  const accent = accents[weapon];
  if (weapon === 'flame') {
    for (let i=0;i<trail.length;i++) {
      const t=i/trail.length;
      graphics.fillStyle(i%2?0xff8c32:0xffdf75,.5+t*.4).fillCircle(trail[i].x,trail[i].y+Math.sin(age*60+i)*4,4+8*t);
    }
    sprite.setVisible(false);
    return;
  }
  if (weapon === 'boomerang') {
    sprite.setVisible(false);
    const angle=age*20, tip=(offset:number)=>({x:x+16*Math.cos(angle+offset),y:y+16*Math.sin(angle+offset)});
    graphics.lineStyle(7,0x493243).lineBetween(tip(0).x,tip(0).y,x,y).lineBetween(x,y,tip(1.6).x,tip(1.6).y);
    graphics.lineStyle(4,0xffc15b).lineBetween(tip(0).x,tip(0).y,x,y).lineBetween(x,y,tip(1.6).x,tip(1.6).y);
    return;
  }
  if (weapon === 'prism') {
    graphics.lineStyle(12, color, 0.35).lineBetween(origin.x, origin.y, x, y);
    graphics.lineStyle(3, accent, 0.92).lineBetween(origin.x, origin.y, x, y);
    sprite.setDisplaySize(16, 16).setRotation(Math.atan2(vy, vx));
    return;
  }
  if (weapon === 'scarab') {
    const stride = Math.sin(age * 52) * 5;
    graphics.lineStyle(3, color, 0.92);
    for (const offset of [-9, 0, 9]) {
      graphics.lineBetween(x + offset, y, x + offset + stride, y + 8);
    }
    graphics.fillStyle(accent, 0.6).fillCircle(x - Math.sign(vx) * 12, y + 4, 3);
    sprite.setDisplaySize(25, 25).setFlipX(vx < 0);
    return;
  }
  trail.forEach((point, index) => {
    const alpha = (index + 1) / trail.length * 0.56;
    const size = 2 + alpha * 7;
    graphics.fillStyle(index % 2 ? color : accent, alpha);
    if (weapon === 'frost' || weapon === 'cluster') {
      graphics.fillTriangle(point.x - size, point.y, point.x + size, point.y, point.x, point.y - size * 2);
    } else if (weapon === 'air' || weapon === 'stamp') {
      graphics.fillRect(point.x - size / 2, point.y - 14, size, 14);
    } else if (weapon === 'magnet' || weapon === 'slag') {
      graphics.lineStyle(2, color, alpha).strokeCircle(point.x, point.y, size * (weapon === 'magnet' ? 1.8 : 1));
    } else if (weapon === 'mine') {
      if (index % 2 === 0) graphics.fillRect(point.x - 2, point.y - 2, 4, 4);
    } else if (weapon === 'toaster') {
      graphics.fillRect(point.x - 2, point.y - 8 - size, 4, size * 2);
    } else if (weapon === 'hammer') {
      graphics.fillTriangle(point.x - size, point.y + size, point.x + size, point.y, point.x, point.y - size);
    } else {
      graphics.fillRect(point.x - size, point.y - 1, size * 2, 2);
    }
  });
  const spins = weapon === 'slag' || weapon === 'mine' || weapon === 'frost' || weapon === 'cluster';
  const rotation = weapon === 'stamp' ? 0 : spins ? age * 11 : Math.atan2(vy, vx);
  if (weapon === 'stamp') graphics.lineStyle(2, accent, 0.72).strokeRect(x - 15, y - 16, 30, 32);
  if (weapon === 'frost') graphics.lineStyle(2, accent, 0.6).strokeCircle(x, y, 9 + Math.sin(age * 18) * 2);
  if (weapon === 'cluster') graphics.fillStyle(accent, 0.65).fillCircle(x, y, 5 + Math.sin(age * 28) * 3);
  const size = weapon === 'stamp' ? 37 : 26;
  sprite.setDisplaySize(size, size).setRotation(rotation);
}

export function drawBlast(graphics: Phaser.GameObjects.Graphics, blast: BlastAnimation): void {
  const { x, y, weapon, age, origin } = blast;
  const { radius, color } = WEAPONS[weapon];
  const accent = accents[weapon];
  const progress = age / BLAST_DURATION;
  const alpha = 1 - progress;
  const r = radius * (0.18 + progress * 0.82);
  graphics.lineStyle(2 + alpha * 3, color, alpha);
  switch (weapon) {
    case 'bolt':
      graphics.strokeCircle(x, y, r * 0.68).lineBetween(x - r, y, x + r, y);
      break;
    case 'slag':
      graphics.fillStyle(color, alpha * 0.48);
      for (let i = -2; i <= 2; i++) graphics.fillCircle(x + i * r * 0.3, y - r * (0.6 - Math.abs(i) * 0.13), r * 0.24);
      break;
    case 'hammer':
      graphics.strokeEllipse(x, y, r * 2, r * 0.52).lineBetween(x, y, x, y - r);
      break;
    case 'magnet':
      graphics.strokeCircle(x, y, Math.max(8, radius * alpha)).strokeCircle(x, y, Math.max(4, radius * alpha * 0.57));
      break;
    case 'mine':
      graphics.strokeRect(x - r * 0.58, y - r * 0.58, r * 1.16, r * 1.16);
      break;
    case 'air':
      graphics.fillStyle(color, alpha * 0.53).fillRect(x - r * 0.14, y - 140 * alpha, r * 0.28, 140 * alpha);
      graphics.strokeEllipse(x, y, r * 1.6, r * 0.36);
      break;
    case 'toaster':
      graphics.fillStyle(color, alpha * 0.66).fillRoundedRect(x - r * 0.36, y - r * 0.86, r * 0.72, r * 0.74, 5);
      break;
    case 'cluster':
    case 'frost': {
      if (weapon === 'cluster' && origin && Math.abs(origin.x - x) > 1) {
        const height = Math.min(origin.y, y) - 48 * alpha;
        graphics.lineStyle(2, accent, alpha * 0.6)
          .lineBetween(origin.x, origin.y, (origin.x + x) / 2, height)
          .lineBetween((origin.x + x) / 2, height, x, y);
        graphics.lineStyle(2 + alpha * 3, color, alpha);
      }
      const rays = weapon === 'frost' ? 6 : 8;
      const spin = weapon === 'frost' ? 0 : progress * 1.6;
      for (let i = 0; i < rays; i++) {
        const angle = i * Math.PI * 2 / rays + spin;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        graphics.lineBetween(x + dx * r * 0.34, y + dy * r * 0.34, x + dx * r, y + dy * r);
        graphics.fillStyle(accent, alpha).fillCircle(x + dx * r, y + dy * r, 2 + alpha * 2);
      }
      break;
    }
    case 'scarab':
      for (let i = 0; i < 6; i++) {
        const angle = i * Math.PI / 3;
        const next = angle + Math.PI / 3;
        graphics.lineBetween(x + Math.cos(angle) * r, y + Math.sin(angle) * r,
          x + Math.cos(next) * r, y + Math.sin(next) * r);
      }
      break;
    case 'prism':
      if (origin && age < 0.16) {
        graphics.lineStyle(7, color, 1 - age / 0.16).lineBetween(origin.x, origin.y, x, y);
        graphics.lineStyle(2, accent, 1 - age / 0.16).lineBetween(origin.x, origin.y, x, y);
      }
      graphics.lineBetween(x - r, y + r, x + r, y - r).lineBetween(x - r, y - r, x + r, y + r);
      break;
    case 'stamp':
      graphics.strokeRect(x - r * 0.8, y - r * 0.25, r * 1.6, r * 0.5);
      graphics.fillStyle(accent, alpha * 0.7).fillRect(x - 2, y - r * 1.8, 4, r * 1.8);
      break;
  }
}
