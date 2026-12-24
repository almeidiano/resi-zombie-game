import { readFile } from 'node:fs/promises';
import { Collision, MAP_OFFSET, MAP_SCALE } from '../src/sim/collision.ts';
import type { Triple } from '../src/sim/util.ts';

const FLOAT = 5126, UINT32 = 5125, UINT16 = 5123;

/** The parts of glTF that are read here. */
interface Accessor { bufferView: number; byteOffset?: number; componentType: number; count: number }
interface Gltf {
  nodes: { name?: string; mesh?: number; children?: number[]; matrix?: number[]; rotation?: number[]; scale?: Triple; translation?: Triple }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices?: number }[] }[];
  accessors: Accessor[];
  bufferViews: { byteOffset?: number; byteStride?: number }[];
}

/** Triangles of a .glb in game coordinates. Textures are skipped: nothing is drawn here. */
export function readTriangles(glb: Buffer) {
  if (glb.toString('latin1', 0, 4) !== 'glTF') throw new Error('The map is not a binary glTF file');
  const jsonLength = glb.readUInt32LE(12);
  const gltf: Gltf = JSON.parse(glb.toString('utf8', 20, 20 + jsonLength));
  const bin = glb.subarray(20 + jsonLength + 8);
  const start = (a: Accessor) => (gltf.bufferViews[a.bufferView].byteOffset ?? 0) + (a.byteOffset ?? 0);
  const [px, py, pz] = MAP_OFFSET, [kx, ky, kz] = MAP_SCALE;

  const parts: Float32Array[] = [];
  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    if (node.children || node.matrix || node.rotation) throw new Error(`Node "${node.name}" has a transform the server cannot read. Apply rotations and parents before exporting the map.`);
    const [sx, sy, sz] = node.scale ?? [1, 1, 1], [tx, ty, tz] = node.translation ?? [0, 0, 0];
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const pos = gltf.accessors[prim.attributes.POSITION], idx = prim.indices === undefined ? undefined : gltf.accessors[prim.indices];
      if (pos.componentType !== FLOAT || !idx || ![UINT16, UINT32].includes(idx.componentType)) throw new Error('The map uses a compressed or unindexed format the server cannot read');
      const p0 = start(pos), i0 = start(idx), stride = gltf.bufferViews[pos.bufferView].byteStride ?? 12;
      const out = new Float32Array(idx.count * 3);
      for (let i = 0; i < idx.count; i++) {
        const v = p0 + stride * (idx.componentType === UINT32 ? bin.readUInt32LE(i0 + i * 4) : bin.readUInt16LE(i0 + i * 2));
        out[i * 3] = (bin.readFloatLE(v) * sx + tx) * kx + px;
        out[i * 3 + 1] = (bin.readFloatLE(v + 4) * sy + ty) * ky + py;
        out[i * 3 + 2] = (bin.readFloatLE(v + 8) * sz + tz) * kz + pz;
      }
      parts.push(out);
    }
  }
  const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { all.set(p, o); o += p.length; }
  return all;
}

export async function loadMap(file: string | URL) {
  const map = new Collision();
  map.build(readTriangles(await readFile(file)));
  return map;
}
