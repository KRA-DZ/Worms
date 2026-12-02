export type Team = 0 | 1;
export type Direction = -1 | 1;

export const TEAMS = [
  { name: 'Медные', color: '#ffc34c', short: 'МД', sprite: 'copper' },
  { name: 'Стальные', color: '#83d7f0', short: 'СТ', sprite: 'steel' },
] as const;

export const WEAPONS = {
  bolt: {
    name: 'Болтомёт', hint: 'Точный снаряд', glyph: '➤', speed: 740,
    gravity: 1, wind: 1, radius: 52, damage: 52, charges: Infinity,
    bounce: false, fuse: 5.2, color: 0xffd26d,
  },
  slag: {
    name: 'Шлакобомба', hint: 'Отскакивает от грунта', glyph: '◆', speed: 640,
    gravity: 1.05, wind: 0.75, radius: 73, damage: 62, charges: 2,
    bounce: true, fuse: 3.2, color: 0x9fe0c6,
  },
  hammer: {
    name: 'Кувалда', hint: 'Большая воронка', glyph: '✦', speed: 730,
    gravity: 1.2, wind: 0.5, radius: 96, damage: 84, charges: 1,
    bounce: false, fuse: 5.2, color: 0xff9975,
  },
} as const;

export type WeaponId = keyof typeof WEAPONS;
export const WEAPON_IDS: WeaponId[] = ['bolt', 'slag', 'hammer'];

export interface Arena {
  readonly name: string;
  readonly background: string;
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly horizon: ReadonlyArray<readonly [number, number]>;
  readonly spawn: readonly [readonly number[], readonly number[]];
  readonly palette: {
    readonly air: string;
    readonly edge: readonly string[];
    readonly rock: readonly string[];
    readonly steel: readonly string[];
    readonly seam: string;
  };
}

export const SCRAP_YARD: Arena = {
  name: 'Грузовой двор',
  background: 'yard',
  width: 1120,
  height: 630,
  cellSize: 4,
  horizon: [
    [0, 414], [76, 406], [104, 389], [258, 391], [295, 377],
    [356, 377], [389, 407], [450, 422], [490, 466], [546, 478],
    [607, 467], [642, 439], [692, 420], [744, 427], [787, 399],
    [956, 401], [1005, 385], [1066, 389], [1120, 406],
  ],
  spawn: [[165, 310], [939, 804]],
  palette: {
    air: '#7c494a',
    edge: ['#ffcc7b', '#a96e48', '#784a39'],
    rock: ['#65453f', '#523937', '#704a45', '#473539', '#845549'],
    steel: ['#443c41', '#57505a', '#635763', '#3b3540'],
    seam: '#39292e',
  },
};

export const ARENAS: readonly Arena[] = [SCRAP_YARD];
export const ART_ASSETS: Record<string, string> = {
  yard: 'yard.webp',
  copper: 'copper.png',
  steel: 'steel.png',
};
