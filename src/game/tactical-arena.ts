import type { Arena, TerrainPoint, TerrainRegion } from './content';

// Geometry and spawn slots are regenerated from a match seed on resume.
export function tacticalArena(base: Arena, seed: number): Arena {
  let state = seed >>> 0;
  const roll = (range: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor(state / 4294967296 * range);
  };
  const width = 2240, height = 1260;
  const scale = ([x,y]: TerrainPoint): TerrainPoint => [x * 2, Math.round(y * 1.45)];
  const regions: TerrainRegion[] = (base.regions ?? []).map(r => ({ ...r, outline:r.outline.map(scale) }));
  function polygon(material: 0|1|2, ...outline: TerrainPoint[]) { regions.push({ material, outline }); }
  function shelf(x: number, y: number, span: number) {
    polygon(1,[x-span,y+13],[x-span+24,y],[x+span-24,y],[x+span,y+12],
      [x+span-19,y+37],[x+25,y+58],[x-span+23,y+42]);
  }
  polygon(1,[0,840],[width,840],[width,height],[0,height]);
  const spawn: [number[], number[]] = [[],[]];
  const spawnDepth: Record<number,number> = {};
  function placePair(left: TerrainPoint, right: TerrainPoint, bay: number) {
    const reverse = (bay + (seed & 1)) % 2;
    for (const team of [0,1] as const) {
      const [x,y] = team === reverse ? left : right;
      spawn[team].push(x);
      spawnDepth[x] = y - 45;
    }
  }
  for (let bay=0;bay<4;bay++) {
    const x = 278 + bay*552 + roll(55)-27;
    const floor = 1016 + roll(90);
    // Vaulted roof, a horizontal escape tunnel and an open shaft down to the sea.
    polygon(0,[x-230,floor-69],[x-172,floor-133],[x-73,floor-170],[x+84,floor-163],
      [x+185,floor-117],[x+236,floor-64],[x+236,floor],[x-230,floor]);
    polygon(0,[x+135,floor-86],[x+320,floor-102],[x+320,floor-24],[x+134,floor-10]);
    const shaft = bay%2 ? x-202 : x+193;
    polygon(0,[shaft-43,250],[shaft+37,240],[shaft+49,height],[shaft-49,height]);
    polygon(2,[shaft-75,floor-70],[shaft+54,floor-70],[shaft+54,floor-56],[shaft-75,floor-56]);
    const ledge = 276 + roll(98) + (bay%2)*82;
    polygon(0,[x-155,ledge-80],[x+155,ledge-80],[x+155,ledge],[x-155,ledge]);
    shelf(x,ledge,155);
    shelf(x-160,ledge+106,74);
    shelf(x+155,ledge+174,85);
    // Stagger narrow footholds down one wall, leaving a clear fall on the other.
    for (let y=ledge+68;y<floor-105;y+=38) {
      polygon(2,[shaft-48,y],[shaft-5,y],[shaft-9,y+8],[shaft-48,y+13]);
    }
    if (bay%2) {
      // A waist-high outcrop gives the lower chamber a second fighting position.
      polygon(1,[x+41,floor],[x+56,floor-28],[x+118,floor-28],[x+134,floor]);
      placePair([x-104,floor],[x+90,floor-28],bay);
    } else {
      shelf(x+180,ledge+31,57);
      placePair([x-85,ledge],[x+180,ledge+31],bay);
    }
  }
  const slots = [0,1,2,3];
  const offset = roll(4);
  const roster = (team: 0|1) => slots.slice(0,base.spawn[team].length)
    .map(i=>spawn[team][(i+offset)%4]);
  return { ...base,width,height,layoutSeed:seed,spawnDepth,regions,
    horizon: base.horizon?.map(scale),
    platforms: base.platforms?.map(([l,t,r,b])=>[l*2,t*1.45,r*2,b*1.45]),
    spawn:[roster(0),roster(1)] };
}
