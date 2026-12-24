// Refaz o estacionamento e a quadra do condo.glb: recorta a malha derretida do Google e põe
// chão liso, muros, carros e árvores low poly nos mesmos lugares. Medidas em metros do jogo.
//   node ferramentas/cenario.ts   (lê condo-original.glb, grava condo.glb)
// condo-original.glb é o condo.glb do commit 625c95e do projeto almeidiano/resi-zombie-game.
import { readFile, writeFile } from 'node:fs/promises';
import { deflateSync, crc32 } from 'node:zlib';
import * as THREE from 'three';
import { MAP_OFFSET as OFF, MAP_SCALE as SC } from '../src/sim/collision.ts';
import type { Triple } from '../src/sim/util.ts';

type P2 = [number, number]; // x, z (ou u, v)
/** x, z, cor, tipo, em pé (1 = ao longo de z) */
type Carro = [x: number, z: number, cor: string, tipo?: '' | 'pick' | 'van' | 'cam', pe?: number];
/** Posições, normais e coordenadas de textura, em sequência. */
interface Malha { p: number[]; n: number[]; u: number[] }

let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const R = (a: number, b: number) => a + (b - a) * rnd(), pick = <T>(a: T[]) => a[Math.floor(rnd() * a.length)];
const Y = (x: number) => -0.36 + 0.005 * x; // caimento suave do terreno

// ---------- área refeita ----------
const leste = (z: number) => 32.9 + 0.177 * z;
const NORTE: P2[] = [[-27, -74.5], [-6, -78], [7, -80], [leste(-80), -80]];
const LESTE: P2[] = [[leste(-80), -80], [leste(-61.5), -61.5]], LESTE2: P2[] = [[leste(-55.5), -55.5], [leste(87), 87]];
const SUL: P2[] = [[leste(87), 87], [31, 87.5], [12, 89], [0.5, 89.5]];
const OESTE_S: P2[] = [[0.5, 89.5], [-1, 75], [-4.5, 60], [-7, 45], [-9.3, 30], [-12, 14]];
const QUADRA_O: P2[] = [[-13, 9], [-34.5, 9.5], [-35.5, 5], [-41, -29.5], [-40.6, -32], [-20.4, -34.5]];
const OESTE_N: P2[] = [[-20.4, -34.5], [-22.3, -43], [-24.2, -52], [-26.3, -63], [-27, -74.5]];
const AREA: P2[] = [...NORTE, ...LESTE.slice(1), [18, -61], [18, -56], ...LESTE2, ...SUL.slice(1), ...OESTE_S.slice(1), ...QUADRA_O, ...OESTE_N.slice(1, -1)];

