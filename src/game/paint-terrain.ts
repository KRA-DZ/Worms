import {paintTile} from './biome-art';
import type { Terrain } from './terrain';

type GridRect = { left:number; top:number; right:number; bottom:number };

export function paintTerrain(context: CanvasRenderingContext2D, terrain: Terrain, bounds?: GridRect, pattern?: CanvasPattern | null): void {
  const { columns, rows, arena } = terrain;
  const { palette, cellSize } = arena;
  const rect = bounds ?? {left:0,top:0,right:columns,bottom:rows};
  context.clearRect(rect.left*cellSize,rect.top*cellSize,(rect.right-rect.left)*cellSize,(rect.bottom-rect.top)*cellSize);
  if (pattern) { paintTile(context,terrain,rect,pattern); return; }
  if (arena.biome) {
    paintBiome(context, terrain, rect);
    return;
  }
  if (terrain.originalLandscape) {
    paintLandscapeTerrain(context, terrain, terrain.originalLandscape,rect);
    return;
  }
  for (let row = rect.top; row < rect.bottom; row++) {
    for (let column = rect.left; column < rect.right; column++) {
      if (!terrain.cell(column, row)) continue;
      const x = column * cellSize;
      const y = row * cellSize;
      const shift = column + Math.floor(row / 5) * 7;
      const tile = Math.floor(shift / 15) * 17 + Math.floor(row / 5) * 31;
      const grain = Math.abs((column * 83492791 ^ row * 19349663) % 39);
      const onSteel = (tile % 9) < 3;
      const materials = onSteel ? palette.steel : palette.rock;
      let color = materials[(tile + (grain === 0 ? 1 : 0)) % materials.length];

      if (!terrain.cell(column, row - 1)) color = palette.edge[0];
      else if (!terrain.cell(column, row - 2)) color = palette.edge[1];
      else if (!terrain.cell(column - 1, row) || !terrain.cell(column + 1, row)) color = palette.edge[2];
      else if (row % 5 === 4 || shift % 15 === 14) color = palette.seam;
      else if (onSteel && row % 5 === 0) color = palette.steel[2];

      context.fillStyle = color;
      context.fillRect(x, y, cellSize, cellSize);
    }
  }
}

function paintLandscapeTerrain(context: CanvasRenderingContext2D, terrain: Terrain, original: Uint8Array, rect: GridRect): void {
  const { columns, arena } = terrain;
  const { palette, cellSize } = arena;
  for (let row = rect.top; row < rect.bottom; row++) {
    for (let column = rect.left; column < rect.right; column++) {
      const material = terrain.cell(column, row);
      if (!material) continue;
      const grain = Math.abs((column * 83492791 ^ row * 19349663) % 17);
      const above = terrain.cell(column, row - 1);
      const left = terrain.cell(column - 1, row);
      const below = terrain.cell(column, row + 1);
      const naturalAbove = original[(row - 1) * columns + column];
      let color: string;
      if (material === 2 && arena.layoutVersion !== undefined) {
        const panel = Math.floor((column + row*.35)/24);
        color = palette.steel[Math.abs(panel) % palette.steel.length];
        if (!above) color = palette.edge[1];
        else if (!below || !left) color = palette.seam;
        else if (column % 21 === 4 && row % 12 === 3) color = palette.steel[1];
      } else if (material === 2) {
        const course = Math.floor(row / 4);
        const offset = column + course % 2 * 4;
        const block = Math.floor(offset / 8);
        const joint = row % 4 === 3 || offset % 8 === 7;
        color = joint ? palette.seam : palette.steel[(block * 7 + course * 3) % palette.steel.length];
        if (!above) color = palette.steel[1];
        else if (!below || !left) color = palette.steel[3];
      } else {
        const stratum = Math.floor((row + column * 0.29) / 7);
        const facet = Math.floor((column - stratum * 3) / 12);
        const shade = Math.abs(stratum * 7 + facet * 3 + (grain === 0 ? 1 : 0));
        color = palette.rock[shade % palette.rock.length];
        if (!above && !naturalAbove) color = palette.edge[0];
        else if (above && !original[(row - 2) * columns + column] && naturalAbove === 1) color = palette.edge[1];
        else if (!below || !left) color = palette.seam;
        else if (!above) color = palette.rock[1];
      }
      context.fillStyle = color;
      context.fillRect(column * cellSize, row * cellSize, cellSize, cellSize);
    }
  }
}

function paintBiome(context: CanvasRenderingContext2D, terrain: Terrain, rect: GridRect): void {
  const { biome, palette, cellSize: size } = terrain.arena;
  for (let row = rect.top; row < rect.bottom; row++) {
    for (let column = rect.left; column < rect.right; column++) {
      const material = terrain.cell(column, row);
      if (!material) continue;
      const x = column * size, y = row * size;
      const noise = ((Math.imul(column, 374761393) ^ Math.imul(row, 668265263)) >>> 0) % 97;
      const exposed = !terrain.cell(column, row - 1);
      const rim = exposed || !terrain.cell(column, row - 2) ||
        (biome === 'meadow' && !terrain.cell(column, row - 3));
      const side = !terrain.cell(column - 1, row) || !terrain.cell(column, row + 1);
      const layer = Math.max(0, Math.floor((row + 2 * Math.sin(column / 13)) / 6));
      const shift = column + (layer % 2) * 6;
      const seam = row % 6 === 5 || shift % 13 === 12;
      let accent: string | undefined;
      let color = palette.rock[(layer * 3 + Math.floor(shift / 11) + (noise < 13 ? 1 : 0)) % palette.rock.length];
      if (material === 4) {
        color = exposed ? '#a3dd4b' : side ? '#24573b' : noise < 28 ? '#4e9e43' : '#32773b';
        if (noise < 17) accent = '#8bc84c';
      } else if (material === 3) {
        color = side || column % 5 === 1 ? '#573626' : column % 3 ? '#9a653d' : '#bd8850';
        if (noise < 9) accent = '#533427';
      } else if (rim && biome === 'industrial' && material === 2) {
        color = Math.floor((column + row) / 3) % 2 ? '#f0b34c' : '#352e3a';
      } else if (rim) {
        color = palette.edge[exposed ? 0 : 1];
        if (biome === 'meadow' && exposed && noise < 46) accent = '#eefb9b';
        if (biome === 'cavern' && exposed && noise < 22) accent = '#d1fff1';
      } else if (side) {
        color = palette.edge[2];
      } else if (material === 2) {
        color = seam ? palette.seam : palette.steel[(layer + Math.floor(shift / 13)) % palette.steel.length];
        if (biome === 'industrial' && shift % 13 === 1 && row % 6 === 1) accent = '#e5ad7f';
        if (biome === 'ruins' && row % 6 === 0) accent = '#f0c693';
      } else if (biome === 'meadow') {
        if ((column + Math.floor(row / 2)) % 47 < 2 && row % 26 < 16) accent = '#482e25';
        else if (noise < 15) accent = noise < 9 ? '#c29c77' : '#65585a';
      } else if (noise < 12) {
        accent = palette.steel[noise % palette.steel.length];
      }
      context.fillStyle = color;
      context.fillRect(x, y, size, size);
      if (accent) {
        context.fillStyle = accent;
        context.fillRect(x + (noise % 2), y + (exposed ? 0 : 1), exposed ? 2 : 3, 2);
        if (exposed && biome === 'meadow' && material <= 2 && noise < 25) {
          context.fillRect(x + 1, y - 2 - noise % 3, 1, 3 + noise % 3);
        }
      }
    }
  }
}
