import type Phaser from 'phaser';
import type { WeaponId } from './content';

const silhouettes: Record<WeaponId, string[]> = {
  bolt: ['..bbb....', 'aabbbbccc', 'aabbbbccc', '....aa...', '....a....'],
  slag: ['....aa...', '..abbaa..', '.ababbba.', '.abbbaba.', '..aaaaa..'],
  hammer: ['....aaaaa', '...abbbba', 'aaaabbbba', '...abbbba', '....aaaaa'],
  magnet: ['...abbbbc', '..abba...', 'aabb.....', '..abba...', '...abbbbc'],
  mine: ['....bc...', '..aaaaa..', '.abbbbba.', 'abaaaaaba', 'aaaaaaaaa'],
  toaster: ['..b...b..', '.aaaaaaa.', 'abbbbbbaa', 'abccbbbaa', '.aaaaaaa.'],
  air: ['.a.......', 'aabb.....', 'abbbbccca', 'aabb.....', '.a.......'],
};

export function drawWeapon(
  graphics: Phaser.GameObjects.Graphics, weapon: WeaponId, x: number, y: number,
  rotation: number, color: number, pixel: number,
): void {
  const palette: Record<string, number> = { a: 0x24212a, b: color, c: 0xfff0cc };
  graphics.save().translateCanvas(x, y).rotateCanvas(rotation);
  silhouettes[weapon].forEach((row, rowIndex) => {
    for (let column = 0; column < row.length; column++) {
      if (row[column] === '.') continue;
      graphics.fillStyle(palette[row[column]]).fillRect((column - 4) * pixel, (rowIndex - 2) * pixel, pixel, pixel);
    }
  });
  graphics.restore();
}