// ---------- o que existe lá (lido da vista do alto) ----------
const br = '#e9e7e1', pr = '#a9afb5', cz = '#70767c', pt = '#25282d', az = '#2f4a78', vm = '#b3262a', vi = '#5a2233', tq = '#1c7f97', cl = '#8fb0cf';
const CARROS: Carro[] = [[.2,-74.3,cz],[6.9,-74,br,'',1],[17.2,-70.5,br],[17.6,-65.4,pt],[3.9,-67.2,pr],[-2,-63.2,br],[-21.8,-63.8,br],[-20.3,-53.6,az],[4.7,-50.2,br],[1.4,-47,pr],[8.2,-47.4,pt],[8,-44.6,cl],[2.4,-43,br],[-3.2,-43,cz,'pick'],[21.6,-45.2,br],[22,-41,tq],[8.8,-39.8,pr],[-17.2,-37.9,pt],[3.2,-33.8,pt],[3.4,-31,cl],[9.8,-31.8,cz],[6.4,-28.7,pr],[6.8,-26.2,br],[3.6,-23.4,az],[11,-24,br],[10.3,-21.4,pt],[24,-26,br],[-14.7,-21.6,pt],[5.1,-18.9,vi],[11.2,-18.7,br],[26.6,-17.6,tq],[7,-12.8,pt],[26.6,-11.6,cz,'pick'],[5.6,-9.7,vi],[8.2,-4.2,br],[27.2,-7.4,pr],[13.6,-2.5,pr],[29,0,pr],[-10.5,1.5,vm],[8.6,4.4,br],[14.7,6.6,cz],[8.4,8.6,br],[16.3,9.2,pt],[27.7,4.9,br],[31,11.2,pr],[12.5,17,cz],[-7.6,19.3,br],[8.4,21.8,br],[12,25.2,pt],[32.6,28.6,br,'van'],[12.5,32.3,vm],[-5.3,34.6,pt],[-4.7,37.5,cl],[36.3,40.1,pt],[15.4,41.2,pr],[20.4,40.7,br],[13.2,44.6,br],[20.4,43.4,cl],[14.2,49.6,'#c0702a'],[21.9,50.4,br],[-1.9,51,br],[15.4,54.7,pr],[22,57.6,br,'pick'],[27.9,57.1,br],[37.8,48.1,pr],[38.6,58.8,pr],[23.2,62.8,pr,'',1],[17.6,62.2,pt],[14.9,67.2,br],[24.4,67.2,pt],[18.8,70.4,az],[1.6,66.6,pr],[38.4,63.8,cl,'',1],[40.9,63.8,cl,'',1],[40.4,70.5,pr],[2.4,72.6,pt],[2.8,75.8,pt],[7.6,78.4,az],[22.3,84,br,'',1],[30.8,84,pt,'',1],[34,84,cl,'',1],[44,80.6,pt],[44.4,83.8,pr],[-10.3,-69.5,'#27508f','cam',1],[17.4,83,'#3f7fae','cam',1]];
const ARVORES: Triple[] = [[.3,-71.6,1.7],[9.6,-72.5,1.5],[1.2,-64.8,1.9],[-21.3,-68.5,1.6],[2.5,-58.5,1.5],[4.9,-46,2.5],[5.2,-38.3,1.7],[19,-50.3,1.4],[21.8,-38.4,1.3],[23,-32.7,1.5],[-16.9,-42.2,1.2],[-18,-49.7,1.2],[-14.3,-26.8,1.2],[6.4,-32.4,1.5],[7.4,-23.6,2.5],[24.2,-23.3,2.3],[-13,-17.6,1.2],[8,-16.2,1.4],[9.8,-9.5,1.6],[26,-14.4,1.4],[27.8,-4,1.8],[9.7,-1.2,1.8],[12.3,11.6,3.2],[31.3,13.9,1.5],[12.5,19.6,2.5],[-6,22,1.2],[32,21,1.4],[13,28.6,3.1],[34.4,32,1.4],[15,37.6,1.6],[17,43.2,2.4],[17.6,51.6,2.6],[-.7,54,1.6],[37.7,54.4,1.5],[18.2,58.8,1.4],[19.2,66,3.1],[3.4,69.6,1.3],[20.5,75.5,3],[5,84,3.2],[2.8,81,2.6],[9.6,85.6,2.8]];
const ARBUSTOS: Triple[] = [[-27,7.4,.9],[-23.4,7.2,1],[-21.6,7,1.1],[-18.8,6.6,1.1],[-17,6.2,1.1],[-15.4,6,.9]];
const QUADRA: P2[] = [[-39.4, -28.6], [-22.4, -31.4], [-17, .6], [-34.1, 3.6]]; // NO, NE, SE, SO

// ---------- montagem das peças ----------
const cores: string[] = []; const cor = (c: string) => { let i = cores.indexOf(c); if (i < 0) i = cores.push(c) - 1; return i; };
const tom = (c: string, k: number) => '#' + new THREE.Color(c).multiplyScalar(k).getHexString();
const nova = (): Malha => ({ p: [], n: [], u: [] });
const pecas = nova(), chao = nova(), quadra = nova();
const V = (a: Triple) => new THREE.Vector3(...a);
function tri(m: Malha, a: Triple, b: Triple, c: Triple, uv: P2[]) {
  const n = V(b).sub(V(a)).cross(V(c).sub(V(a))).normalize();
  for (const [i, q] of [a, b, c].entries()) { m.p.push(...q); m.n.push(n.x, n.y, n.z); m.u.push(...uv[i]); }
}
const uvCor = (c: string) => { const i = cor(c), t: P2 = [((i % 16) + .5) / 16, (Math.floor(i / 16) + .5) / 16]; return [t, t, t]; };
/** Polígono convexo de uma cor, virado para longe de `centro`. */
function face(pts: Triple[], c: string, centro?: Triple) {
  const n = V(pts[1]).sub(V(pts[0])).cross(V(pts[2]).sub(V(pts[0])));
  if (centro && n.dot(V(pts[0]).sub(V(centro))) < 0) pts = [...pts].reverse();
  for (let i = 1; i < pts.length - 1; i++) tri(pecas, pts[0], pts[i], pts[i + 1], uvCor(c));
}
function geo(g: THREE.BufferGeometry, c: string | string[], var_ = .1) { // geometria do three, um tom por triângulo
  const q = g.index ? g.toNonIndexed() : g, a = q.attributes.position;
  for (let i = 0; i < a.count; i += 3) {
    const [t0, t1, t2] = [0, 1, 2].map((k): Triple => [a.getX(i + k), a.getY(i + k), a.getZ(i + k)]);
    tri(pecas, t0, t1, t2, uvCor(Array.isArray(c) ? pick(c) : tom(c, 1 + pick([-1, 0, 1]) * var_)));
  }
}
const lugar = (x: number, y: number, z: number, r: number) => { const c = Math.cos(r), s = Math.sin(r); return ([a, b, d]: Triple): Triple => [x + a * c + d * s, y + b, z - a * s + d * c]; };

