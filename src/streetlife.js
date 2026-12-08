import * as THREE from 'three';

// Życie ulicy: auta zaparkowane przy krawężnikach (częściowo na chodniku, jak w Szczecinie)
// oraz sygnalizacja świetlna na większych skrzyżowaniach.

function hash(n) { const s = Math.sin(n * 77.7 + 12.9) * 43758.5453; return s - Math.floor(s); }
const PARK_ROADS = /^(residential|tertiary|unclassified|living_street)$/;
const ROAD_W = { tertiary: 10, residential: 8, unclassified: 7, living_street: 6 };

export class StreetLife {
  constructor(world, scene, templates, carMat, props) {
    this.world = world; this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    const deg = new Map();
    for (const n of world.nodes) deg.set(n.x + ',' + n.z, n.adj.length);
    this.buildParked(templates, carMat, props, deg);
    this.buildLights();
    this.t = 0;
  }

  buildParked(templates, carMat, props, deg) {
    const W = this.world, T = W.terrain;
    const spots = templates.map(() => []);
    let seed = 1;
    for (const [type, , bridge, p] of W.data.roads) {
      if (!PARK_ROADS.test(type) || bridge) continue;
      const w = ROAD_W[type] / 2;
      for (let i = 0; i < p.length - 2; i += 2) {
        const x0 = p[i], z0 = p[i + 1], x1 = p[i + 2], z1 = p[i + 3];
        const l = Math.hypot(x1 - x0, z1 - z0); if (l < 16) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        const m0 = (deg.get(x0 + ',' + z0) || 0) >= 3 ? 13 : 4, m1 = (deg.get(x1 + ',' + z1) || 0) >= 3 ? 13 : 4;
        for (let s = m0; s < l - m1; s += 6.3) {
          for (const side of [1, -1]) {
            if (hash(seed++) > 0.3) continue;
            const off = w + 0.35;
            const x = x0 + ux * s + uz * side * off, z = z0 + uz * s - ux * side * off;
            const surf = W.surface(x, z);
            if (surf === 2 || surf === 4 || surf === 0) continue;
            if (W.collideCircle(x, z, 1.3)) continue;
            if (props && !props.free(x, z, 3)) continue;
            const k = Math.floor(hash(seed++) * templates.length);
            const h = Math.atan2(ux, uz) + (hash(seed++) > 0.5 ? Math.PI : 0) + (hash(seed++) - 0.5) * 0.05;
            spots[k].push({ x, z, h, y: T.at(x, z) + (surf === 5 ? 0.1 : 0) });
          }
        }
      }
    }
    // scalanie w kawałki 200 m (1 wywołanie rysowania na kawałek, widoczne tylko w pobliżu)
    const CH = 200, chunks = new Map();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), nm = new THREE.Matrix3();
    this.parked = 0;
    templates.forEach((tpl, k) => {
      for (const sp of spots[k]) {
        const key = Math.floor(sp.x / CH) + ',' + Math.floor(sp.z / CH);
        let c = chunks.get(key); if (!c) chunks.set(key, c = { list: [], cx: (Math.floor(sp.x / CH) + 0.5) * CH, cz: (Math.floor(sp.z / CH) + 0.5) * CH });
        c.list.push([tpl, sp]);
        const fx = Math.sin(sp.h) * tpl.len / 2, fz = Math.cos(sp.h) * tpl.len / 2, lx = Math.cos(sp.h) * tpl.wid / 2, lz = -Math.sin(sp.h) * tpl.wid / 2;
        const cc = [[sp.x + fx + lx, sp.z + fz + lz], [sp.x + fx - lx, sp.z + fz - lz], [sp.x - fx - lx, sp.z - fz - lz], [sp.x - fx + lx, sp.z - fz + lz]];
        for (let e = 0; e < 4; e++) W.addEdge(cc[e][0], cc[e][1], cc[(e + 1) % 4][0], cc[(e + 1) % 4][1]);
        this.parked++;
      }
    });
    this.chunks = [];
    for (const c of chunks.values()) {
      let n = 0; for (const [tpl] of c.list) n += tpl.geo.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      let o = 0; const v = new THREE.Vector3();
      for (const [tpl, sp] of c.list) {
        q.setFromAxisAngle(up, sp.h); m.compose(v.set(sp.x, sp.y, sp.z), q, one); nm.getNormalMatrix(m);
        const P = tpl.geo.attributes.position, N = tpl.geo.attributes.normal, C = tpl.geo.attributes.color;
        for (let i = 0; i < P.count; i++, o++) {
          v.fromBufferAttribute(P, i).applyMatrix4(m); pos[o * 3] = v.x; pos[o * 3 + 1] = v.y; pos[o * 3 + 2] = v.z;
          v.fromBufferAttribute(N, i).applyMatrix3(nm); nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
          col[o * 3] = C.getX(i); col[o * 3 + 1] = C.getY(i); col[o * 3 + 2] = C.getZ(i);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, carMat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.visible = false;
      this.group.add(mesh);
      this.chunks.push({ mesh, cx: c.cx, cz: c.cz });
    }
  }

  buildLights() {
    const W = this.world, T = W.terrain;
    const poles = [];
    for (const n of W.nodes) {
      if (n.adj.length < 3) continue;
      const major = n.adj.filter(a => a[2] >= 10).length;
      if (major < 2) continue;
      n.adj.forEach(([id, , rw], ai) => {
        const o = W.nodes[id];
        const dx = o.x - n.x, dz = o.z - n.z, l = Math.hypot(dx, dz); if (l < 8) return;
        const ux = dx / l, uz = dz / l;
        // słup po prawej stronie pasa wjazdowego (ruch prawostronny), twarzą do nadjeżdżających
        const back = Math.min(l * 0.5, rw / 2 + 3.5);
        const x = n.x + ux * back + uz * (rw / 2 + 1.2), z = n.z + uz * back - ux * (rw / 2 + 1.2);
        if (W.surface(x, z) === 1 || W.surface(x, z) === 4) return;
        poles.push({ x, z, y: T.at(x, z), h: Math.atan2(ux, uz), phase: ai % 2 });
      });
      if (poles.length > 600) break;
    }
    this.poles = poles;
    if (!poles.length) return;
    const N = poles.length;
    const poleG = new THREE.CylinderGeometry(0.07, 0.09, 3.6, 8); poleG.translate(0, 1.8, 0);
    const boxG = new THREE.BoxGeometry(0.34, 0.95, 0.26); boxG.translate(0, 3.25, 0);
    const lensG = new THREE.CircleGeometry(0.1, 14);
    const dark = new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.6, metalness: 0.3 });
    const poleM = new THREE.InstancedMesh(poleG, dark, N), boxM = new THREE.InstancedMesh(boxG, dark, N);
    this.lens = [0, 1, 2].map(() => new THREE.InstancedMesh(lensG, new THREE.MeshBasicMaterial({ color: 0xffffff }), N));
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3();
    poles.forEach((p, i) => {
      q.setFromAxisAngle(up, p.h);
      m.compose(v.set(p.x, p.y, p.z), q, one);
      poleM.setMatrixAt(i, m); boxM.setMatrixAt(i, m);
      for (let k = 0; k < 3; k++) {
        const lp = new THREE.Vector3(0, 3.55 - k * 0.3, 0.135).applyQuaternion(q).add(v.set(p.x, p.y, p.z));
        this.lens[k].setMatrixAt(i, new THREE.Matrix4().compose(lp, q, one));
      }
      W.addEdge(p.x - 0.15, p.z - 0.15, p.x + 0.15, p.z + 0.15);
      W.addEdge(p.x - 0.15, p.z + 0.15, p.x + 0.15, p.z - 0.15);
    });
    poleM.castShadow = true;
    this.group.add(poleM, boxM, ...this.lens);
    this.setLights(0);
  }

  // cykl: zielone 10 s, żółte 2 s, czerwone 12 s (kierunki poprzeczne na zmianę)
  setLights(t) {
    if (!this.poles || !this.poles.length) return;
    const on = [new THREE.Color(0xff2a1a), new THREE.Color(0xffc21a), new THREE.Color(0x2aff5a)];
    const off = [new THREE.Color(0x3a0d0a), new THREE.Color(0x3a2e08), new THREE.Color(0x0a3014)];
    this.poles.forEach((p, i) => {
      const c = (t + p.phase * 12) % 24;
      const state = c < 10 ? 2 : c < 12 ? 1 : 0;
      for (let k = 0; k < 3; k++) this.lens[k].setColorAt(i, k === state ? on[k] : off[k]);
    });
    for (const l of this.lens) l.instanceColor.needsUpdate = true;
  }

  update(dt, px, pz) {
    if (px !== undefined && this.chunks) for (const c of this.chunks) c.mesh.visible = Math.hypot(c.cx - px, c.cz - pz) < 380;
    const prev = Math.floor(this.t);
    this.t += dt;
    if (Math.floor(this.t) !== prev) this.setLights(this.t);
  }
}
