// Builds src/ui/body-data.json (3D mesh + SVG views)
// cm; +y up, +z front, +x body left
import { deflateRawSync } from "node:zlib";
import { writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { MUSCLES } from "../src/data/muscles.ts";

type V = [number, number, number];
type Sdf = (x: number, y: number, z: number) => number;
// Tilted ellipsoid
function ell(c: V, r: V, rz = 0, rx = 0): Sdf {
  const a = (rz * Math.PI) / 180, b = (rx * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  return (x, y, z) => {
    x -= c[0]; y -= c[1]; z -= c[2];
    const x1 = ca * x + sa * y, y1 = -sa * x + ca * y, y2 = cb * y1 + sb * z, z2 = -sb * y1 + cb * z;
    const k0 = Math.hypot(x1 / r[0], y2 / r[1], z2 / r[2]), k1 = Math.hypot(x1 / r[0] ** 2, y2 / r[1] ** 2, z2 / r[2] ** 2);
    return k1 < 1e-9 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
  };
}
// Tapered capsule
function cone(a: V, ra: number, b: V, rb: number): Sdf {
  const d: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (x, y, z) => {
    const px = x - a[0], py = y - a[1], pz = z - a[2], t = Math.min(1, Math.max(0, (px * d[0] + py * d[1] + pz * d[2]) / l));
    return Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - ra - (rb - ra) * t;
  };
}
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// Unlabelled parts, mirrored
const bare: Sdf[] = [
  ell([0, 167, 0.5], [7, 10.2, 9]), ell([0, 159.5, 3], [5.1, 6.2, 6.2]), cone([0, 145, -1.5], 6, [0, 158, 0], 5.3),
  ell([0, 163.5, 9.6], [1.1, 2.4, 1.6]), ell([7.3, 164.5, -0.5], [1, 3, 1.9]),
  cone([36.5, 92.5, 1.5], 2.5, [38.6, 85, 2.6], 3.2), ell([39.3, 83, 3], [2, 5, 3.7], 14), cone([40, 80, 2], 1.35, [41.3, 72.5, 3], 0.85), cone([40, 80, 4.2], 1.35, [41.2, 72, 5], 0.85), cone([39.9, 80.5, 6], 1.2, [40.8, 74, 7], 0.8), cone([39.7, 81, 0.5], 1.2, [40.9, 74.5, 1], 0.75), cone([37.6, 86, 5.2], 1.4, [36.9, 79.5, 8.2], 0.9),
  ell([11, 50.5, 2.8], [4.9, 5.4, 4.6]), cone([11.3, 45, 2.2], 4.4, [11.8, 12, -0.5], 2.9), ell([11.9, 8.5, -1.5], [3.6, 4.6, 4.4]),
  cone([12.2, 4, -3], 3.4, [14.3, 2.9, 11], 2.9), ell([14.8, 2.3, 14], [4.1, 2.1, 4.6]),
  ell([0, 90.5, 3.2], [6.5, 6, 6.6]), ell([27.3, 115, -3.6], [3, 3.2, 2.4], 18),
];
// Inner volume
const core: Sdf[] = [
  ell([0, 128, -1], [15.2, 20, 9.6]), ell([0, 108, -0.3], [12.6, 15, 8]), ell([0, 97, -0.8], [15.2, 10, 9]), cone([0, 148, -3], 5.5, [14, 144, -2], 4),
  cone([18.5, 142, -1.2], 5, [27.3, 116, -1.6], 3.6), cone([27.5, 115, -1.5], 3.7, [36, 93, 1.3], 2.3), cone([9.3, 92, -0.3], 8.2, [11, 52, 0.4], 4.8), cone([11.2, 48, -0.4], 4.3, [11.8, 10, -1.6], 2.8),
];
const M: Record<string, Sdf[]> = {
  chest: [ell([8.3, 130.6, 6.6], [8.2, 6.8, 4.2], 14)],
  upper_chest: [ell([8.6, 138.9, 4.6], [8.4, 3.3, 3.9], 12, -20)],
  front_delts: [ell([18.7, 139.7, 2.5], [4, 7.6, 3.9], 20)],
  side_delts: [ell([21.9, 138.6, -1.6], [3.5, 8.6, 3.7], 20)],
  rear_delts: [ell([19.2, 139.6, -5.6], [4.3, 7, 3.5], 22)],
  biceps: [ell([24, 125.5, 1.7], [3.3, 8.6, 3.5], 19)],
  triceps: [ell([24.6, 125, -4.6], [3.6, 10, 3.5], 19), ell([26.3, 127, -2.9], [2.2, 7.5, 2.8], 19)],
  forearms: [cone([28.4, 113, 0.2], 4.3, [34.6, 97, 1.4], 2.6), cone([30, 112, -1.4], 3.4, [35, 97, 0.8], 2.4)],
  traps: [cone([3.2, 153, -3.6], 3, [14.6, 146.6, -3.2], 2.5), cone([1.8, 150, -6.4], 3.4, [1.2, 122, -9], 1.3), cone([2, 144, -7.6], 3, [13.4, 143.8, -7], 2)],
  upper_back: [ell([9.8, 135.4, -7.8], [6.6, 7, 3.2], -18)],
  lats: [cone([14, 130.5, -4.2], 4.4, [10, 117, -5.4], 4.1), cone([10, 117, -5.4], 4.1, [4.6, 108, -6.6], 2)],
  lower_back: [cone([2.9, 117, -7.4], 2, [3, 101, -7.2], 2.5)],
  abs: [ell([3.2, 121.4, 7.2], [3.3, 3.2, 2.3]), ell([3.3, 115, 7], [3.3, 3.1, 2.2]), ell([3.3, 108.7, 6.8], [3.3, 3.1, 2.1]), ell([3, 100, 6.5], [3.3, 6.2, 2.1])],
  obliques: [ell([10.3, 109, 2.6], [3.8, 9, 5.5], -4), ell([12.5, 120.4, 3.6], [2.9, 5.2, 4.4], 18)],
  glutes: [ell([7.4, 93.4, -6.6], [7.6, 8.4, 5.9], 10)],
  abductors: [ell([14.2, 99.6, -0.6], [3.2, 6.8, 5.1], -6)],
  adductors: [ell([4.7, 80.5, 0.6], [3.7, 11.5, 5], -6)],
  quads: [ell([10.4, 75, 5], [4.3, 18, 4], -2), ell([14.6, 73, 2], [3.5, 18, 4.7], -3), ell([7.7, 62, 4.1], [3.2, 7.8, 3.7], -4)],
  hamstrings: [ell([7.7, 71, -5], [3.7, 17.5, 3.9], -4), ell([13, 71.5, -4.5], [3.4, 17.5, 3.9])],
  calves: [ell([8.9, 35.5, -4.2], [3.3, 10.5, 4.1], -3), ell([13.9, 36.5, -4], [3.2, 9.6, 3.9], 2), cone([11.5, 27, -4], 2.9, [11.8, 13, -3.6], 1.5)],
};
const ids = MUSCLES.map((m) => m.id); for (const id of ids) if (!M[id]) throw new Error(`no geometry for ${id}`);
const muscles = ids.map((id) => M[id]);

function body(x: number, y: number, z: number) {
  x = Math.abs(x); let d = 1e3, m = 1e3;
  for (const f of core) d = smin(d, f(x, y, z), 3);
  for (const f of bare) d = smin(d, f(x, y, z), 2);
  for (const g of muscles) for (const f of g) m = smin(m, f(x, y, z), 0.9);
  return smin(d, m, 1.3);
}
// 0 = bare, odd = left, even = right
const NL = 1 + ids.length * 2, MID = 0.5;
function scores(x: number, y: number, z: number, out = new Float32Array(NL)) {
  const ax = Math.abs(x); let b = 2.1; for (const f of bare) b = Math.min(b, f(ax, y, z) + 0.15); out[0] = b;
  for (let i = 0; i < ids.length; i++) { let m = 1e3; for (const f of muscles[i]) m = smin(m, f(ax, y, z), 0.6); out[1 + 2 * i] = m + (x < 0 ? -x * 2 * MID : 0); out[2 + 2 * i] = m + (x > 0 ? x * 2 * MID : 0); }
  return out;
}
const top2 = (s: Float32Array) => { let a = 0, b = -1; for (let i = 1; i < NL; i++) if (s[i] < s[a]) { b = a; a = i; } else if (b < 0 || s[i] < s[b]) b = i; return [a, s[b] - s[a]]; };
const grad = (x: number, y: number, z: number): V => { const e = 0.05, g: V = [body(x + e, y, z) - body(x - e, y, z), body(x, y + e, z) - body(x, y - e, z), body(x, y, z + e) - body(x, y, z - e)], l = Math.hypot(...g) || 1; return [g[0] / l, g[1] / l, g[2] / l]; };

// Mesh, cut at muscle borders
function mesh(h: number) {
  const o: V = [-46, -1.5, -17], n: V = [Math.ceil(92 / h), Math.ceil(182 / h), Math.ceil(38 / h)], [nx, ny, nz] = n, at = (i: number, j: number, k: number) => i + nx * (j + ny * k), val = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) val[at(i, j, k)] = body(o[0] + i * h, o[1] + j * h, o[2] + k * h);
  const vid = new Int32Array(val.length).fill(-1), P: V[] = [], S: Float32Array[] = [], T: [number, number, number][] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0; const p: V = [0, 0, 0];
    for (let a = 0; a < 8; a++) for (const ax of [1, 2, 4]) if (!(a & ax)) {
      const b = a | ax, va = val[at(i + (a & 1), j + ((a >> 1) & 1), k + (a >> 2))], vb = val[at(i + (b & 1), j + ((b >> 1) & 1), k + (b >> 2))];
      if (va < 0 !== vb < 0) { const t = va / (va - vb); p[0] += (a & 1) + (ax === 1 ? t : 0); p[1] += ((a >> 1) & 1) + (ax === 2 ? t : 0); p[2] += (a >> 2) + (ax === 4 ? t : 0); c++; }
    }
    if (!c) continue;
    const q: V = [o[0] + (i + p[0] / c) * h, o[1] + (j + p[1] / c) * h, o[2] + (k + p[2] / c) * h];
    for (let r = 0; r < 2; r++) { const g = grad(...q), d = body(...q); for (let a = 0; a < 3; a++) q[a] -= Math.max(-h / 2, Math.min(h / 2, d)) * g[a]; }
    vid[at(i, j, k)] = P.length; P.push(q); S.push(scores(...q));
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = val[at(i, j, k)] < 0;
    const quad = (e: number, a: number, b: number, c: number, d: number) => { if (s === e < 0) return; const q = [vid[a], vid[b], vid[c], vid[d]]; if (!s) q.reverse(); T.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); };
    quad(val[at(i + 1, j, k)], at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k));
    quad(val[at(i, j + 1, k)], at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1));
    quad(val[at(i, j, k + 1)], at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k));
  }
  const key = new Map<string, number>(), pos: number[] = [], nor: number[] = [], att: number[] = [], idx: number[] = [];
  const lab = S.map(top2);
  const vert = (p: V, l: number, e: number) => { const q = p.map((v) => Math.round(v * 100)), k = q.join() + "," + l; let i = key.get(k); if (i === undefined) { i = pos.length / 3; key.set(k, i); pos.push(...q); nor.push(...grad(...p).map((v) => Math.round(v * 127))); att.push(l, Math.min(255, Math.round(e * 60))); } return i; };
  const mix = (a: number, b: number): V => { const la = lab[a][0], lb = lab[b][0], fa = S[a][la] - S[a][lb], fb = S[b][la] - S[b][lb], t = Math.max(0.02, Math.min(0.98, fa / (fa - fb || -1))); return [0, 1, 2].map((i) => P[a][i] + (P[b][i] - P[a][i]) * t) as V; };
  const full = (i: number) => vert(P[i], lab[i][0], lab[i][1]);
  for (const t of T) {
    const l = t.map((i) => lab[i][0]);
    if (l[0] === l[1] && l[1] === l[2]) { idx.push(full(t[0]), full(t[1]), full(t[2])); continue; }
    const u = [0, 1, 2].find((i) => l[(i + 1) % 3] === l[(i + 2) % 3]);
    if (u !== undefined) {
      const [a, b, c] = [t[u], t[(u + 1) % 3], t[(u + 2) % 3]], ab = mix(a, b), ac = mix(a, c), la = lab[a][0], lb = lab[b][0];
      idx.push(full(a), vert(ab, la, 0), vert(ac, la, 0), vert(ab, lb, 0), full(b), full(c), vert(ab, lb, 0), full(c), vert(ac, lb, 0));
    } else {
      const m = [mix(t[0], t[1]), mix(t[1], t[2]), mix(t[2], t[0])], cen = [0, 1, 2].map((i) => (m[0][i] + m[1][i] + m[2][i]) / 3) as V;
      for (let i = 0; i < 3; i++) { const L = l[i], c = vert(cen, L, 0), a = vert(m[i], L, 0), b = vert(m[(i + 2) % 3], L, 0); idx.push(full(t[i]), a, c, full(t[i]), c, b); }
    }
  }
  const nv = pos.length / 3; if (nv > 65535) throw new Error(`too many vertices: ${nv}`);
  console.log(`mesh: ${nv} vertices, ${idx.length / 3} triangles`);
  const buf = Buffer.concat([new Int16Array(pos), new Int8Array(nor), new Uint8Array(att), new Uint16Array(idx)].map((a) => Buffer.from(a.buffer)));
  return { nv, ni: idx.length, data: deflateRawSync(buf, { level: 9 }).toString("base64") };
}

