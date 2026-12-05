import type { Arena, TerrainPoint } from './content';

export type Crater = readonly [x: number, y: number, radius: number];

function contains(outline: readonly TerrainPoint[], x: number, y: number): boolean {
  let inside = false;
  for (let index = 0, previous = outline.length - 1; index < outline.length; previous = index++) {
    const [x0, y0] = outline[previous];
    const [x1, y1] = outline[index];
    if ((y0 > y) !== (y1 > y) && x < x0 + (x1 - x0) * (y - y0) / (y1 - y0)) inside = !inside;
  }
  return inside;
}

export class Terrain {
  readonly columns: number;
  readonly rows: number;
  readonly cells: Uint8Array;
  readonly originalLandscape?: Uint8Array;
  readonly craters: Crater[] = [];
  revision = 0;

  constructor(readonly arena: Arena) {
    this.columns = Math.ceil(arena.width / arena.cellSize);
    this.rows = Math.ceil(arena.height / arena.cellSize);
    this.cells = new Uint8Array(this.columns * this.rows);
    this.fillHorizon(arena.horizon);
    for (const [left, top, right, bottom] of arena.platforms ?? []) {
      const firstColumn = Math.floor(left / arena.cellSize);
      const lastColumn = Math.ceil(right / arena.cellSize);
      for (let row = Math.floor(top / arena.cellSize); row < Math.ceil(bottom / arena.cellSize); row++) {
        this.cells.fill(1, row * this.columns + firstColumn, row * this.columns + lastColumn);
      }
    }
    const size = arena.cellSize;
    for (const { material, outline } of arena.regions ?? []) {
      const left = Math.max(0, Math.floor(Math.min(...outline.map(([x]) => x)) / size));
      const right = Math.min(this.columns, Math.ceil(Math.max(...outline.map(([x]) => x)) / size));
      const top = Math.max(0, Math.floor(Math.min(...outline.map(([, y]) => y)) / size));
      const bottom = Math.min(this.rows, Math.ceil(Math.max(...outline.map(([, y]) => y)) / size));
      for (let row = top; row < bottom; row++) {
        for (let column = left; column < right; column++) {
          if (contains(outline, (column + 0.5) * size, (row + 0.5) * size)) {
            this.cells[row * this.columns + column] = material;
          }
        }
      }
    }
    if (arena.landscape || arena.layoutVersion !== undefined) this.originalLandscape = this.cells.slice();
  }

  private fillHorizon(horizon: Arena['horizon']): void {
    if (!horizon) return;
    const { cellSize } = this.arena;
    let segment = 0;

    for (let column = 0; column < this.columns; column++) {
      const x = column * cellSize;
      while (x > horizon[segment + 1][0]) segment++;
      const [x0, y0] = horizon[segment];
      const [x1, y1] = horizon[segment + 1];
      const y = y0 + (y1 - y0) * (x - x0) / (x1 - x0);
      const top = Math.floor(y / cellSize);
      for (let row = top; row < this.rows; row++) this.cells[row * this.columns + column] = 1;
    }
  }

  cell(column: number, row: number): number {
    if (column < 0 || column >= this.columns || row < 0 || row >= this.rows) return 0;
    return this.cells[row * this.columns + column];
  }

  solid(x: number, y: number): boolean {
    const size = this.arena.cellSize;
    return this.cell(Math.floor(x / size), Math.floor(y / size)) !== 0;
  }

  surface(x: number, fromY = 0): number {
    const size = this.arena.cellSize;
    const column = Math.floor(x / size);
    let row = Math.max(0, Math.floor(fromY / size));
    while (this.cell(column, row - 1) && this.cell(column, row)) row--;
    for (; row < this.rows; row++) {
      if (this.cell(column, row)) return row * size;
    }
    return this.arena.height;
  }

  carve(x: number, y: number, radius: number): void {
    this.craters.push([x, y, radius]);
    const size = this.arena.cellSize;
    const firstColumn = Math.max(0, Math.floor((x - radius) / size));
    const lastColumn = Math.min(this.columns - 1, Math.floor((x + radius) / size));
    const firstRow = Math.max(0, Math.floor((y - radius) / size));
    const lastRow = Math.min(this.rows - 1, Math.floor((y + radius) / size));
    for (let row = firstRow; row <= lastRow; row++) {
      for (let column = firstColumn; column <= lastColumn; column++) {
        const dx = (column + 0.5) * size - x;
        const dy = (row + 0.5) * size - y;
        const edge = radius + 1.7 * ((column * 13 + row * 7) % 4 - 1.5);
        if (dx * dx + dy * dy < edge * edge) this.cells[row * this.columns + column] = 0;
      }
    }
    this.revision++;
  }
}
