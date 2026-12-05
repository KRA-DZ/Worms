import type { Arena, TerrainPoint } from './content';

export function paintLandscape(context: CanvasRenderingContext2D, arena: Arena): void {
  const islands = arena.landscape === 'islands';
  const sky = context.createLinearGradient(0, 0, 0, arena.height);
  sky.addColorStop(0, islands ? '#3987aa' : '#263943');
  sky.addColorStop(0.58, islands ? '#97e0e9' : '#6e929b');
  sky.addColorStop(1, islands ? '#e5f3d9' : '#c5c6a9');
  context.fillStyle = sky;
  context.fillRect(0, 0, arena.width, arena.height);

  const disc = context.createRadialGradient(840, 135, 8, 840, 135, 104);
  disc.addColorStop(0, islands ? '#fff3bb' : '#e8d8a6');
  disc.addColorStop(0.46, islands ? '#fff3bb' : '#d3c59c');
  disc.addColorStop(1, '#fff3bb00');
  context.fillStyle = disc;
  context.fillRect(736, 31, 208, 208);

  function ridge(points: readonly TerrainPoint[], color: string): void {
    context.fillStyle = color;
    context.beginPath();
    context.moveTo(0, arena.height);
    for (const [x, y] of points) context.lineTo(x, y);
    context.lineTo(arena.width, arena.height);
    context.fill();
  }

  ridge([[0, 496], [120, 387], [168, 405], [251, 474], [374, 408], [456, 454], [602, 372],
    [737, 477], [848, 422], [930, 467], [1057, 398], [1120, 451]], islands ? '#4d9fad55' : '#263f4955');
  ridge([[0, 552], [84, 509], [177, 535], [299, 471], [415, 545], [572, 485], [670, 535],
    [791, 480], [908, 556], [988, 504], [1120, 541]], islands ? '#5d9fa47a' : '#364f5577');

  for (const [x, y, width] of [[115, 145, 260], [485, 210, 150], [1010, 125, 210],
    [91, 463, 256], [576, 591, 380], [975, 547, 276], [253, 604, 300]]) {
    const mist = context.createRadialGradient(0, 0, 0, 0, 0, 1);
    mist.addColorStop(0, islands ? '#effffa85' : '#e6e9d644');
    mist.addColorStop(1, '#effffa00');
    context.save();
    context.translate(x, y);
    context.scale(width / 2, y > 400 ? 37 : 19);
    context.fillStyle = mist;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  }
}