const furos: P2[][] = [], ocupado: P2[][] = [];
function carro([x, z, c, tipo = '', pe = 0]: Carro) {
  const cam = tipo === 'cam', pick_ = tipo === 'pick', van = tipo === 'van';
  const L = cam ? 4.7 : pick_ ? 2.45 : van ? 2.4 : 2.05, W = cam ? 1.2 : .86;
  const r = pe ? (cam ? -Math.PI / 2 - .07 : (rnd() < .5 ? 1 : -1) * Math.PI / 2 - .07 + R(-.03, .03)) : .1 + R(-.05, .05) + (rnd() < .5 ? Math.PI : 0);
  const T = lugar(x, Y(x), z, r), rect = (l: number, w: number) => ([[-l, 0, -w], [l, 0, -w], [l, 0, w], [-l, 0, w]] as Triple[]).map(T);
  const caixa = rect(L + .12, W + .12).map((p): P2 => [p[0], p[2]]);
  for (const o of ocupado) if (toca(o, caixa)) { console.log('sobrepõe, pulei:', x, z); return; }
  ocupado.push(caixa);
  const F = (pts: Triple[], k: string, ce: Triple = [0, .6, 0]) => { const w = pts.map(T); face(w, k, T(ce)); };
  const lados = (pts: Triple[], k: string) => { for (const s of [-1, 1]) F(pts.map(([a, b, w]): Triple => [a, b, s * w]), k); };
  const vidro = '#161e29', pre = '#17181b', esc = tom(c, .82);
  // base escura até o chão; o piso é furado embaixo, para o topo do carro valer como chão
  const l = L - .28, w = W - .16; furos.push(rect(l, w).map((p): P2 => [p[0], p[2]]));
  lados([[-l, -.12, w], [l, -.12, w], [l, .34, w], [-l, .34, w]], pre);
  for (const s of [-1, 1]) F([[s * l, -.12, -w], [s * l, -.12, w], [s * l, .34, w], [s * l, .34, -w]], pre);
  const roda = (a: number, rr: number) => { for (const s of [-1, 1]) for (const [q, k, d] of [[rr * 1.16, pre, .012], [rr * .92, '#2c2d31', .03], [rr * .55, '#9a9ea3', .045]] as [number, string, number][])
    F(Array.from({ length: 10 }, (_, i): Triple => [a + Math.cos(i * Math.PI / 5 + .3) * q, Math.max(.01, rr + Math.sin(i * Math.PI / 5 + .3) * q), s * (W + d)]), k); };
  const cab = (a0: number, a1: number, a2: number, a3: number, b0: number, b1: number, wt: number) => { // cabine: base a0..a3, teto a1..a2
    lados([[a0, b0, W], [a3, b0, W], [a2, b1, wt], [a1, b1, wt]], vidro);
    const m = (a1 + a2) / 2 + .05; lados([[m - .05, b0, W + .008], [m + .05, b0, W + .008], [m + .04, b1, wt + .008], [m - .04, b1, wt + .008]], c);
    F([[a0, b0, -W], [a0, b0, W], [a1, b1, wt], [a1, b1, -wt]], vidro, [0, .5, 0]); F([[a3, b0, -W], [a3, b0, W], [a2, b1, wt], [a2, b1, -wt]], vidro, [0, .5, 0]);
    for (const s of [-1, 1]) { F([[a0, b0, s * (W + .006)], [a0 + .1, b0, s * (W + .006)], [a1 + .08, b1, s * (wt + .006)], [a1, b1, s * (wt + .006)]], c); F([[a3 - .12, b0, s * (W + .006)], [a3, b0, s * (W + .006)], [a2, b1, s * (wt + .006)], [a2 - .1, b1, s * (wt + .006)]], c); }
    F([[a1, b1, -wt], [a2, b1, -wt], [a2, b1, wt], [a1, b1, wt]], c);
  };
  const luz = (a: number, y0: number, y1: number, k: string) => { for (const s of [-1, 1]) F([[a, y0, s * (W - .42)], [a, y0, s * (W - .06)], [a, y1, s * (W - .06)], [a, y1, s * (W - .42)]], k); };
  const ponta = (a: number, y0: number, y1: number, k: string) => F([[a, y0, -W], [a, y0, W], [a, y1, W], [a, y1, -W]], k);
  if (cam) {
    const fc = '#8c8f8e';
    lados([[-L, .5, W], [-2.9, .5, W], [-2.9, 2.5, W], [-L, 1.5, W]], c); F([[-L, 1.5, -W], [-L, 1.5, W], [-4.3, 2.5, W], [-4.3, 2.5, -W]], vidro);
    lados([[-L, 1.5, W], [-2.9, 1.5, W], [-2.9, 2.5, W], [-4.3, 2.5, W]], c); lados([[-4.35, 1.5, W + .01], [-3.2, 1.5, W + .01], [-3.2, 2.2, W + .01], [-4.2, 2.2, W + .01]], vidro);
    ponta(-L, .5, 1.5, c); luz(-L - .01, .65, .9, '#f2ecd0'); F([[-4.3, 2.5, -W], [-2.9, 2.5, -W], [-2.9, 2.5, W], [-4.3, 2.5, W]], c); F([[-2.9, .5, -W], [-2.9, .5, W], [-2.9, 2.5, W], [-2.9, 2.5, -W]], esc, [-3.5, 1, 0]);
    const B = [-2.75, L], h = 2.95, ce: Triple = [1, 1.6, 0];
    lados([[B[0], .75, W], [B[1], .75, W], [B[1], h, W], [B[0], h, W]], fc);
    for (const a of B) F([[a, .75, -W], [a, .75, W], [a, h, W], [a, h, -W]], tom(fc, .85), ce); F([[B[0], h, -W], [B[1], h, -W], [B[1], h, W], [B[0], h, W]], tom(fc, 1.1), ce);
    for (let a = -2; a < L; a += .9) lados([[a, .75, W + .01], [a + .08, .75, W + .01], [a + .08, h, W + .01], [a, h, W + .01]], tom(fc, .7));
    luz(L + .01, .8, 1, '#8e1c1c'); lados([[-2.9, .34, W - .08], [L, .34, W - .08], [L, .75, W - .08], [-2.9, .75, W - .08]], pre); for (const a of [-3.8, 1.9, 3.1]) roda(a, .48); return;
  }
  const hat = rnd() < .5, h0 = van ? .95 : .72, b = van ? 1.02 : pick_ ? .95 : .88, yt = van ? 1.95 : pick_ ? 1.55 : 1.44, wt = van ? .78 : .66;
  const c0 = van ? -1.95 : pick_ ? -1.3 : -.98, c3 = van ? 2.36 : pick_ ? .45 : hat ? 1.96 : 1.5, c1 = van ? -1.4 : c0 + .65, c2 = van ? 2.3 : pick_ ? .3 : hat ? 1.55 : .95, yb = .22, tr = b - .04;
  lados([[-L, yb, W], [c0, yb, W], [c0, b, W], [-L, h0, W]], c); lados([[c0, yb, W], [c3, yb, W], [c3, b, W], [c0, b, W]], c); lados([[c3, yb, W], [L, yb, W], [L, tr, W], [c3, b, W]], c);
  lados([[-L, yb, W + .006], [L, yb, W + .006], [L, yb + .1, W + .006], [-L, yb + .1, W + .006]], esc);
  ponta(-L, yb, h0, c); ponta(L, yb, tr, c); F([[-L, h0, -W], [-L, h0, W], [c0, b, W], [c0, b, -W]], tom(c, 1.06));
  if (pick_) { const f = .62; F([[c3, f, -W + .1], [L, f, -W + .1], [L, f, W - .1], [c3, f, W - .1]], pre, [1, 0, 0]); for (const s of [-1, 1]) { F([[c3, b, s * W], [L, tr, s * W], [L, tr, s * (W - .1)], [c3, b, s * (W - .1)]], esc); F([[c3, f, s * (W - .1)], [L, f, s * (W - .1)], [L, tr, s * (W - .1)], [c3, b, s * (W - .1)]], pre, [1, .8, s * 9]); } }
  else F([[c3, b, -W], [c3, b, W], [L, tr, W], [L, tr, -W]], tom(c, 1.06));
  cab(c0, c1, c2, c3, b, yt, wt);
  luz(-L - .01, h0 - .2, h0 - .05, '#f2ecd0'); luz(L + .01, tr - .24, tr - .06, '#9c1c1c'); ponta(-L - .006, yb, yb + .14, pre); ponta(L + .006, yb, yb + .14, pre);
  F([[L + .015, .5, -.2], [L + .015, .5, .2], [L + .015, .62, .2], [L + .015, .62, -.2]], '#cfd2d2');
  for (const a of [-1.28, 1.28]) roda(a * L / 2.05, .31);
}
function toca(a: P2[], b: P2[]) { // eixos separadores entre dois retângulos
  for (const q of [a, b]) for (let i = 0; i < 4; i++) {
    const [p, s] = [q[i], q[(i + 1) % 4]], nx = p[1] - s[1], nz = s[0] - p[0], pr_ = (k: P2[]) => k.map((v) => v[0] * nx + v[1] * nz), A = pr_(a), B = pr_(b);
    if (Math.max(...A) < Math.min(...B) || Math.max(...B) < Math.min(...A)) return false;
  } return true;
}
const quadrado = (x: number, z: number, r: number): P2[] => [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
const VERDES = [['#4c6b2f', '#587a35', '#41602b', '#648540'], ['#3f6135', '#4a6f3c', '#36552f', '#557b43'], ['#6a7a34', '#77873b', '#5c6c2e', '#84923f']];
function copa(x: number, y: number, z: number, r: number, tons: string[], sy = .82) {
  const g = new THREE.IcosahedronGeometry(r, r > 1 ? 1 : 0), a = g.attributes.position, k = new Map<string, number>();
  for (let i = 0; i < a.count; i++) { const id = [a.getX(i), a.getY(i), a.getZ(i)].map((v) => v.toFixed(3)).join(); if (!k.has(id)) k.set(id, R(.84, 1.14)); const f = k.get(id)!; a.setXYZ(i, a.getX(i) * f, a.getY(i) * f * sy, a.getZ(i) * f); }
  geo(g.rotateY(R(0, 6)).translate(x, y, z), tons);
}
function arvore([x0, z0, r]: Triple) {
  let x = x0, z = z0, ok = false; // o tronco vai para o vão livre mais próximo entre os carros
  for (let d = 0; d < 4 && !ok; d += .3) for (let a = 0; a < 16 && !ok; a++) { x = x0 + Math.cos(a * Math.PI / 8) * d; z = z0 + Math.sin(a * Math.PI / 8) * d; ok = !ocupado.some((o) => toca(o, quadrado(x, z, .32))); }
  if (!ok) return console.log('sem vão para árvore', x0, z0);
  ocupado.push(quadrado(x, z, .35));
  const y = Y(x), alt = 2.5 + r * .45, t = .1 + r * .045, tons = pick(VERDES);
  face(Array.from({ length: 8 }, (_, i): Triple => [x + Math.cos(i * Math.PI / 4) * (.4 + t), y + .05, z + Math.sin(i * Math.PI / 4) * (.4 + t)]).reverse(), '#5b4630', [x, -9, z]);
  geo(new THREE.CylinderGeometry(t * .65, t, alt + .5, 6, 1, true).translate(x, y + (alt + .5) / 2 - .05, z), '#5d4836');
  const base = y + Math.max(2.45, alt - .3);
  copa(x, base + r * .8, z, r, tons);
  for (let i = 0, a = R(0, 6), n = r > 2 ? 4 : 2; i < n; i++, a += 6.28 / n) copa(x + Math.cos(a) * r * .72, base + r * R(.6, .75), z + Math.sin(a) * r * .72, r * R(.5, .66), tons);
}
function muro(pts: P2[], topo: number, c: string, esp = .22) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), n = Math.max(1, Math.round(l / 3.2)), T = lugar(a[0], 0, a[1], -Math.atan2(dz, dx));
    const bloco = (x0: number, x1: number, e: number, y0: number, y1: number, k: string) => { const ce = T([(x0 + x1) / 2, (y0 + y1) / 2, 0]), placa = (...q: Triple[]) => face(q.map(T), k, ce); for (const s of [-1, 1]) { placa([x0, y0, s * e], [x1, y0, s * e], [x1, y1, s * e], [x0, y1, s * e]); const q = s < 0 ? x0 : x1; placa([q, y0, -e], [q, y0, e], [q, y1, e], [q, y1, -e]); } placa([x0, y1, -e], [x1, y1, -e], [x1, y1, e], [x0, y1, e]); };
    for (let j = 0; j < n; j++) { const p = l / n; bloco(j * p, (j + 1) * p, esp / 2, -1.3, topo, tom(c, pick([.95, 1, 1.05]))); bloco(j * p - .14, j * p + .14, esp / 2 + .05, -1.3, topo + .04, tom(c, .86)); }
    bloco(-.05, l + .05, esp / 2 + .07, topo, topo + .1, tom(c, 1.12));
  }
}

