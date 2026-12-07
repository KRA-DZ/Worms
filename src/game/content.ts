import type { CharacterId } from './characters';
import { CITADEL, SKY_ISLANDS } from './landscape-arenas';

export type Team = 0 | 1;
export type Direction = -1 | 1;

export const TEAMS = [
  { name: 'Медные', color: '#ffc34c', short: 'МД' },
  { name: 'Стальные', color: '#83d7f0', short: 'СТ' },
] as const;

export const WEAPONS = {
  bolt: {
    name: 'Болтомёт', hint: 'Точный снаряд', speed: 740,
    gravity: 0, wind: 0, radius: 65, damage: 52, charges: Infinity,
    bounce: false, fuse: 5.2, color: 0xffd26d,
  },
  slag: {
    name: 'Шлакобомба', hint: 'Отскакивает от грунта', speed: 640,
    gravity: 1.05, wind: 0, radius: 88, damage: 62, charges: 2,
    bounce: true, fuse: 3, color: 0x9fe0c6,
  },
  hammer: {
    name: 'Кувалда', hint: 'Большая воронка', speed: 730,
    gravity: 1.2, wind: 1, radius: 115, damage: 84, charges: 1,
    bounce: false, fuse: 5.2, color: 0xff9975,
  },
  magnet: {
    name: 'Магнит', hint: 'Стягивает роботов к месту попадания', speed: 610,
    gravity: 0.85, wind: 1.15, radius: 130, damage: 30, charges: 1,
    bounce: false, fuse: 5.2, color: 0xe7a1ff,
  },
  mine: {
    name: 'Мина', hint: 'Взводится со следующего хода. Робот в радиусе 45 px запускает отсчёт 1,8 с', speed: 515,
    gravity: 1.1, wind: 0.5, radius: 82, damage: 68, charges: 1,
    bounce: false, fuse: 4.5, color: 0xf6a052,
  },
  toaster: {
    name: 'Тостер', hint: 'Капли кислоты разъедают укрытия', speed: 570,
    gravity: 0.9, wind: 1.1, radius: 60, damage: 48, charges: 1,
    bounce: false, fuse: 5.2, color: 0xffac66,
  },
  air: {
    name: 'Авиаудар', hint: 'Поджигает грунт горящими каплями', speed: 330,
    gravity: 0.42, wind: 0.1, radius: 97, damage: 72, charges: 1,
    bounce: false, fuse: 3.2, color: 0xfff1a3,
  },
  cluster: {
    name: 'Фейерверк', hint: 'Через 3 секунды разбрасывает пять осколков', speed: 610,
    gravity: 1.05, wind: 0, radius: 66, damage: 37, charges: 2,
    bounce: true, fuse: 3, color: 0xf96ca8,
  },
  frost: {
    name: 'Криосфера', hint: 'Заморозка до следующего хода жертвы. Взрыв разбивает лёд', speed: 530,
    gravity: 0.9, wind: 0.65, radius: 115, damage: 47, charges: 1,
    bounce: true, fuse: 2, color: 0x7de9ff,
  },
  scarab: {
    name: 'Скарабей', hint: 'Мина-паук преследует ближайшего врага по земле', speed: 300,
    gravity: 1, wind: 0, radius: 92, damage: 60, charges: 1,
    bounce: false, fuse: 2.4, color: 0xa8e84e,
  },
  prism: {
    name: 'Призма', hint: 'Прямой луч без ветра и падения. Сила задаёт дальность', speed: 960,
    gravity: 0, wind: 0, radius: 53, damage: 65, charges: 1,
    bounce: false, fuse: 0.55, color: 0xd781ff,
  },
  stamp: {
    name: 'Обелиск', hint: 'Рунная печать падает сверху и пробивает до трёх слоёв', speed: 540,
    gravity: 0.55, wind: 0, radius: 76, damage: 44, charges: 1,
    bounce: false, fuse: 2.5, color: 0xf26551,
  },
  prod: { name: 'Тык', hint: 'Сдвигает противника без урона', speed: 0, gravity: 0, wind: 0, radius: 40, damage: 0, charges: Infinity, bounce: false, fuse: 0, color: 0xffc867 },
  bat: { name: 'Бита', hint: 'Отбрасывает ближайшего бойца под углом около 35°', speed: 0, gravity: 0, wind: 0, radius: 51, damage: 25, charges: 3, bounce: false, fuse: 0, color: 0xec9071 },
  homing: { name: 'Самонаводящаяся ракета', hint: 'Щёлкните по цели, затем удерживайте и отпустите пробел', speed: 510, gravity: 0, wind: 0, radius: 85, damage: 58, charges: 2, bounce: false, fuse: 4, color: 0xff9d67 },
  boomerang: { name: 'Бумеранг', hint: 'Летит дугой обратно к месту броска', speed: 550, gravity: 0, wind: 0, radius: 48, damage: 38, charges: 2, bounce: false, fuse: 2, color: 0xffd473 },
  rope: { name: 'Верёвка-кошка', hint: 'Щёлкните по скале; влево и вправо — раскачка, пробел — отпускание', speed: 0, gravity: 0, wind: 0, radius: 0, damage: 0, charges: 2, bounce: false, fuse: 0, color: 0x57dfb7 },
  teleport: { name: 'Телепорт', hint: 'Щёлкните по свободной площадке', speed: 0, gravity: 0, wind: 0, radius: 0, damage: 0, charges: 2, bounce: false, fuse: 0, color: 0xa296ff },
  flame: { name: 'Огнемёт', hint: 'Короткая струя поджигает бойцов и грунт', speed: 680, gravity: 0, wind: 0, radius: 31, damage: 24, charges: 2, bounce: false, fuse: 0.29, color: 0xff8146 },
  jetpack: { name: 'Реактивный ранец', hint: 'Стрелки или WASD — полёт, пробел — сброс', speed: 0, gravity: 0, wind: 0, radius: 0, damage: 0, charges: 2, bounce: false, fuse: 0, color: 0xffae55 },
  drill: { name: 'Бур', hint: 'Прокладывает проход в направлении прицела за 2,5 секунды', speed: 0, gravity: 0, wind: 0, radius: 34, damage: 0, charges: 3, bounce: false, fuse: 0, color: 0x85e6de },
} as const;

