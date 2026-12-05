import type { Arena, TerrainPoint, TerrainRegion } from './content';

type Outline = TerrainPoint[];

function ring(x: number, y: number, rx: number, ry: number, teeth = false): Outline {
  return Array.from({length: teeth ? 48 : 32}, (_, i) => {
    const angle = 2 * Math.PI * i / (teeth ? 48 : 32);
    const radius = teeth && i % 4 >= 2 ? .82 : 1;
    return [x + Math.cos(angle)*rx*radius, y + Math.sin(angle)*ry*radius];
  });
}

export function industrialArenaV2(base: Arena, seed: number): Arena {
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
  const rotation = roll(4);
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
    // Broken service landings connect the high machinery to the hillside.
    for (let y = floor-110, level = 0; y > top+55; y -= 125, level++) {
      const cx = x + (level % 2 ? 214 : 146);
      rock([[cx-52,y+13],[cx-24,y],[cx+37,y],[cx+56,y+10],[cx+18,y+47],[cx-19,y+36]]);
    }
    // A landing on each level; adjacent bays are at least 420 px apart at the closest slots.
    const upper = x-37, lower = x+54;
    const team = (bay + (seed & 1)) % 2;
    spawn[team].push(upper);
    spawn[1-team].push(lower);
    spawnDepth[upper] = top-48;
    spawnDepth[lower] = floor-55;
    barrelSites.push(x-145);
    signSites.push(x+90);
  }
  return {...base, width:2240,height:1260, horizon:undefined, platforms:undefined,
    regions,layoutVersion:2,layoutSeed:seed,spawnDepth,barrelSites,signSites,
    spawn:[spawn[0].slice(0,base.spawn[0].length),spawn[1].slice(0,base.spawn[1].length)]};
}