CARROS.forEach(carro); ARVORES.forEach(arvore);
for (const [x, z, r] of ARBUSTOS) copa(x, Y(x) + r * .4, z, r, VERDES[1], .8);
const reboco = '#b9ae9c';
muro(NORTE, 2.1, reboco); muro(SUL, 2.1, reboco); muro(LESTE, 2.1, reboco); muro(LESTE2, 2.1, reboco);
muro(OESTE_N, .55, reboco); muro(OESTE_S, .55, reboco); muro([[-20.4, -34.5], [-13, 9]], .55, reboco); muro(QUADRA_O.slice(1), .55, reboco);

// chão com um furo embaixo de cada carro
const plano = (pts: P2[], holes: P2[][] = []) => {
  const P = pts.map((p) => new THREE.Vector2(...p)), H = holes.map((h) => h.map((p) => new THREE.Vector2(...p)));
  if (THREE.ShapeUtils.isClockWise(P)) P.reverse(); H.forEach((h) => { if (!THREE.ShapeUtils.isClockWise(h)) h.reverse(); });
  const all = [...P, ...H.flat()]; return THREE.ShapeUtils.triangulateShape(P, H).map((t) => t.map((i): P2 => [all[i].x, all[i].y]));
};
const TILE = 8, deitar = (m: Malha, t: P2[], dy: number) => { const [a, b, c] = t, up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0 ? [a, b, c] : [a, c, b]; const [u0, u1, u2] = up.map((p): Triple => [p[0], Y(p[0]) + dy, p[1]]); tri(m, u0, u1, u2, up.map((p): P2 => [p[0] / TILE, p[1] / TILE])); };
for (const t of plano(AREA, furos)) deitar(chao, t, 0);
{ // quadra: um plano só, com as linhas na textura, tabelas e alambrado
  const [no, ne, se, so] = QUADRA.map(([x, z]): Triple => [x, -.08, z]);
  tri(quadra, no, so, se, [[0, 0], [0, 1], [1, 1]]); tri(quadra, no, se, ne, [[0, 0], [1, 1], [1, 0]]);
  const mid = (a: Triple, b: Triple, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Triple, ce = mid(no, se, .5), metal = '#7d8890';
  const poste = (p: Triple, h: number, r = .05) => geo(new THREE.CylinderGeometry(r, r, h + .5, 5, 1, true).translate(p[0], p[1] + h / 2 - .25, p[2]), metal, .05);
  const cs = [no, ne, se, so];
  for (let i = 0; i < 4; i++) { const a = cs[i], b = cs[(i + 1) % 4], n = Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4.2);
    for (let k = 0; k < n; k++) if (!(i === 1 && k === n >> 1)) poste(mid(a, b, k / n), 3.4);
    for (const y of [2.5, 3.4]) { const l = Math.hypot(b[0] - a[0], b[2] - a[2]), m = mid(a, b, .5); geo(new THREE.CylinderGeometry(.03, .03, l, 4, 1, true).rotateZ(Math.PI / 2).rotateY(-Math.atan2(b[2] - a[2], b[0] - a[0])).translate(m[0], m[1] + y, m[2]), metal, .05); } }
  for (const [a, b] of [[no, ne], [so, se]]) { const m = mid(mid(a, b, .5), ce, .06), d = V(ce).sub(V(m)).normalize(), r = Math.atan2(d.x, d.z); poste(m, 3.3, .08);
    geo(new THREE.BoxGeometry(1.8, 1.05, .06).rotateY(r).translate(m[0] + d.x * .5, 3.4, m[2] + d.z * .5), br, .02); geo(new THREE.TorusGeometry(.24, .025, 4, 8).rotateX(Math.PI / 2).translate(m[0] + d.x * .82, 3.02, m[2] + d.z * .82), '#d0561f', .05); }
}