export type WeaponId = keyof typeof WEAPONS;
export const LIMITED_WEAPONS = ['slag', 'hammer', 'magnet', 'mine', 'air', 'toaster', 'cluster', 'frost', 'scarab', 'prism', 'stamp', 'bat', 'drill', 'jetpack', 'homing', 'boomerang', 'rope', 'teleport', 'flame'] as const;
export type LimitedWeapon = typeof LIMITED_WEAPONS[number];
export const WEAPON_IDS: readonly WeaponId[] = ['bolt', ...LIMITED_WEAPONS, 'prod'];

export function targetsFromAbove(weapon: WeaponId): boolean {
  return weapon === 'air' || weapon === 'stamp';
}

export function acceptsFuse(weapon: WeaponId): boolean {
  return weapon === 'slag' || weapon === 'frost';
}

export const AI_DIFFICULTIES = {
  easy: { name: 'Лёгкая', angleStep: 12, powerStep: 13, angleError: 20, powerError: 22 },
  normal: { name: 'Обычная', angleStep: 8, powerStep: 9, angleError: 9, powerError: 11 },
  hard: { name: 'Сложная', angleStep: 5, powerStep: 6, angleError: 4, powerError: 5 },
} as const;
export type Difficulty = keyof typeof AI_DIFFICULTIES;

export type TerrainPoint = readonly [x: number, y: number];
export interface TerrainRegion {
  readonly material: 0 | 1 | 2 | 3 | 4;
  readonly outline: readonly TerrainPoint[];
}

export interface HazardPool {
  x: number;
  y: number;
  width: number;
  depth: number;
  kind: 'acid' | 'lava';
}
export type Biome = 'meadow' | 'industrial' | 'cavern' | 'ruins';

const NICKNAMES = ['Лирой', 'Капитан Прайс', 'Гейб', 'Бочкарёв', 'Скелетор', 'Крякен',
  'Амогус', 'Думер', 'Гигачад', 'Васян', 'Сталкер', 'Кратос'] as const;
