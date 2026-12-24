import { readFile } from 'node:fs/promises';
import { loadMap } from '../server/map.js';
const m = await loadMap(process.argv[2] ?? 'condo.glb'); const n = m.nav;
console.log('limites', m.bounds.min.toArray().map(v=>+v.toFixed(1)), m.bounds.max.toArray().map(v=>+v.toFixed(1)), 'casa', n.cellX(m.home), n.cellZ(m.home), 'spawn', n.spawnCells.length, 'andável', n.main.reduce((a,b)=>a+b,0));
// mapa de alturas do topo, 1 caractere = 2 m
const x0=n.x0,z0=n.z0; let s='';
for(let j=0;j<n.h;j+=4){ s+=String(Math.round(z0+j*.5)).padStart(5)+' '; for(let i=0;i<n.w;i+=4){const c=n.ceiling[j*n.w+i]; s+= !isFinite(c)?' ':c<-1?'-':c<.5?'.':c<1?':':c<2.2?'c':c<4?'t':c<8?'T':c<12?'B':'#';} s+='\n';}
console.log(s);
