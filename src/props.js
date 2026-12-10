import * as THREE from 'three';
import { BOUNDS } from './world.js';
import { tex, IMG } from './assets.js';

// Niszczalne obiekty: drzewa (w parkach i szpalery wzdłuż ulic) oraz latarnie.
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

const STREET_TREES = /^(primary|secondary|tertiary|residential|unclassified)$/;
const LAMP_ROADS = /^(trunk|primary|secondary|tertiary|residential|unclassified|living_street|pedestrian)$/;
const ROAD_W = { trunk: 15, primary: 14, secondary: 12, tertiary: 10, residential: 8, unclassified: 7, living_street: 6, pedestrian: 6 };

function mergeVertices(g) {
  // proste scalanie wierzchołków o tych samych pozycjach (gładkie normalne)
  const p = g.attributes.position, uv = g.attributes.uv, map = new Map(), pos = [], uvs = [], idx = [];
  for (let i = 0; i < p.count; i++) {
    const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3);
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(p.getX(i), p.getY(i), p.getZ(i)); uvs.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); }
    idx.push(id);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  out.setIndex(idx);
  return out;
}
function leafTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#c8d8c0'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const x = hash(i * 1.3) * 256, y = hash(i * 2.7) * 256, r = 2 + hash(i * 3.1) * 5, l = 55 + hash(i * 4.9) * 45;
    g.fillStyle = `hsl(${90 + hash(i) * 30},40%,${l}%)`;
    g.beginPath(); g.ellipse(x, y, r, r * 0.6, hash(i * 5.3) * 3, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Props {
  constructor(world, scene) {
    this.world = world;
    this.scene = scene;
    this.cell = 16;
    this.grid = new Map();
    this.items = [];
    this.falling = [];
    this.place();
    this.build();
  }

  free(x, z, minD) {
    const ci = Math.floor(x / this.cell), cj = Math.floor(z / this.cell);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const a = this.grid.get(i * 100000 + j);
      if (a) for (const p of a) if ((p.x - x) ** 2 + (p.z - z) ** 2 < minD * minD) return false;
    }
    return true;
  }
  add(type, x, z, scale, rot, onBridge = false) {
    if (x < BOUNDS.minX + 5 || x > BOUNDS.maxX - 5 || z < BOUNDS.minZ + 5 || z > BOUNDS.maxZ - 5) return;
    const W = this.world;
    if (!onBridge && W.isWater && W.isWater(x, z)) return;
    const y = onBridge ? W.groundY(x, z, 99) - 0.06 : W.terrain ? W.terrain.at(x, z) : 0;
    const p = { type, x, y, z, scale, rot, state: 0, t: 0, dx: 0, dz: 0, idx: 0 };
    const k = Math.floor(x / this.cell) * 100000 + Math.floor(z / this.cell);
    let a = this.grid.get(k); if (!a) this.grid.set(k, a = []);
    a.push(p);
    this.items.push(p);
  }

  place() {
    const W = this.world;
    let seed = 1;
    const rnd = () => hash(seed++);
    // latarnie i drzewa wzdłuż ulic
    for (const [t, , bridge, p] of W.data.roads) {
      const lamp = LAMP_ROADS.test(t), tree = STREET_TREES.test(t) && !bridge;
      if (!lamp && !tree) continue;
      const w = (ROAD_W[t] || 7) / 2;
      let acc = rnd() * 13, cnt = 0;
      let side = rnd() > 0.5 ? 1 : -1;
      for (let i = 0; i < p.length - 2; i += 2) {
        const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
        const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.1) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        let s = acc;
        for (; s < l;) {
          const bx = x0 + ux * s, bz = z0 + uz * s;
          // latarnia przy krawężniku
          if (lamp && cnt++ % 2 === 0) {
            const off = w + 0.7;
            const x = bx - uz * side * off, z = bz + ux * side * off;
            const surf = W.surface(x, z);
            if (surf !== 1 && surf !== 4 && (surf !== 2 || bridge) && this.free(x, z, 8)) this.add('lamp', x, z, 1, Math.atan2(uz * side, -ux * side), !!bridge);
            side = -side;
          }
          // drzewa po obu stronach w szpalerze
          if (tree) for (const sd of [1, -1]) {
            if (rnd() < 0.5) continue;
            const off = w + 2.3 + rnd() * 0.4;
            const x = bx - uz * sd * off + ux * 6, z = bz + ux * sd * off + uz * 6;
            const surf = W.surface(x, z);
            if (surf === 1 || surf === 4 || surf === 2) continue;
            if (W.surface(x + ux * 3, z + uz * 3) === 1 || W.surface(x - ux * 3, z - uz * 3) === 1) continue;
            if (this.free(x, z, 6)) this.add('tree', x, z, 0.75 + rnd() * 0.45, rnd() * 6);
          }
          s += 15;
        }
        acc = s - l;
      }
    }
    // pojedyncze drzewa zmapowane w OSM (prawdziwe położenie)
    const osmTrees = (W.data.points || []).filter(q => q[0] === 'tree');
    let osmAdded = 0;
    for (let k = 0; k < osmTrees.length && osmAdded < 4500; k++) {
      const [, x, z] = osmTrees[Math.floor(hash(k * 0.731) * osmTrees.length)]; // losowa (deterministyczna) próbka
      if (W.surface(x, z) === 1 || !this.free(x, z, 4)) continue;
      this.add('tree', x, z, 0.75 + rnd() * 0.5, rnd() * 6);
      osmAdded++;
    }
    // drzewa w parkach i na trawnikach
    let added = 0;
    for (let tries = 0; tries < 90000 && added < Math.max(800, 2500 - osmAdded / 2); tries++) {
      const x = BOUNDS.minX + rnd() * (BOUNDS.maxX - BOUNDS.minX), z = BOUNDS.minZ + rnd() * (BOUNDS.maxZ - BOUNDS.minZ);
      if (W.surface(x, z) !== 3) continue;
      if (W.surface(x + 4, z) === 1 || W.surface(x - 4, z) === 1 || W.surface(x, z + 4) === 1 || W.surface(x, z - 4) === 1) continue;
      if (!this.free(x, z, 4.5)) continue;
      this.add('tree', x, z, 0.7 + rnd() * 0.8, rnd() * 6);
      added++;
    }
  }

  build() {
    const trees = this.items.filter(p => p.type === 'tree'), lamps = this.items.filter(p => p.type === 'lamp');
    this.trees = trees; this.lamps = lamps;
    // drzewo: pień + dwie bryły korony (różne odcienie przez kolor instancji)
    const trunkG = new THREE.CylinderGeometry(0.18, 0.3, 3.4, 10); trunkG.translate(0, 1.6, 0);
    // korona: dwie nieregularne, gładko cieniowane bryły z teksturą liści
    const lumpy = (r, seed) => {
      const g = new THREE.IcosahedronGeometry(r, 1), pp = g.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < pp.count; i++) {
        v.fromBufferAttribute(pp, i);
        const k = 1 + 0.16 * Math.sin(v.x * 2.1 + seed) * Math.cos(v.z * 1.7 + seed * 2) + 0.08 * Math.sin(v.y * 3.3 + seed);
        v.multiplyScalar(k); v.y *= 0.85; pp.setXYZ(i, v.x, v.y, v.z);
      }
      g.deleteAttribute('normal'); const m = mergeVertices(g); m.computeVertexNormals();
      return m.toNonIndexed();
    };
    const real = !!IMG.leaves0;
    let crownM, crownMat, trunkMat;
    if (real) {
      // pień z korą + konary, korona z kęp prawdziwych liści (karty z przezroczystością)
      const parts = [];
      const tr = new THREE.CylinderGeometry(0.16, 0.27, 3.6, 9, 1, true); tr.translate(0, 1.8, 0); parts.push(tr);
      for (let b = 0; b < 5; b++) {
        const a = b / 5 * 6.283 + 0.4, len = 2.2 + hash(b * 7) * 0.8;
        const br = new THREE.CylinderGeometry(0.06, 0.12, len, 6, 1, true); br.translate(0, len / 2, 0);
        br.rotateZ(0.75 + hash(b) * 0.3); br.rotateY(a); br.translate(0, 3.1 + hash(b * 3) * 0.6, 0);
        parts.push(br);
      }
      const trunkG2 = mergeGeoms(parts.map(g => g.toNonIndexed()));
      const uvA = trunkG2.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 2, uvA.getY(i) * 3);
      trunkG.copy(trunkG2);
      const cards = [], C = new THREE.Vector3(0, 5.3, 0), v = new THREE.Vector3(), nrm = new THREE.Vector3();
      for (let k = 0; k < 46; k++) {
        // punkt w elipsoidzie korony, karta zwrócona "na zewnątrz" z losowym obrotem
        const u = hash(k * 1.7), w = hash(k * 3.1), r = Math.cbrt(hash(k * 5.3)) * 0.85 + 0.15;
        const th = u * 6.283, ph = Math.acos(2 * w - 1);
        v.set(Math.sin(ph) * Math.cos(th) * 2.7 * r, Math.cos(ph) * 2.1 * r, Math.sin(ph) * Math.sin(th) * 2.7 * r);
        const sz = 1.7 + hash(k * 9.1) * 1.1;
        const q = new THREE.PlaneGeometry(sz, sz);
        q.rotateZ(hash(k * 2.2) * 6.283);
        q.rotateX(-Math.PI / 2 * hash(k * 4.4));
        q.rotateY(Math.atan2(v.x, v.z) + (hash(k * 6.6) - 0.5));
        q.translate(C.x + v.x, C.y + v.y, C.z + v.z);
        // normalne sferyczne od środka korony: miękkie, "objętościowe" światło
        const pp = q.attributes.position, nn = q.attributes.normal;
        for (let i = 0; i < pp.count; i++) { nrm.set(pp.getX(i), pp.getY(i) - C.y + 0.6, pp.getZ(i)).normalize(); nn.setXYZ(i, nrm.x, nrm.y, nrm.z); }
        cards.push(q.toNonIndexed());
      }
      crownM = mergeGeoms(cards, true);
      crownMat = new THREE.MeshStandardMaterial({ map: tex('leaves0'), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
      trunkMat = new THREE.MeshStandardMaterial({ map: tex('bark'), normalMap: tex('bark_n'), roughness: 0.95 });
    } else {
      const crownG = lumpy(2.5, 1); crownG.translate(0, 4.9, 0);
      const crown2 = lumpy(1.8, 4); crown2.translate(0.7, 6.3, 0.4);
      crownM = mergeGeoms([crownG, crown2]);
      crownMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, map: leafTexture() });
      trunkMat = new THREE.MeshStandardMaterial({ color: 0x5b4030, roughness: 1 });
    }
    this.trunkMesh = new THREE.InstancedMesh(trunkG, trunkMat, trees.length);
    this.crownMesh = new THREE.InstancedMesh(crownM, crownMat, trees.length);
    const col = new THREE.Color();
    trees.forEach((p, i) => {
      p.idx = i;
      if (real) this.crownMesh.setColorAt(i, col.setHSL(0.2 + hash(i) * 0.08, 0.25 + hash(i + 1) * 0.2, 0.62 + hash(i + 2) * 0.22));
      else this.crownMesh.setColorAt(i, col.setHSL(0.24 + hash(i) * 0.1, 0.45 + hash(i + 1) * 0.15, 0.22 + hash(i + 2) * 0.12));
    });
    // latarnia: słup + wysięgnik, oprawa świecąca
    const pole = new THREE.CylinderGeometry(0.08, 0.13, 6, 6); pole.translate(0, 3, 0);
    const arm = new THREE.BoxGeometry(0.08, 0.08, 1.4); arm.translate(0, 5.9, 0.65);
    const base = new THREE.CylinderGeometry(0.2, 0.22, 0.6, 6); base.translate(0, 0.3, 0);
    const poleM = mergeGeoms([pole, arm, base]);
    const headG = new THREE.BoxGeometry(0.35, 0.16, 0.6); headG.translate(0, 5.82, 1.3);
    this.poleMesh = new THREE.InstancedMesh(poleM, new THREE.MeshStandardMaterial({ color: 0x2f3438, roughness: 0.5, metalness: 0.6 }), lamps.length);
    this.headMesh = new THREE.InstancedMesh(headG, new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xffe9a8, emissiveIntensity: 0.5 }), lamps.length);
    lamps.forEach((p, i) => { p.idx = i; });
    for (const m of [this.trunkMesh, this.crownMesh, this.poleMesh]) m.castShadow = true;
    this.scene.add(this.trunkMesh, this.crownMesh, this.poleMesh, this.headMesh);
    this.reset();
  }

  matrixFor(p, out) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.rot);
    if (p.state > 0) {
      // przewracanie wokół podstawy, w kierunku uderzenia
      const axis = new THREE.Vector3(p.dz, 0, -p.dx).normalize();
      const fall = new THREE.Quaternion().setFromAxisAngle(axis, p.ang);
      q.premultiply(fall);
    }
    const s = p.type === 'tree' ? p.scale : 1;
    return out.compose(new THREE.Vector3(p.x, p.y + (p.state === 2 ? -0.05 : 0), p.z), q, new THREE.Vector3(s, s, s));
  }
  writeMatrix(p) {
    const m = this.matrixFor(p, new THREE.Matrix4());
    if (p.type === 'tree') { this.trunkMesh.setMatrixAt(p.idx, m); this.crownMesh.setMatrixAt(p.idx, m); }
    else {
      this.poleMesh.setMatrixAt(p.idx, m); this.headMesh.setMatrixAt(p.idx, m);
      if (this.pools) { // zgaszona po przewróceniu
        const off = p.state > 0;
        this.pools.setMatrixAt(p.idx, off ? new THREE.Matrix4().makeScale(0, 0, 0) : m);
        const v = new THREE.Vector3(0, 5.7, 1.3).applyMatrix4(m);
        this.glowPos.set(off ? [0, -999, 0] : [v.x, v.y, v.z], p.idx * 3);
        this.pools.instanceMatrix.needsUpdate = true; this.glow.geometry.attributes.position.needsUpdate = true;
      }
    }
  }
  // noc: świecące oprawy, plamy światła na chodniku i poświata
  setNight(on) {
    this.headMesh.material.emissiveIntensity = on ? 7 : 0.5;
    if (on && !this.pools) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,214,150,1)'); gr.addColorStop(0.45, 'rgba(255,190,110,0.45)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
      const pg = new THREE.PlaneGeometry(13, 13); pg.rotateX(-Math.PI / 2); pg.translate(0, 0.3, 1.8);
      this.pools = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), this.lamps.length);
      this.pools.frustumCulled = false; this.pools.renderOrder = 2;
      this.glowPos = new Float32Array(this.lamps.length * 3);
      const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3));
      this.glow = new THREE.Points(gg, new THREE.PointsMaterial({ map: t, size: 3.2, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe0b0 }));
      this.glow.frustumCulled = false;
      this.scene.add(this.pools, this.glow);
      for (const p of this.lamps) this.writeMatrix(p);
    }
    if (this.pools) this.pools.visible = this.glow.visible = on;
  }
  flush() {
    for (const m of [this.trunkMesh, this.crownMesh, this.poleMesh, this.headMesh]) m.instanceMatrix.needsUpdate = true;
  }
  reset() {
    for (const p of this.items) { p.state = 0; p.ang = 0; p.t = 0; this.writeMatrix(p); }
    this.falling = [];
    this.flush();
    if (this.crownMesh.instanceColor) this.crownMesh.instanceColor.needsUpdate = true;
  }

  // kolizja auta z obiektami; zwraca listę zdarzeń {type, broke, speed}
  collide(phys, onHit) {
    const r = phys.wid * 0.55;
    const fx = Math.sin(phys.h), fz = Math.cos(phys.h);
    const ci = Math.floor(phys.x / this.cell), cj = Math.floor(phys.z / this.cell);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      const a = this.grid.get(i * 100000 + j);
      if (!a) continue;
      for (const p of a) {
        if (p.state !== 0 || Math.abs(p.y - phys.y) > 2.5) continue;
        for (const off of [phys.len * 0.3, -phys.len * 0.3, 0]) {
          const cx = phys.x + fx * off, cz = phys.z + fz * off;
          const pr = p.type === 'tree' ? 0.3 * p.scale + 0.1 : 0.18;
          const dx = cx - p.x, dz = cz - p.z, d = Math.hypot(dx, dz);
          if (d > r + pr || d < 1e-4) continue;
          const nx = dx / d, nz = dz / d;
          const vn = -(phys.vx * nx + phys.vz * nz);
          const speed = Math.hypot(phys.vx, phys.vz);
          // latarnie łamią się zawsze przy >12 km/h, drzewa przy >45 km/h (grubsze później)
          const breakAt = p.type === 'lamp' ? 3.5 : 12.5 * p.scale;
          if (vn > breakAt * 0.6 && speed > breakAt) {
            p.state = 1; p.ang = 0; p.angV = 0.6 + speed * 0.05;
            p.dx = phys.vx / speed; p.dz = phys.vz / speed;
            this.falling.push(p);
            // utrata prędkości zależna od masy obiektu
            const keep = p.type === 'lamp' ? 0.82 : 0.55;
            phys.vx *= keep; phys.vz *= keep; phys.r *= 0.5;
            phys.syncLocalVel();
            if (onHit) onHit(p, true, vn, off, nx, nz);
          } else {
            // twarde zderzenie
            phys.x += nx * (r + pr - d); phys.z += nz * (r + pr - d);
            const hit = phys.applyImpulse(fx * off - nx * r, fz * off - nz * r, nx, nz, 0.25);
            if (hit > 1 && onHit) onHit(p, false, hit, off, nx, nz);
          }
          break;
        }
      }
    }
  }

  update(dt) {
    if (!this.falling.length) return;
    for (const p of this.falling) {
      p.angV += dt * 3.5;
      p.ang = Math.min(Math.PI / 2 - (p.type === 'tree' ? 0.12 : 0.03), p.ang + p.angV * dt);
      if (p.ang >= Math.PI / 2 - (p.type === 'tree' ? 0.12 : 0.03)) p.state = 2;
      this.writeMatrix(p);
    }
    this.falling = this.falling.filter(p => p.state === 1);
    this.flush();
  }
}

export function mergeGeoms(list) {
  const pos = [], nor = [], uv = [];
  const withUv = list.every(g => g.attributes.uv);
  for (let g of list) {
    g = g.index ? g.toNonIndexed() : g;
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    if (withUv) uv.push(...g.attributes.uv.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (withUv) out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}