const SKIN_NICKNAMES: Record<CharacterId, string> = {
  B1: 'Гэндальфыч', D2: 'Кастрюльдон', D3: 'Крякен', E2: 'Бочкарёв',
  E3: 'Ящер Джек', F1: 'Тыквинатор', F3: 'Думер',
};

export function robotNicknames(styles: readonly CharacterId[], squadSize: number, seed: number): string[] {
  const leaders = styles.map(style => SKIN_NICKNAMES[style]);
  const pool = NICKNAMES.filter(name => !leaders.includes(name));
  const offset = (seed >>> 0) % pool.length;
  return Array.from({ length: styles.length * squadSize }, (_, index) => {
    const slot = index % squadSize;
    const team = Math.floor(index / squadSize);
    return slot === 0 ? leaders[team] : pool[(offset + team * (squadSize - 1) + slot - 1) % pool.length];
  });
}

export interface Arena {
  readonly id: string;
  readonly name: string;
  readonly background: string;
  readonly width: number;
  readonly height: number;
  readonly cellSize: number;
  readonly horizon?: readonly TerrainPoint[];
  readonly regions?: readonly TerrainRegion[];
  readonly landscape?: 'islands' | 'citadel';
  readonly platforms?: ReadonlyArray<readonly [left: number, top: number, right: number, bottom: number]>;
  readonly layoutVersion?: 2 | 3 | 4;
  readonly biome?: Biome;
  readonly hazards?: readonly HazardPool[];
  readonly signSites?: readonly number[];
  readonly barrelSites?: readonly number[];
  readonly layoutSeed?: number;
  readonly spawnDepth?: Readonly<Record<number,number>>;
  readonly extraSpawn?: readonly [readonly number[], readonly number[]];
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
  id: 'scrap-yard',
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

export const SHIPYARD: Arena = {
  id: 'shipyard',
  name: 'Старая верфь',
  background: 'shipyard',
  width: 1120,
  height: 630,
  cellSize: 4,
  horizon: [
    [0, 382], [85, 382], [113, 405], [251, 405], [290, 437],
    [369, 437], [427, 398], [478, 358], [520, 342], [606, 342],
    [650, 373], [709, 424], [776, 443], [807, 415], [937, 415],
    [985, 387], [1069, 387], [1120, 397],
  ],
  spawn: [[183, 316], [937, 803]],
  palette: {
    air: '#18364a',
    edge: ['#a4ced2', '#548b97', '#42717f'],
    rock: ['#354956', '#465b65', '#3c5664', '#304652', '#51636e'],
    steel: ['#3f4b51', '#52616a', '#627881', '#303c46'],
    seam: '#243640',
  },
};

export const DRY_DOCK: Arena = {
  ...SHIPYARD,
  id: 'dry-dock',
  name: 'Сухой док',
  horizon: [
    [0, 360], [140, 360], [228, 400], [304, 464], [396, 510],
    [464, 510], [536, 568], [584, 568], [656, 510],
    [724, 510], [816, 464], [892, 400], [980, 360], [1120, 360],
  ],
  platforms: [[304, 348, 488, 372], [632, 348, 816, 372]],
  spawn: [[188, 376], [932, 744]],
  extraSpawn: [[84, 260], [1036, 860]],
  palette: {
    air: '#203c49',
    edge: ['#ffcc91', '#9c8063', '#5a534f'],
    rock: ['#464850', '#55565c', '#625952', '#3e434d'],
    steel: ['#345760', '#3e6971', '#598387', '#2c4955'],
    seam: '#292f38',
  },
};

export const ARENAS: readonly Arena[] = [SCRAP_YARD, DRY_DOCK, SKY_ISLANDS, CITADEL];
export function arenaWithSquads(arena: Arena, size: number): Arena {
  const extra = arena.extraSpawn ?? (arena.id === 'shipyard' ? [[82, 420], [1042, 709]] : [[73, 411], [1045, 720]]);
  return {
    ...arena,
    spawn: [
      [...arena.spawn[0], ...extra[0]].slice(0, size),
      [...arena.spawn[1], ...extra[1]].slice(0, size),
    ],
  };
}
