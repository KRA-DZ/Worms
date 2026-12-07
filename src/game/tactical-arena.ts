import { cavernTier, expandLandscape } from './landscape-arenas';
import { Terrain } from './terrain';
import type { Arena, TerrainPoint, TerrainRegion } from './content';

type Outline = TerrainPoint[];

function ring(x: number, y: number, rx: number, ry: number, teeth = false): Outline {
  return Array.from({length: teeth ? 48 : 32}, (_, i) => {
    const angle = 2 * Math.PI * i / (teeth ? 48 : 32);
    const radius = teeth && i % 4 >= 2 ? .82 : 1;
    return [x + Math.cos(angle)*rx*radius, y + Math.sin(angle)*ry*radius];
  });
}

export function tacticalArena(base: Arena, seed: number, version: 3 | 4 = 4): Arena {
  let state = seed >>> 0;
  function roll(limit: number) {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * limit);
  }
  const regions: TerrainRegion[] = [];
  const metal = (outline: Outline) => regions.push({material:2, outline});
  const rock = (outline: Outline) => regions.push({material:1, outline});
  const cut = (outline: Outline) => regions.push({material:0, outline});
  const spawn: [number[], number[]] = [[], []];
  const spawnDepth: Record<number, number> = {};
  const barrelSites: number[] = [];
  const signSites: number[] = [];
  const hazards: NonNullable<Arena['hazards']>[number][] = [];
  const rotation = (roll(4) + (base.landscape === 'citadel' ? 2 : base.landscape === 'islands' ? 1 : 0)) % 4;
  for (let bay = 0; bay < 4; bay++) {
    const x = 278 + 560 * bay + roll(37) - 18;
    const top = 295 + roll(165);
    const floor = 925 + roll(135);
    rock([[x-254,1260],[x-249,floor+109],[x-177,floor+36],[x-112,floor],
      [x+101,floor],[x+171,floor+43],[x+216,floor+57],[x+251,1260]]);
    switch ((bay + rotation) % 4) {
      case 0: {
        metal(ring(x,top+145,191,148,true));
        metal([[x-61,top+5],[x-11,top+5],[x-15,top+28],[x-60,top+32]]);
        cut(ring(x,top+145,52,48));
        for (const direction of [-1,1]) cut(ring(x+direction*107,top+145,28,40));
        break;
      }
      case 1:
        metal([[x-198,top],[x+95,top],[x+156,top+30],[x+190,top+93],
          [x+190,top+259],[x+128,top+259],[x+128,top+105],[x+108,top+72],[x+81,top+55],[x-198,top+55]]);
        for (const dx of [-180,-78,58]) metal([[x+dx,top-6],[x+dx+16,top-6],[x+dx+16,top+61],[x+dx,top+61]]);
        break;
      case 2:
        metal([[x-214,top+18],[x-142,top],[x+144,top],[x+211,top+41],
          [x+189,floor+26],[x+115,floor+11],[x+105,top+186],[x+79,top+108],
          [x+37,top+72],[x-23,top+68],[x-81,top+101],[x-112,top+184],[x-155,floor+37],[x-199,floor+74]]);
        break;
      case 3:
        metal([[x-210,top],[x+181,top],[x+157,top+34],[x-91,top+53],[x-158,top+111]]);
        metal([[x-158,top+79],[x-134,top+55],[x-106,floor],[x-161,floor+33]]);
        metal([[x+126,top+26],[x+136,top+26],[x+136,top+166],[x+116,top+182],[x+91,top+170],[x+87,top+150],[x+105,top+161],[x+126,top+151]]);
        break;
    }
    regions.push(...cavernTier(x, floor-120, bay%2 !== 0));
    // Broad sloping ledges and an arched span connect adjacent bays.
    if (bay < 3) rock([[x+167,floor+31],[x+236,floor+65],[x+311,floor+54],[x+379,floor+14],
      [x+377,floor+64],[x+315,floor+87],[x+267,floor+93],[x+231,floor+115],[x+193,floor+117]]);
    const poolX = x-145;
    cut([[poolX-64,floor+20],[poolX+48,floor+20],[poolX+30,floor+89],[poolX-43,floor+89]]);
    hazards.push({x:poolX-51,y:floor+55,width:86,depth:34,kind:(bay+rotation)%2 ? 'acid' : 'lava'});
    const landing = top + Math.min(196, Math.round((floor-top)/3));
    rock([[x-244,landing+35],[x-199,landing],[x-144,landing],[x-112,landing+29],
      [x-161,landing+77],[x-226,landing+66]]);
    rock([[x+92,landing+147],[x+158,landing+106],[x+217,landing+98],[x+245,landing+119],
      [x+234,landing+160],[x+169,landing+189]]);
    const upper = x-37, lower = x+54;
    const team = (bay + (seed & 1)) % 2;
    spawn[team].push(upper);
    spawn[1-team].push(lower);
    spawnDepth[upper] = top-48;
    spawnDepth[lower] = floor-55;
    barrelSites.push(x-145);
    signSites.push(x+90);
  }
  const arena: Arena = {...base, width:2240,height:1260, horizon:undefined, platforms:undefined,
    regions,layoutVersion:3,layoutSeed:seed,spawnDepth,barrelSites,signSites,hazards,
    spawn:[spawn[0].slice(0,base.spawn[0].length),spawn[1].slice(0,base.spawn[1].length)]};
  return pickSpawns(version === 4 ? expandLandscape(arena) : arena);
}

function pickSpawns(arena: Arena): Arena {
  const terrain = new Terrain(arena);
  const chosen: TerrainPoint[] = [];
  const depth = {...arena.spawnDepth};
  const spawn = arena.spawn.map(team => team.map(x => {
    const start = depth[x];
    const shifts = arena.layoutVersion === 4 ? [0,-16,16,-32,32,-48,48,-64,64,-80,80,-104,104,-128,128] :
      [0,-16,16,-32,32,-48,48];
    for (const shift of shifts) {
      const px = x+shift, y = terrain.surface(px,start);
      if (y >= arena.height-60 || chosen.some(([ox,oy]) => Math.hypot(px-ox,y-oy) < (arena.layoutVersion === 4 ? 300 : 280))) continue;
      if ([-9,0,9].some(dx => [1,20,40].some(dy=>terrain.solid(px+dx,y-dy)))) continue;
      if (arena.hazards?.some(h=>px>=h.x && px<=h.x+h.width && y>=h.y)) continue;
      depth[px] = start;
      chosen.push([px,y]);
      return px;
    }
    throw new Error('No safe spawn in reserved terrain bay');
  })) as [number[],number[]];
  return {...arena,spawn,spawnDepth:depth};
}
