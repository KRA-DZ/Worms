import type { Terrain } from './terrain';

export function paintTerrain(context: CanvasRenderingContext2D, terrain: Terrain): void {
  const { columns, rows, arena } = terrain;
  const { palette, cellSize } = arena;
  context.clearRect(0, 0, arena.width, arena.height);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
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