// ---------- texturas ----------
function png(w: number, h: number, f: (x: number, y: number) => number[]) {
  const raw = Buffer.alloc((w * 3 + 1) * h); let o = 0;
  for (let y = 0; y < h; y++) { raw[o++] = 0; for (let x = 0; x < w; x++) for (const v of f(x, y)) raw[o++] = Math.max(0, Math.min(255, v)); }
  const ch = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), l = Buffer.alloc(4), c = Buffer.alloc(4); l.writeUInt32BE(d.length); c.writeUInt32BE(crc32(b)); return Buffer.concat([l, b, c]); };
  const hd = Buffer.alloc(13); hd.writeUInt32BE(w); hd.writeUInt32BE(h, 4); hd[8] = 8; hd[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', hd), ch('IDAT', deflateSync(raw, { level: 9 })), ch('IEND', Buffer.alloc(0))]);
}
const hash = (a: number, b: number, s = 0) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
const ruido = (x: number, y: number, n: number, s: number) => { const i = Math.floor(x * n), j = Math.floor(y * n), u = x * n - i, v = y * n - j, q = (a: number) => a * a * (3 - 2 * a), g = (a: number, b: number) => hash((a + n) % n, (b + n) % n, s), a = q(u), b = q(v); return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; };
const hexa = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const N = 1024; // piso intertravado, 8 m por repetição, encaixa nos quatro lados
const piso = (base: Triple) => png(N, N, (x, y) => {
  const l = Math.floor(y / 32), xx = (x + (l % 2) * 32) % N, c = Math.floor(xx / 64), bx = xx % 64, by = y % 32, junta = bx < 2 || by < 2, luz = bx < 4 || by < 4;
  const k = (.9 + hash(c, l) * .14) * (.86 + ruido(x / N, y / N, 5, 1) * .2 + ruido(x / N, y / N, 16, 2) * .1) * (junta ? .74 : luz ? 1.04 : 1);
  return base.map((v) => Math.round(v * k / 3) * 3);
});
const quadraPng = png(512, 1024, (px, py) => { // 17 m x 32 m
  const x = (px / 512 - .5) * 17, y = (py / 1024) * 32, d = Math.min(y, 32 - y), ax = Math.abs(x), L = .07, li = (v: number, a: number) => Math.abs(v - a) < L;
  const dentro = ax < 7.2 && d > 1.6, garr = ax < 1.9 && d > 1.6 && d < 7.2, meio = Math.hypot(x, y - 16), arco = Math.hypot(x, d - 2.6);
  const linha = (dentro || li(ax, 7.2) || li(d, 1.6)) && ax < 7.3 && d > 1.5 && (li(ax, 7.2) || li(d, 1.6) || li(y, 16) || li(meio, 1.8) || (li(arco, 6) && d > 1.6) || (li(ax, 1.9) && d < 7.2) || (li(d, 7.2) && ax < 1.9));
  const b = linha ? '#e4e6dc' : garr || meio < 1.8 ? '#b5605a' : dentro ? '#4f8a68' : '#5f8fa3', k = .9 + ruido(px / 512, py / 1024, 9, 5) * .14 ;
  return hexa(b).map((v) => Math.round(v * k / 3) * 3);
});

