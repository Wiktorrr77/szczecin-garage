import * as THREE from 'three';

// Wysokość terenu (siatka z danych SRTM/EU-DEM, wygładzona) i mosty (wysokość pomostu).
export const WATER_Y = 0.35;
const RASTER = 2;

export class Terrain {
  constructor(world) {
    const e = world.data.elevation;
    this.world = world;
    if (!e) { this.h = null; return; }
    this.x0 = e.x0; this.z0 = e.z0; this.step = e.step; this.nx = e.nx; this.nz = e.nz;
    const n = e.nx * e.nz;
    const h = new Float32Array(n), water = new Uint8Array(n);
    // poziom odniesienia: rzeka = 0
    for (let j = 0; j < e.nz; j++) for (let i = 0; i < e.nx; i++) {
      const k = j * e.nx + i;
      const x = e.x0 + i * e.step, z = e.z0 + j * e.step;
      water[k] = world.isWater(x, z) ? 1 : 0;
      h[k] = e.h[k];
    }
    // usuwanie szpilek (budynki/drzewa w modelu DSM): mediana 3x3
    const med = new Float32Array(h);
    for (let j = 1; j < e.nz - 1; j++) for (let i = 1; i < e.nx - 1; i++) {
      const a = [];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) a.push(h[(j + dj) * e.nx + i + di]);
      a.sort((p, q) => p - q);
      med[j * e.nx + i] = a[4];
    }
    h.set(med);
    // przesunięcie tak, by brzeg rzeki był ~1 m
    let bank = [];
    for (let k = 0; k < n; k++) if (!water[k]) {
      const i = k % e.nx, j = (k / e.nx) | 0;
      if ((i > 0 && water[k - 1]) || (i < e.nx - 1 && water[k + 1]) || (j > 0 && water[k - e.nx]) || (j < e.nz - 1 && water[k + e.nx])) bank.push(h[k]);
    }
    bank.sort((p, q) => p - q);
    const base = bank.length ? bank[(bank.length * 0.3) | 0] : Math.min(...h);
    for (let k = 0; k < n; k++) h[k] = water[k] ? -1.5 : Math.max(0.6, h[k] - base + 1.0);
    // wygładzanie (z utrzymaniem dna rzeki)
    const tmp = new Float32Array(n);
    for (let pass = 0; pass < 4; pass++) {
      for (let j = 0; j < e.nz; j++) for (let i = 0; i < e.nx; i++) {
        let s = 0, c = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= e.nx || jj >= e.nz) continue;
          s += h[jj * e.nx + ii]; c++;
        }
        tmp[j * e.nx + i] = s / c;
      }
      for (let k = 0; k < n; k++) h[k] = water[k] ? Math.min(tmp[k], -1.2) : Math.max(0.5, tmp[k]);
    }
    this.h = h;
  }

  // wysokość terenu (interpolacja dwuliniowa)
  at(x, z) {
    if (!this.h) return 0;
    let fx = (x - this.x0) / this.step, fz = (z - this.z0) / this.step;
    fx = Math.max(0, Math.min(this.nx - 1.001, fx)); fz = Math.max(0, Math.min(this.nz - 1.001, fz));
    const i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j;
    const k = j * this.nx + i, h = this.h;
    return (h[k] * (1 - tx) + h[k + 1] * tx) * (1 - tz) + (h[k + this.nx] * (1 - tx) + h[k + this.nx + 1] * tx) * tz;
  }
}

// ---------- mosty ----------
// Wysokość pomostu liczona z wysokości terenu na lądowych końcach mostu (IDW), z prześwitem nad wodą.
export function computeBridges(world, ways) {
  // ways: [{w, p:[x,z,...], kind}]
  const T = world.terrain;
  const key = (x, z) => x + ',' + z;
  // spójne grupy mostów (wspólne końce)
  const parent = ways.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ends = new Map();
  ways.forEach((b, i) => {
    for (const k of [key(b.p[0], b.p[1]), key(b.p[b.p.length - 2], b.p[b.p.length - 1])]) {
      if (ends.has(k)) parent[find(i)] = find(ends.get(k)); else ends.set(k, i);
    }
  });
  const groups = new Map();
  ways.forEach((b, i) => { const g = find(i); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(b); });
  for (const list of groups.values()) {
    const anchors = [];
    for (const b of list) for (const at of [0, b.p.length - 2]) {
      const x = b.p[at], z = b.p[at + 1];
      if (!world.isWater(x, z)) anchors.push([x, z, T.at(x, z)]);
    }
    for (const b of list) {
      const n = b.p.length / 2;
      const d = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = b.p[i * 2], z = b.p[i * 2 + 1];
        let hv;
        if (anchors.length) {
          let sw = 0, sh = 0;
          for (const [ax, az, ah] of anchors) { const w = 1 / (1 + (ax - x) ** 2 + (az - z) ** 2); sw += w; sh += w * ah; }
          hv = sh / sw;
        } else hv = 6;
        const t = T.at(x, z);
        const over = world.isWater(x, z);
        d[i] = Math.max(hv, t + 0.05, over ? WATER_Y + 5.5 : 0);
      }
      // wygładzenie wzdłuż mostu
      for (let it = 0; it < 3; it++) for (let i = 1; i < n - 1; i++) d[i] = (d[i - 1] + d[i] * 2 + d[i + 1]) / 4;
      b.deck = d;
    }
  }
  // raster wysokości pomostów (do fizyki)
  const mw = world.mw, mh = world.mh, B = world.bounds;
  const deck = new Float32Array(mw * mh).fill(-1e4);
  for (const b of ways) {
    const r = b.w / 2 + 0.5;
    for (let i = 0; i < b.p.length / 2 - 1; i++) {
      const x0 = b.p[i * 2], z0 = b.p[i * 2 + 1], x1 = b.p[i * 2 + 2], z1 = b.p[i * 2 + 3];
      const l = Math.hypot(x1 - x0, z1 - z0); const n = Math.max(1, Math.ceil(l));
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t, hv = b.deck[i] + (b.deck[i + 1] - b.deck[i]) * t;
        const ci = Math.floor((x - B.minX) / RASTER), cj = Math.floor((z - B.minZ) / RASTER), rr = Math.ceil(r / RASTER);
        for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
          if (di * di + dj * dj > rr * rr) continue;
          const ii = ci + di, jj = cj + dj;
          if (ii < 0 || jj < 0 || ii >= mw || jj >= mh) continue;
          const kk = jj * mw + ii;
          if (hv > deck[kk]) deck[kk] = hv;
        }
      }
    }
  }
  return deck;
}

