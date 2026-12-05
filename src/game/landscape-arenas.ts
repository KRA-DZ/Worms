import type { Arena, TerrainPoint, TerrainRegion } from './content';

const rock = (...outline: TerrainPoint[]): TerrainRegion => ({ material: 1, outline });
const stone = (...outline: TerrainPoint[]): TerrainRegion => ({ material: 2, outline });
const opening = (...outline: TerrainPoint[]): TerrainRegion => ({ material: 0, outline });

export const SKY_ISLANDS: Arena = {
  id: 'sky-islands',
  name: 'Небесные острова',
  background: 'yard',
  landscape: 'islands',
  width: 1120,
  height: 630,
  cellSize: 4,
  spawn: [[170, 375], [956, 763]],
  extraSpawn: [[84, 298], [1036, 836]],
  regions: [
    rock([22, 382], [60, 346], [112, 346], [142, 312], [200, 312], [231, 336], [260, 336],
      [280, 384], [316, 384], [334, 405], [308, 456], [252, 474], [218, 536], [153, 512], [124, 472], [54, 448]),
    rock([329, 288], [354, 268], [419, 268], [446, 280], [486, 280], [510, 300], [473, 337], [414, 361], [360, 326]),
    rock([380, 477], [412, 453], [465, 453], [497, 424], [566, 424], [597, 449], [659, 449],
      [687, 472], [646, 522], [581, 531], [534, 576], [475, 556], [449, 520], [404, 511]),
    rock([626, 310], [660, 310], [688, 284], [731, 284], [739, 246], [796, 246], [823, 271],
      [852, 271], [872, 298], [845, 337], [796, 348], [770, 377], [716, 355], [675, 347]),
    rock([809, 422], [839, 387], [879, 387], [919, 355], [979, 355], [1000, 380], [1066, 380],
      [1098, 417], [1078, 454], [1032, 474], [992, 527], [939, 507], [906, 468], [843, 462]),
  ],
  palette: {
    air: '#8dd8e2',
    edge: ['#c5ed76', '#78b951', '#3b7853'],
    rock: ['#72768b', '#a8a4ab', '#85869a', '#b6b0ae', '#646c85'],
    steel: ['#718694', '#97a5ab', '#b7bdba'],
    seam: '#4d536e',
  },
};

function tower(x: number, top: number, width: number, bottom: number): TerrainRegion {
  const right = x + width;
  return stone([x, bottom], [x, top + 20], [x - 8, top + 20], [x - 8, top],
    [x + 14, top], [x + 14, top + 12], [right - 14, top + 12], [right - 14, top],
    [right + 8, top], [right + 8, top + 20], [right, top + 20], [right, bottom]);
}

function arch(left: number, top: number, right: number, bottom: number): TerrainRegion {
  const middle = (left + right) / 2;
  return opening([left, bottom], [left, top + 23], [left + 6, top + 11], [middle, top],
    [right - 6, top + 11], [right, top + 23], [right, bottom]);
}

export const CITADEL: Arena = {
  id: 'moss-citadel',
  name: 'Мшистая цитадель',
  background: 'shipyard',
  landscape: 'citadel',
  width: 1120,
  height: 630,
  cellSize: 4,
  spawn: [[154, 395], [951, 748]],
  extraSpawn: [[73, 303], [1049, 846]],
  regions: [
    rock([0, 415], [53, 397], [121, 405], [174, 374], [287, 374], [335, 403], [400, 403], [443, 439],
      [488, 455], [501, 487], [440, 528], [364, 532], [307, 578], [162, 617], [0, 630]),
    rock([650, 461], [688, 434], [770, 434], [809, 400], [875, 400], [926, 366], [1012, 366],
      [1050, 382], [1120, 382], [1120, 630], [1004, 630], [936, 585], [841, 565], [767, 512], [690, 501]),
    rock([464, 550], [490, 532], [557, 532], [586, 512], [629, 512], [650, 535], [613, 574], [550, 608], [497, 588]),
    stone([48, 413], [48, 303], [234, 303], [234, 267], [346, 267], [346, 321], [445, 321], [445, 452], [319, 442], [200, 413]),
    tower(114, 199, 98, 415),
    tower(352, 242, 89, 442),
    stone([404, 420], [480, 420], [515, 394], [598, 394], [643, 416], [735, 416], [735, 462],
      [661, 462], [624, 443], [596, 431], [535, 431], [496, 448], [453, 472], [404, 464]),
    stone([690, 446], [690, 311], [804, 311], [804, 333], [893, 333], [893, 407], [787, 440]),
    tower(885, 206, 112, 404),
    arch(149, 256, 177, 306),
    arch(382, 286, 411, 327),
    arch(918, 264, 946, 321),
    arch(957, 266, 980, 315),
    arch(243, 339, 348, 405),
    arch(712, 353, 769, 437),
    arch(67, 343, 93, 390),
    arch(402, 377, 430, 439),
  ],
  palette: {
    air: '#6e929b',
    edge: ['#bec885', '#7f9b57', '#516746'],
    rock: ['#526356', '#7b8b6a', '#687b61', '#95a17b', '#46594f'],
    steel: ['#9ca492', '#b7b9a2', '#858e82', '#697a74', '#a7ad98'],
    seam: '#48594f',
  },
};

export function cavernTier(x: number, floor: number, mirrored: boolean): TerrainRegion[] {
  const shape = (material: 0|1|2, ...points: TerrainPoint[]): TerrainRegion => ({
    material, outline: points.map(([dx,dy]) => [x + dx*(mirrored ? -1 : 1), floor + dy]),
  });
  return [
    shape(1, [-216,-190],[-135,-222],[-40,-242],[81,-228],[175,-166],
      [231,-102],[249,40],[164,52],[118,-41],[72,-87],[-135,-87],[-216,-43]),
    shape(0, [-200,-102],[-148,-152],[-72,-168],[65,-155],[139,-108],
      [205,-62],[261,-19],[264,62],[166,62],[104,-38],[44,-81],[-140,-81],[-207,-57]),
    shape(1, [-182,-88],[-125,-81],[39,-81],[108,-37],[164,52],[102,83],[-164,45]),
  ];
}
