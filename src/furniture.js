// Mała architektura z OpenStreetMap: przystanki autobusowe i tramwajowe, ławki, kosze,
// znaki STOP / ustąp pierwszeństwa oraz pasy dla pieszych w miejscach przejść z OSM.
import * as THREE from 'three';
import { mergeGeoms } from './props.js';

const ROAD_W = {
  motorway: 16, trunk: 15, primary: 14, secondary: 12, tertiary: 10, trunk_link: 8, primary_link: 8,
  secondary_link: 8, tertiary_link: 7, motorway_link: 8, residential: 8, unclassified: 7,
  living_street: 6, service: 5, pedestrian: 6,
};
const CAR_ROAD = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|service)(_link)?$/;

function signTexture(kind) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  if (kind === 'bus' || kind === 'tram') { // D-15 / D-16
    g.fillStyle = '#1b4fa0'; g.fillRect(4, 4, 120, 120);
    g.fillStyle = '#fff'; g.fillRect(16, 16, 96, 96);
    g.fillStyle = '#111';
    if (kind === 'bus') {
      g.fillRect(30, 40, 68, 40); g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(34 + i * 16, 46, 12, 14);
      g.fillStyle = '#111'; g.beginPath(); g.arc(44, 84, 7, 0, 7); g.arc(84, 84, 7, 0, 7); g.fill();
    } else {
      g.fillRect(26, 44, 76, 36); g.fillRect(62, 24, 4, 20); g.fillRect(50, 24, 28, 3);
      g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillRect(30 + i * 18, 50, 13, 13);
      g.fillStyle = '#111'; g.fillRect(24, 88, 80, 4);
    }
    g.font = 'bold 14px Arial'; g.textAlign = 'center'; g.fillText(kind === 'bus' ? 'PRZYSTANEK' : 'TRAMWAJ', 64, 108);
  } else if (kind === 'stop') { // B-20
    g.fillStyle = '#fff'; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; g.lineTo(64 + Math.cos(a) * 62, 64 + Math.sin(a) * 62); } g.fill();
    g.fillStyle = '#c8102e'; g.beginPath();
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * Math.PI * 2; g.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); } g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STOP', 64, 66);
  } else if (kind === 'giveway') { // A-7
    const tri = (r, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(64 - r, 12 + (60 - r) * 0.6); g.lineTo(64 + r, 12 + (60 - r) * 0.6); g.lineTo(64, 12 + (60 - r) * 0.6 + r * 1.73); g.closePath(); g.fill(); };
    tri(58, '#c8102e'); tri(44, '#ffd400');
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Furniture {
  constructor(world, scene) {
    this.world = world;
    const pts = (world.data.points || []);
    if (!pts.length) return;
    const T = world.terrain;
    // siatka odcinków dróg do szukania najbliższej jezdni
    const cell = 25, grid = new Map();
    for (const [t, , , p] of world.data.roads) {
      if (!CAR_ROAD.test(t)) continue;
      const w = (ROAD_W[t] || 6) / 2;
      for (let i = 0; i < p.length - 2; i += 2) {
        const s = [p[i], p[i + 1], p[i + 2], p[i + 3], w];
        const i0 = Math.floor(Math.min(s[0], s[2]) / cell), i1 = Math.floor(Math.max(s[0], s[2]) / cell);
        const j0 = Math.floor(Math.min(s[1], s[3]) / cell), j1 = Math.floor(Math.max(s[1], s[3]) / cell);
        for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) { const k = a * 100000 + b; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(s); }
      }
    }
    const nearest = (x, z) => {
      let best = null;
      const ci = Math.floor(x / cell), cj = Math.floor(z / cell);
      for (let a = ci - 1; a <= ci + 1; a++) for (let b = cj - 1; b <= cj + 1; b++) for (const s of grid.get(a * 100000 + b) || []) {
        const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz || 1;
        const f = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / l2));
        const px = s[0] + dx * f, pz = s[1] + dz * f, d = Math.hypot(x - px, z - pz);
        if (!best || d < best.d) { const l = Math.sqrt(l2); best = { d, px, pz, ux: dx / l, uz: dz / l, w: s[4] }; }
      }
      if (best) { best.nx = -best.uz; best.nz = best.ux; const side = (x - best.px) * best.nx + (z - best.pz) * best.nz; best.side = Math.abs(side) < 0.3 ? 1 : Math.sign(side); }
      return best;
    };
    const B = new Map(); // klucz materiału -> lista geometrii
    const put = (key, geo) => { let l = B.get(key); if (!l) B.set(key, l = []); l.push(geo.index ? geo.toNonIndexed() : geo); };
    // obiekt w układzie lokalnym: x wzdłuż drogi, z w stronę jezdni
    const place = (key, geo, lx, ly, lz, frame) => {
      geo.translate(lx, ly, lz);
      geo.rotateY(frame.rot);
      geo.translate(frame.x, frame.y, frame.z);
      put(key, geo);
    };
    const box = (key, w, h, d, lx, ly, lz, fr) => place(key, new THREE.BoxGeometry(w, h, d), lx, ly, lz, fr);
    const cyl = (key, r, h, lx, ly, lz, fr, seg = 8) => place(key, new THREE.CylinderGeometry(r, r, h, seg), lx, ly, lz, fr);
    const plane = (key, w, h, lx, ly, lz, fr, ry = 0) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); place(key, g, lx, ly, lz, fr); };
    // ramka: pozycja + obrót tak, by lokalne +x szło wzdłuż drogi, a +z w stronę jezdni
    const frameAt = (x, z, ux, uz, towardX, towardZ, lift = 0.13) => {
      // lokalne x -> (ux,uz); lokalne z -> (towardX,towardZ)
      const rot = Math.atan2(-uz, ux);
      const zx = Math.sin(rot), zz = Math.cos(rot); // lokalne +z po obrocie
      const flip = zx * towardX + zz * towardZ < 0;
      return { x, z, y: T.at(x, z) + lift, rot: flip ? rot + Math.PI : rot };
    };
    const zebraP = [];
    const stops = [];
    const benchAt = (fr, lx, lz) => {
      for (let k = 0; k < 4; k++) box('wood', 1.7, 0.04, 0.09, lx, 0.45, lz - 0.15 + k * 0.1, fr);
      for (let k = 0; k < 3; k++) box('wood', 1.7, 0.09, 0.035, lx, 0.62 + k * 0.12, lz - 0.24, fr);
      for (const sx of [-0.7, 0.7]) { box('metal', 0.05, 0.45, 0.42, lx + sx, 0.22, lz, fr); box('metal', 0.05, 0.4, 0.05, lx + sx, 0.65, lz - 0.24, fr); }
    };
    for (const [type, x, z, name, shelter] of pts) {
      if (!world.surface || x < -1470 || x > 1410 || z < -1820 || z > 1860) continue;
      if (type === 'bus' || type === 'tram') {
        if (stops.some(s => s.type === type && Math.hypot(s.x - x, s.z - z) < 18)) continue;
        const n = nearest(x, z);
        if (!n || n.d > 25) continue;
        stops.push({ type, x, z });
        const off = n.w + 2.2; // za krawężnikiem, na chodniku
        const cx = n.px + n.nx * n.side * off, cz = n.pz + n.nz * n.side * off;
        if (world.isWater && world.isWater(cx, cz)) continue;
        const fr = frameAt(cx, cz, n.ux, n.uz, -n.nx * n.side, -n.nz * n.side);
        // wiata: tylna szyba, boczne szyby, dach, słupki, ławka
        box('glass', 4, 2.1, 0.03, 0, 1.25, -0.7, fr);
        for (const sx of [-2, 2]) { box('glass', 0.03, 2.1, 1.3, sx, 1.25, -0.05, fr); box('metal', 0.07, 2.4, 0.07, sx, 1.2, -0.7, fr); box('metal', 0.07, 2.4, 0.07, sx, 1.2, 0.6, fr); }
        box('metal', 4.3, 0.12, 1.75, 0, 2.45, -0.05, fr);
        box('glassTop', 4.1, 0.03, 1.6, 0, 2.52, -0.05, fr);
        box('ad', 1.2, 1.8, 0.05, -1.35, 1.3, -0.66, fr);
        benchAt(fr, 0.4, -0.35);
        // znak przystanku przy krawężniku
        cyl('metal', 0.035, 2.9, 2.8, 1.45, 1.6, fr);
        plane(type === 'bus' ? 'busSign' : 'tramSign', 0.6, 0.6, 2.8, 2.6, 1.64, fr, Math.PI / 2);
        plane('signBack', 0.6, 0.6, 2.8, 2.6, 1.62, fr, -Math.PI / 2);
        // kolizja tylnej ściany wiaty
        const c = Math.cos(fr.rot), s = Math.sin(fr.rot);
        const L = (lx, lz) => [fr.x + lx * c + lz * s, fr.z - lx * s + lz * c];
        const a = L(-2, -0.7), b = L(2, -0.7), d = L(-2, 0.6), e = L(2, 0.6);
        world.addEdge(a[0], a[1], b[0], b[1]); world.addEdge(a[0], a[1], d[0], d[1]); world.addEdge(b[0], b[1], e[0], e[1]);
      } else if (type === 'bench') {
        const n = nearest(x, z);
        const near = n && n.d < n.w + 8 && n.d > n.w + 0.5;
        const fr = near ? frameAt(x, z, n.ux, n.uz, -n.nx * n.side, -n.nz * n.side, 0.05) : { x, z, y: T.at(x, z) + 0.05, rot: (x * 7 + z * 3) % 6.28 };
        if (near) fr.rot += Math.PI; // siedzisko przodem do ulicy
        benchAt(fr, 0, 0);
      } else if (type === 'bin') {
        cyl('bin', 0.22, 0.8, 0, 0.4, 0, { x, z, y: T.at(x, z) + 0.1, rot: 0 }, 10);
      } else if (type === 'stop' || type === 'giveway') {
        const n = nearest(x, z);
        if (!n || n.d > 20) continue;
        const off = n.w + 0.6;
        const sx = n.px + n.nx * n.side * off, sz = n.pz + n.nz * n.side * off;
        const fr = frameAt(sx, sz, n.ux, n.uz, -n.nx * n.side, -n.nz * n.side);
        cyl('metal', 0.035, 2.4, 0, 1.2, 0, fr);
        plane(type, 0.7, 0.7, 0, 2.2, 0.04, fr, Math.PI / 2);
        plane('signBack', 0.7, 0.7, 0, 2.2, 0.02, fr, -Math.PI / 2);
      } else if (type === 'crossing') {
        const n = nearest(x, z);
        if (!n || n.d > n.w + 1) continue;
        for (let o = -n.w + 0.6; o <= n.w - 0.5; o += 1.0) {
          const mx = n.px + n.nx * o, mz = n.pz + n.nz * o, y = T.at(mx, mz) + 0.078;
          const ax = mx - n.ux * 1.6, az = mz - n.uz * 1.6, bx = mx + n.ux * 1.6, bz = mz + n.uz * 1.6;
          const hx = n.nx * 0.25, hz = n.nz * 0.25;
          zebraP.push(ax + hx, y, az + hz, ax - hx, y, az - hz, bx + hx, y, bz + hz, ax - hx, y, az - hz, bx - hx, y, bz - hz, bx + hx, y, bz + hz);
        }
      }
    }
    this.crossings = zebraP.length > 0;
    const mats = {
      metal: new THREE.MeshStandardMaterial({ color: 0x3b3f44, metalness: 0.6, roughness: 0.45 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 }),
      glass: new THREE.MeshStandardMaterial({ color: 0xb8cfdc, metalness: 0.2, roughness: 0.05, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false }),
      glassTop: new THREE.MeshStandardMaterial({ color: 0x8aa0ae, transparent: true, opacity: 0.5, depthWrite: false }),
      ad: new THREE.MeshStandardMaterial({ color: 0xf2f2f2, emissive: 0xdfe8ff, emissiveIntensity: 0.25, roughness: 0.3 }),
      bin: new THREE.MeshStandardMaterial({ color: 0x2f4a33, roughness: 0.6, metalness: 0.3 }),
      signBack: new THREE.MeshStandardMaterial({ color: 0x9a9da0, metalness: 0.5, roughness: 0.5 }),
    };
    for (const k of ['busSign', 'tramSign', 'stop', 'giveway']) mats[k] = new THREE.MeshStandardMaterial({ map: signTexture(k === 'busSign' ? 'bus' : k === 'tramSign' ? 'tram' : k), transparent: false, alphaTest: 0.5, roughness: 0.4 });
    this.group = new THREE.Group();
    for (const [k, list] of B) {
      const m = new THREE.Mesh(mergeGeoms(list), mats[k]);
      m.castShadow = !/glass|sign|stop|give/i.test(k);
      m.receiveShadow = true;
      this.group.add(m);
    }
    if (zebraP.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(zebraP, 3)); g.computeVertexNormals();
      const zm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xeeeee8, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      zm.receiveShadow = true;
      this.group.add(zm);
    }
    scene.add(this.group);
    console.log('mała architektura', stops.length, 'przystanków', B.size, 'materiałów');
  }
}
