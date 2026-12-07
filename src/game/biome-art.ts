import type { Biome } from './content';
import type { Terrain } from './terrain';

export const BIOME_TILES: Record<Biome,string> = {
  meadow:'island', ruins:'temple', industrial:'factory', cavern:'magic',
};

type Vertex = [number, number];
type Bounds = { left:number; top:number; right:number; bottom:number };

// Trace exposed edges, including holes. The halo keeps partial crater repaints seamless.
function outlines(terrain: Terrain, bounds: Bounds, material: number): Vertex[][] {
  const edges = new Map<number,number[]>();
  const stride = terrain.columns+1;
  const left=Math.max(0,bounds.left-6), right=Math.min(terrain.columns,bounds.right+6);
  const top=Math.max(0,bounds.top-6), bottom=Math.min(terrain.rows,bounds.bottom+6);
  const inside = (x:number,y:number) => {
    if (x<left || x>=right || y<top || y>=bottom) return false;
    const value=terrain.cell(x,y);
    return material===1 ? value===1 || value===2 : value===material;
  };
  function edge(a:number,b:number) {
    const next=edges.get(a);
    if (next) next.push(b); else edges.set(a,[b]);
  }
  for (let y=top;y<bottom;y++) for (let x=left;x<right;x++) {
    if (!inside(x,y)) continue;
    const n=y*stride+x;
    if (!inside(x,y-1)) edge(n,n+1);
    if (!inside(x+1,y)) edge(n+1,n+1+stride);
    if (!inside(x,y+1)) edge(n+stride+1,n+stride);
    if (!inside(x-1,y)) edge(n+stride,n);
  }
  const rings: Vertex[][]=[];
  const size=terrain.arena.cellSize;
  while (edges.size) {
    const start=edges.keys().next().value!;
    let n=start;
    const ring: Vertex[]=[];
    do {
      ring.push([n%stride*size,Math.floor(n/stride)*size]);
      const next=edges.get(n)!;
      const end=next.pop()!;
      if (!next.length) edges.delete(n);
      n=end;
    } while (n!==start);
    rings.push(ring);
  }
  return rings;
}

export function paintTile(ctx: CanvasRenderingContext2D, terrain: Terrain, bounds: Bounds, pattern: CanvasPattern) {
  const {biome,palette}=terrain.arena;
  ctx.save();
  ctx.lineJoin='round';
  for (const material of [1,3,4]) {
    const shape=new Path2D(), cap=new Path2D();
    const decorations: Vertex[]=[];
    for (const ring of outlines(terrain,bounds,material)) {
      const points=ring.filter((_,i)=>ring.length<12 || i%2===0);
      const last=points[points.length-1], first=points[0];
      shape.moveTo((first[0]+last[0])/2,(first[1]+last[1])/2);
      points.forEach(([x,y],i)=>{
        const [nx,ny]=points[(i+1)%points.length];
        const [px,py]=points[(i+points.length-1)%points.length];
        shape.quadraticCurveTo(x,y,(x+nx)/2,(y+ny)/2);
        if (nx>px && material!==3) {
          cap.moveTo((px+x)/2,(py+y)/2); cap.quadraticCurveTo(x,y,(x+nx)/2,(y+ny)/2);
          if (Math.floor(x/4)%7===0) decorations.push([x,y]);
        }
      });
      shape.closePath();
    }
    ctx.save(); ctx.clip(shape,'evenodd');
    ctx.fillStyle=material===3?'#99613d':material===4?'#569342':pattern;
    ctx.fill(shape,'evenodd');
    if (material===3 || material===4) {
      const size=terrain.arena.cellSize;
      for (let y=Math.floor(bounds.top*size/17)*17-17;y<bounds.bottom*size+16;y+=17) {
        for (let x=Math.floor(bounds.left*size/19)*19-19;x<bounds.right*size+19;x+=19) {
          const px=x+Math.sin(x+y)*5;
          if (!terrain.solid(px,y) || terrain.cell(Math.floor(px/size),Math.floor(y/size))!==material) continue;
          ctx.beginPath();
          if (material===4) {
            ctx.fillStyle=(x+y)%3?'#74a54d':'#427d41';
            ctx.ellipse(px,y,7,3,-.4,0,Math.PI*2);ctx.fill();
          } else {
            ctx.strokeStyle='#724535';ctx.lineWidth=2;ctx.moveTo(px,y-9);
            ctx.quadraticCurveTo(px+4,y,px,y+8);ctx.stroke();
          }
        }
      }
    }
    ctx.strokeStyle='#201c32aa';ctx.lineWidth=7;ctx.stroke(shape);
    ctx.lineCap='round';
    ctx.strokeStyle=material===4?'#406632':palette.edge[2];ctx.lineWidth=22;ctx.stroke(cap);
    ctx.strokeStyle=material===4?'#85bb47':palette.edge[1];ctx.lineWidth=15;ctx.stroke(cap);
    ctx.strokeStyle=material===4?'#b8e566':palette.edge[0];ctx.lineWidth=6;ctx.stroke(cap);
    for (const [x,y] of decorations) {
      if (biome==='industrial' || biome==='ruins') {
        ctx.strokeStyle=biome==='industrial'?'#3a3541':'#706846';ctx.lineWidth=biome==='industrial'?7:2;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-6,y+9);ctx.stroke();
      }
    }
    ctx.restore();
    for (const [x,y] of decorations) {
      if (biome!=='meadow' && biome!=='cavern') continue;
      ctx.fillStyle=biome==='cavern'?'#8ff5d7':'#86bd40';
      ctx.beginPath();ctx.moveTo(x-4,y+1);ctx.quadraticCurveTo(x-3,y-3,x-6,y-6);
      ctx.lineTo(x,y-2);ctx.lineTo(x+3,y-7);ctx.lineTo(x+3,y+1);ctx.fill();
      if (biome==='meadow' && (x+y)%5===0) {
        ctx.fillStyle='#ffddac';ctx.beginPath();ctx.arc(x+2,y-6,2.4,0,Math.PI*2);ctx.fill();
      }
    }
  }
  ctx.restore();
}
