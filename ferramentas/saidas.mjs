import { loadMap } from '../server/map.js';
for (const f of ['condo-original.glb', 'condo.glb']) { const n = (await loadMap(f)).nav; console.log(f);
 for (let z = -64; z <= -53; z += 1) { let s = ''; for (let x = 16; x <= 36; x += .5) { const c = n.index(x, z); s += n.blocked[c] ? '#' : n.main[c] ? (n.ground[c] > 1 ? '^' : '.') : 'x'; } console.log(String(z).padStart(4), s); }
 console.log('alcança: rampa', !!n.main[n.index(30, -58)], 'pátio leste', !!n.main[n.index(50, 28)], 'pátio oeste', !!n.main[n.index(-50, 8)]); }