// Flat views, traced
function view(name: string, half: number, ray: (u: number) => { o: (y: number) => V; d: V }) {
  const px = 0.36, W = Math.ceil((half * 2) / px), H = Math.ceil(182 / px), lab = new Int16Array(W * H).fill(-1), dark = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const r = ray(-half + (i + 0.5) * px), p = r.o(179.5 - (j + 0.5) * px);
    for (let t = 0, s = 0; t < 60 && s < 90; s++) { const d = body(p[0] + r.d[0] * t, p[1], p[2] + r.d[2] * t); if (d < 0.04) { lab[j * W + i] = top2(scores(p[0] + r.d[0] * t, p[1], p[2] + r.d[2] * t))[0]; const g = grad(p[0] + r.d[0] * t, p[1], p[2] + r.d[2] * t); dark[j * W + i] = +(-(g[0] * r.d[0] + g[2] * r.d[2]) * 0.86 + g[1] * 0.5 < 0.56); break; } t += Math.max(0.05, d * 0.8); }
  }
  const trace = (test: (l: number, i: number) => boolean, minArea: number, blur: number) => {
    let f = Float32Array.from(lab, (l, i) => +test(l, i)); const g = new Float32Array(f.length), K = [-2, -1, 0, 1, 2].map((x) => Math.exp((-x * x) / (2 * blur * blur))), ks = K.reduce((a, b) => a + b);
    for (const [dx, dy] of [[1, 0], [0, 1]]) { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let k = -2; k <= 2; k++) { const x = i + dx * k, y = j + dy * k; if (x >= 0 && y >= 0 && x < W && y < H) s += f[y * W + x] * K[k + 2]; } g[j * W + i] = s / ks; } f = g.slice(); }
    const v = (i: number, j: number) => (i < 0 || j < 0 || i >= W || j >= H ? 0 : f[j * W + i]), next = new Map<string, { to: string; p: [number, number] }>();
    const hx = (i: number, j: number): [string, [number, number]] => [`h${i},${j}`, [i + (0.5 - v(i, j)) / (v(i + 1, j) - v(i, j)), j]], vx = (i: number, j: number): [string, [number, number]] => [`v${i},${j}`, [i, j + (0.5 - v(i, j)) / (v(i, j + 1) - v(i, j))]];
    for (let j = -1; j < H; j++) for (let i = -1; i < W; i++) {
      const c = +(v(i, j) > 0.5) | (+(v(i + 1, j) > 0.5) << 1) | (+(v(i + 1, j + 1) > 0.5) << 2) | (+(v(i, j + 1) > 0.5) << 3); if (!c || c === 15) continue;
      const N = () => hx(i, j), S2 = () => hx(i, j + 1), E = () => vx(i + 1, j), O = () => vx(i, j), seg = (a: [string, [number, number]], b: [string, [number, number]]) => next.set(a[0], { to: b[0], p: a[1] });
      ({ 1: () => seg(O(), N()), 2: () => seg(N(), E()), 3: () => seg(O(), E()), 4: () => seg(E(), S2()), 5: () => { seg(O(), N()); seg(E(), S2()); }, 6: () => seg(N(), S2()), 7: () => seg(O(), S2()), 8: () => seg(S2(), O()), 9: () => seg(S2(), N()), 10: () => { seg(N(), E()); seg(S2(), O()); }, 11: () => seg(S2(), E()), 12: () => seg(E(), O()), 13: () => seg(E(), N()), 14: () => seg(N(), O()) } as Record<number, () => void>)[c]();
    }
    let out = "";
    while (next.size) {
      const loop: [number, number][] = []; let k = next.keys().next().value as string;
      for (let e = next.get(k); e; e = next.get(k)) { loop.push(e.p); next.delete(k); k = e.to; }
      const area = Math.abs(loop.reduce((s, p, i) => { const q = loop[(i + 1) % loop.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2; if (area < minArea) continue;
      const pts = rdp([...loop, loop[0]], 0.28).slice(0, -1); if (pts.length < 4) continue;
      const q = (p: [number, number]) => `${((p[0] + 0.5) * px).toFixed(1)} ${((p[1] + 0.5) * px).toFixed(1)}`, mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      out += `M${q(mid(pts.at(-1)!, pts[0]))}` + pts.map((p, i) => `Q${q(p)} ${q(mid(p, pts[(i + 1) % pts.length]))}`).join("") + "Z";
    }
    return out;
  };
  const regions = []; for (let l = 1; l < NL; l++) { const d = trace((x) => x === l, 40, 1.1); if (d) regions.push({ m: ids[(l - 1) >> 1], s: l % 2 ? "L" : "R", d }); }
  console.log(`${name}: ${regions.length} regions`);
  return { w: half * 2, h: 182, outline: trace((x) => x >= 0, 30, 0.9), shade: trace((_, i) => !!dark[i], 14, 0.9), regions };
}
function rdp(p: [number, number][], e: number): [number, number][] {
  if (p.length < 3) return p; const a = p[0], b = p.at(-1)!, L = Math.hypot(b[0] - a[0], b[1] - a[1]); let m = 0, k = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = L < 1e-6 ? Math.hypot(p[i][0] - a[0], p[i][1] - a[1]) : Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / L; if (d > m) { m = d; k = i; } }
  return m > e ? [...rdp(p.slice(0, k + 1), e).slice(0, -1), ...rdp(p.slice(k), e)] : [a, b];
}
// One thread each
const jobs: Record<string, () => unknown> = {
  mesh: () => mesh(1.25),
  front: () => view("front", 46, (u) => ({ o: (y) => [u, y, 30], d: [0, 0, -1] })),
  back: () => view("back", 46, (u) => ({ o: (y) => [-u, y, -30], d: [0, 0, 1] })),
  side: () => view("side", 21, (u) => ({ o: (y) => [50, y, -u + 1], d: [-1, 0, 0] })),
};
if (!isMainThread) parentPort!.postMessage(jobs[workerData as string]());
else {
  const run = (job: string) => new Promise<any>((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: job }); w.once("message", ok); w.once("error", no); });
  const [m, front, back, side] = await Promise.all(["mesh", "front", "back", "side"].map(run));
  const json = JSON.stringify({ ids, mesh: m, views: { front, back, side } });
  writeFileSync(new URL("../src/ui/body-data.json", import.meta.url), json);
  console.log(`body-data.json: ${Math.round(json.length / 1024)} KB`);
}