// ---------- recorte da malha original e gravação ----------
/** Só o que é lido aqui; o resto passa adiante como está. */
interface Gltf {
  nodes: { name: string; mesh: number; scale?: Triple; translation?: Triple }[];
  meshes: { primitives: { attributes: { POSITION: number; NORMAL: number; TEXCOORD_0: number }; indices: number; material: number }[] }[];
  accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[];
  bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number }[];
  images: { name: string; mimeType: string; bufferView: number }[];
  samplers?: object[]; textures: object[]; materials: object[];
}
const LEITURA: Record<number, [tamanho: number, metodo: 'readFloatLE' | 'readUInt32LE' | 'readUInt16LE']> = { 5126: [4, 'readFloatLE'], 5125: [4, 'readUInt32LE'], 5123: [2, 'readUInt16LE'] };
const src = await readFile('condo-original.glb'), jl = src.readUInt32LE(12), J: Gltf = JSON.parse(src.toString('utf8', 20, 20 + jl)), bin = src.subarray(28 + jl);
const ler = (i: number, n: number) => { const a = J.accessors[i], v = J.bufferViews[a.bufferView], o = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), t = LEITURA[a.componentType], s = v.byteStride ?? t[0] * n, r = new Float64Array(a.count * n); for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) r[k * n + c] = bin[t[1]](o + k * s + c * t[0]); return r; };
const cortes = plano(AREA).map((t) => { const s = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]); return s > 0 ? t : [...t].reverse(); });
/** Um vértice: posição, normal e textura. */
type Vertice = number[];
const lado = (a: P2, b: P2, p: Vertice) => (b[0] - a[0]) * (p[2] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]); // > 0 dentro
function parte(poly: Vertice[], a: P2, b: P2, dentro: boolean) { const o: Vertice[] = []; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length], s = lado(a, b, p) * (dentro ? 1 : -1), t = lado(a, b, q) * (dentro ? 1 : -1); if (s >= 0) o.push(p); if ((s > 0 && t < 0) || (s < 0 && t > 0)) { const k = s / (s - t); o.push(p.map((v, j) => v + (q[j] - v) * k)); } } return o.length > 2 ? o : null; }
function fora(poly: Vertice[], c: P2[]) { const out: Vertice[][] = []; let r: Vertice[] | null = poly; for (let i = 0; i < 3 && r; i++) { const a = c[i], b = c[(i + 1) % 3], f = parte(r, a, b, false); if (f) out.push(f); r = parte(r, a, b, true); } return r ? out : [poly]; }
const malhas: [Malha, number, string][] = []; let antes = 0, depois = 0;
for (const nd of J.nodes) for (const pr2 of J.meshes[nd.mesh].primitives) {
  const P = ler(pr2.attributes.POSITION, 3), NO = ler(pr2.attributes.NORMAL, 3), U = ler(pr2.attributes.TEXCOORD_0, 2), I = ler(pr2.indices, 1), s = nd.scale ?? [1, 1, 1], t = nd.translation ?? [0, 0, 0], m = nova();
  const vt = (i: number): Vertice => [0, 1, 2].map((k) => (P[i * 3 + k] * s[k] + t[k]) * SC[k] + OFF[k]).concat([NO[i * 3], NO[i * 3 + 1], NO[i * 3 + 2], U[i * 2], U[i * 2 + 1]]);
  for (let i = 0; i < I.length; i += 3) { antes++; let ps = [[vt(I[i]), vt(I[i + 1]), vt(I[i + 2])]]; for (const c of cortes) ps = ps.flatMap((p) => fora(p, c));
    for (const p of ps) for (let k = 1; k < p.length - 1; k++) { depois++; for (const v of [p[0], p[k], p[k + 1]]) { m.p.push(...v.slice(0, 3)); m.n.push(...v.slice(3, 6)); m.u.push(...v.slice(6)); } } }
  if (m.p.length) malhas.push([m, pr2.material, nd.name]);
}
const bufs: Buffer[] = [], views: object[] = [], acc: object[] = []; let pos = 0;
const guarda = (b: Buffer, target?: number) => { const pad = (4 - (pos % 4)) % 4; if (pad) { bufs.push(Buffer.alloc(pad)); pos += pad; } views.push({ buffer: 0, byteOffset: pos, byteLength: b.length, ...(target && { target }) }); bufs.push(b); pos += b.length; return views.length - 1; };
const images = J.images.map((im) => { const v = J.bufferViews[im.bufferView]; return { name: im.name, mimeType: im.mimeType, bufferView: guarda(Buffer.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength))) }; });
const samplers = [...(J.samplers ?? [])], textures = [...J.textures], materials = [...J.materials];
const textura = (nome: string, b: Buffer, near = false) => { samplers.push({ magFilter: near ? 9728 : 9729, minFilter: near ? 9728 : 9987, wrapS: 10497, wrapT: 10497 }); images.push({ name: nome, mimeType: 'image/png', bufferView: guarda(b) }); textures.push({ sampler: samplers.length - 1, source: images.length - 1 }); materials.push({ name: nome, doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: textures.length - 1 }, metallicFactor: 0 } }); return materials.length - 1; };
if (cores.length > 256) throw new Error('cores demais: ' + cores.length);
malhas.push([chao, textura('piso', piso([196, 184, 166])), 'Piso'], [quadra, textura('quadra', quadraPng), 'Quadra']);
malhas.push([pecas, textura('cores', png(256, 256, (x, y) => hexa(cores[(y >> 4) * 16 + (x >> 4)] ?? '#000000')), true), 'CarrosArvoresMuros']);
const f32 = (a: number[]) => Buffer.from(new Float32Array(a).buffer), meshes: object[] = [], nodes: object[] = [];
for (const [m, material, name] of malhas) {
  const mapa = new Map<string, number>(), p: number[] = [], n: number[] = [], u: number[] = [], ix: number[] = []; // junta vértices iguais
  for (let i = 0; i < m.p.length / 3; i++) { const v = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2], m.u[i * 2], m.u[i * 2 + 1]], id = v.map((q) => q.toFixed(4)).join(); let k = mapa.get(id); if (k === undefined) { k = p.length / 3; mapa.set(id, k); p.push(...v.slice(0, 3)); n.push(...v.slice(3, 6)); u.push(...v.slice(6)); } ix.push(k); }
  const min = [1 / 0, 1 / 0, 1 / 0], max = [-1 / 0, -1 / 0, -1 / 0], F = new Float32Array(p); F.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); });
  const A = (b: Buffer, type: string, count: number, ct: number, target: number, ex: object = {}) => acc.push({ bufferView: guarda(b, target), componentType: ct, count, type, ...ex }) - 1, q = p.length / 3;
  meshes.push({ name, primitives: [{ attributes: { POSITION: A(f32(p), 'VEC3', q, 5126, 34962, { min, max }), NORMAL: A(f32(n), 'VEC3', q, 5126, 34962), TEXCOORD_0: A(f32(u), 'VEC2', q, 5126, 34962) }, indices: A(Buffer.from(new Uint32Array(ix).buffer), 'SCALAR', ix.length, 5125, 34963), material }] });
  nodes.push({ mesh: meshes.length - 1, name, scale: SC.map((v) => 1 / v), translation: OFF.map((v, i) => -v / SC[i]) }); // o jogo desfaz esta conta
}
if (pos % 4) { bufs.push(Buffer.alloc(4 - (pos % 4))); pos += 4 - (pos % 4); }
let js = Buffer.from(JSON.stringify({ asset: { version: '2.0', generator: 'ferramentas/cenario.ts' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, textures, samplers, images, accessors: acc, bufferViews: views, buffers: [{ byteLength: pos }] }));
js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]);
const u32 = (...a: number[]) => Buffer.from(new Uint32Array(a).buffer);
await writeFile('condo.glb', Buffer.concat([u32(0x46546c67, 2, 28 + js.length + pos, js.length, 0x4e4f534a), js, u32(pos, 0x004e4942), ...bufs]));
console.log({ antes, depois, novos: (pecas.p.length + chao.p.length + 18) / 9, carros: furos.length, cores: cores.length, MB: ((28 + js.length + pos) / 1e6).toFixed(1) });