// Konstrukcje mostów: pomost, balustrady, filary
export function buildBridgeMeshes(world, ways, group) {
  const T = world.terrain;
  const deckPos = [], railPos = [], pierPos = [];
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...b, ...d, ...c);
  const box = (arr, cx, cy, cz, sx, sy, sz, rot) => {
    const cs = Math.cos(rot), sn = Math.sin(rot);
    const P = (x, y, z) => [cx + x * cs + z * sn, cy + y, cz - x * sn + z * cs];
    const v = [[-sx, -sy, -sz], [sx, -sy, -sz], [sx, sy, -sz], [-sx, sy, -sz], [-sx, -sy, sz], [sx, -sy, sz], [sx, sy, sz], [-sx, sy, sz]].map(([x, y, z]) => P(x / 2, y / 2, z / 2));
    const f = [[0, 1, 3, 2], [5, 4, 6, 7], [4, 0, 7, 3], [1, 5, 2, 6], [3, 2, 7, 6], [4, 5, 0, 1]];
    for (const [a, b, c, d] of f) quad(arr, v[a], v[b], v[c], v[d]);
  };
  for (const b of ways) {
    const hw = b.full / 2;
    let acc = 0;
    for (let i = 0; i < b.p.length / 2 - 1; i++) {
      const x0 = b.p[i * 2], z0 = b.p[i * 2 + 1], x1 = b.p[i * 2 + 2], z1 = b.p[i * 2 + 3];
      const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.01) continue;
      const ux = (x1 - x0) / l, uz = (z1 - z0) / l, nx = -uz, nz = ux;
      const y0 = b.deck[i], y1 = b.deck[i + 1];
      const th = 1.3;
      // spód i boki płyty pomostu
      const L0 = [x0 + nx * hw, y0 - 0.02, z0 + nz * hw], R0 = [x0 - nx * hw, y0 - 0.02, z0 - nz * hw];
      const L1 = [x1 + nx * hw, y1 - 0.02, z1 + nz * hw], R1 = [x1 - nx * hw, y1 - 0.02, z1 - nz * hw];
      const dn = p => [p[0], p[1] - th, p[2]];
      quad(deckPos, L0, L1, dn(L0), dn(L1));
      quad(deckPos, R1, R0, dn(R1), dn(R0));
      quad(deckPos, dn(L0), dn(L1), dn(R0), dn(R1));
      // balustrady: betonowy murek + stalowa poręcz
      for (const s of [1, -1]) {
        const ex = s * nx * (hw - 0.15), ez = s * nz * (hw - 0.15);
        const a = [x0 + ex, y0, z0 + ez], c = [x1 + ex, y1, z1 + ez];
        const up = (p, d) => [p[0], p[1] + d, p[2]];
        quad(railPos, a, c, up(a, 0.55), up(c, 0.55));
        quad(railPos, up(a, 1.05), up(c, 1.05), up(a, 1.12), up(c, 1.12));
        for (let s2 = (2 - acc % 2); s2 < l; s2 += 2) {
          const px = x0 + ux * s2 + ex, pz = z0 + uz * s2 + ez, py = y0 + (y1 - y0) * s2 / l;
          box(railPos, px, py + 0.84, pz, 0.06, 0.6, 0.06, 0);
        }
      }
      // filary co ~32 m tam, gdzie pomost jest wyraźnie nad ziemią/wodą
      for (let s2 = (32 - acc % 32); s2 < l; s2 += 32) {
        const px = x0 + ux * s2, pz = z0 + uz * s2, py = y0 + (y1 - y0) * s2 / l;
        const ground = world.isWater(px, pz) ? -2 : T.at(px, pz);
        if (py - ground < 3) continue;
        const hgt = py - th - ground + 0.5;
        box(pierPos, px, ground + hgt / 2 - 0.5, pz, Math.max(2, hw * 1.2), hgt, 1.8, Math.atan2(ux, uz) + Math.PI / 2);
      }
      acc += l;
    }
  }
  const mk = (arr, mat) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
    group.add(m);
  };
  mk(deckPos, new THREE.MeshStandardMaterial({ color: 0x9a978f, roughness: 0.9, side: THREE.DoubleSide }));
  mk(railPos, new THREE.MeshStandardMaterial({ color: 0xb8b4ab, roughness: 0.7, metalness: 0.2, side: THREE.DoubleSide }));
  mk(pierPos, new THREE.MeshStandardMaterial({ color: 0x8d8a84, roughness: 0.95 }));
}
