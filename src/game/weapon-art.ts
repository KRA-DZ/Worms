import type Phaser from 'phaser';
import { WEAPONS, type WeaponId } from './content';

const silhouettes: Record<WeaponId, string[]> = {
  bolt: ['..bbb....', 'aabbbbccc', 'aabbbbccc', '....aa...', '....a....'],
  slag: ['....aa...', '..abbaa..', '.ababbba.', '.abbbaba.', '..aaaaa..'],
  hammer: ['...ccccaa', '...abbbba', 'aaaabbbba', '...abbbba', '...aaaaaa'],
  magnet: ['...abbbbc', '..abba...', 'aabb.....', '..abba...', '...abbbbc'],
  mine: ['....bc...', '..aaaaa..', '.abbbbba.', 'abaaaaaba', 'aaaaaaaaa'],
  toaster: ['..c...c..', '.aaaaaaa.', 'abbbbbbaa', 'abccbbbaa', '.aaaaaaa.'],
  air: ['..a......', 'aabba....', '.abbcccca', 'aabba....', '..a......'],
  cluster: ['...cbc...', '.cbabab..', 'aabccbcaa', '..abbba..', '.c..b..c.'],
  frost: ['....c....', '..cbcbb..', '.cbcacbb.', '..bbcba..', '....b....'],
  scarab: ['.a..aa.a.', '..abbbbc.', '.abcbabba', '..abbbbc.', '.a..aa.a.'],
  prism: ['..b...b..', '.baababc.', 'aaabcccbc', '.baababc.', '..b...b..'],
  stamp: ['..aaaaa..', '.abcccba.', '.abcbcba.', '.abbcbba.', 'abaaaaaba'],
};

export const accents: Record<WeaponId, number> = {
  bolt: 0xfff1bc, slag: 0x254e45, hammer: 0xea6744, magnet: 0xf3cbff,
  mine: 0xffe665, toaster: 0xffe190, air: 0x7f9abd, cluster: 0xffc7ea,
  frost: 0xe7fbff, scarab: 0xdcff95, prism: 0xfbf0ff, stamp: 0xffbf55,
};

function pixels(weapon: WeaponId, color: number, draw: (column: number, row: number, color: number) => void): void {
  const palette: Record<string, number> = { a: 0x25212b, b: color, c: accents[weapon] };
  silhouettes[weapon].forEach((row, rowIndex) => {
    for (let column = 0; column < row.length; column++) {
      if (row[column] !== '.') draw(column, rowIndex, palette[row[column]]);
    }
  });
}

export function paintWeaponIcon(canvas: HTMLCanvasElement, weapon: WeaponId): void {
  canvas.width = 18;
  canvas.height = 10;
  const context = canvas.getContext('2d')!;
  pixels(weapon, WEAPONS[weapon].color, (column, row, color) => {
    context.fillStyle = '#' + color.toString(16).padStart(6, '0');
    context.fillRect(column * 2, row * 2, 2, 2);
  });
}

export function drawWeapon(
  graphics: Phaser.GameObjects.Graphics, weapon: WeaponId, x: number, y: number,
  rotation: number, color: number, pixel: number,
): void {
  graphics.save().translateCanvas(x, y).rotateCanvas(rotation);
  pixels(weapon, color, (column, row, shade) => {
    graphics.fillStyle(shade).fillRect((column - 4.5) * pixel, (row - 2.5) * pixel, pixel, pixel);
  });
  graphics.restore();
}
