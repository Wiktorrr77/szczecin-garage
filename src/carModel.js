import * as THREE from 'three';
import { CARS, NEONS } from './cars.js';

// Profile boczne nadwozia (x: -0.5 tył .. 0.5 przód, y: ułamek wysokości)
const PROFILES = {
  liftback: {
    body: [[-.5, .2], [-.5, .56], [-.47, .6], [.27, .58], [.47, .53], [.5, .48], [.5, .2]],
    cabin: [[-.46, .6], [-.3, 1], [.06, 1], [.27, .58]],
    deck: -.47, deckY: .6, hood: [.3, .55], trunkLen: .04,
  },
  hatch: {
    body: [[-.5, .2], [-.5, .6], [-.47, .63], [.22, .62], [.46, .55], [.5, .48], [.5, .2]],
    cabin: [[-.48, .62], [-.43, 1], [.02, 1], [.24, .61]],
    deck: -.47, deckY: .9, hood: [.35, .58], trunkLen: .02,
  },
  sedan: {
    body: [[-.5, .2], [-.5, .58], [-.46, .62], [-.28, .63], [.26, .63], [.47, .56], [.5, .5], [.5, .2]],
    cabin: [[-.3, .62], [-.13, 1], [.1, 1], [.28, .62]],
    deck: -.42, deckY: .63, hood: [.38, .6], trunkLen: .2,
  },
  coupe: {
    body: [[-.5, .2], [-.5, .58], [-.46, .63], [-.27, .64], [.25, .63], [.47, .56], [.5, .5], [.5, .2]],
    cabin: [[-.29, .63], [-.1, .98], [.07, .98], [.27, .63]],
    deck: -.42, deckY: .64, hood: [.38, .6], trunkLen: .2,
  },
  muscle: {
    body: [[-.5, .22], [-.5, .6], [-.46, .65], [-.33, .66], [.2, .64], [.48, .6], [.5, .52], [.5, .22]],
    cabin: [[-.35, .65], [-.17, .97], [.0, .97], [.2, .64]],
    deck: -.44, deckY: .66, hood: [.34, .63], trunkLen: .14,
  },
};

const tireMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.7 });
const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffee, emissive: 0xfff4c0, emissiveIntensity: 0.6 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xaa0000, emissive: 0xff1010, emissiveIntensity: 0.4 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.2 });

function shapeFrom(pts, L, H) {
  // zagęszczenie konturu, żeby wgniecenia miały gdzie się odkształcać
  const s = new THREE.Shape();
  const P = pts.map(([x, y]) => [x * L, y * H]);
  s.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i <= P.length; i++) {
    const a = P[i - 1], b = P[i % P.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.22));
    for (let k = 1; k <= n; k++) if (i < P.length || k < n) s.lineTo(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
  }
  return s;
}
function extrude(pts, L, H, width, bevel = 0.05) {
  const g = new THREE.ExtrudeGeometry(shapeFrom(pts, L, H), {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 7,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g;
}

function paintMaterial(car) {
  const finish = car.finish || 'gloss';
  const p = {
    gloss: { metalness: 0.15, roughness: 0.25 },
    metal: { metalness: 0.65, roughness: 0.3 },
    matte: { metalness: 0.0, roughness: 0.85 },
    chrome: { metalness: 1.0, roughness: 0.08 },
  }[finish];
  return new THREE.MeshStandardMaterial({ color: car.paint, ...p, envMapIntensity: 1 });
}

function decalTexture(car, side) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 128;
  const g = cv.getContext('2d');
  const col = car.decalColor;
  g.clearRect(0, 0, 512, 128);
  switch (car.decal) {
    case 'number': {
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(256, 64, 54, 0, Math.PI * 2); g.fill();
      g.lineWidth = 6; g.strokeStyle = col; g.stroke();
      g.fillStyle = '#111'; g.font = 'bold 70px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(car.number), 256, 68);
      break;
    }
    case 'flames': {
      g.fillStyle = col;
      for (let i = 0; i < 7; i++) {
        const y = 30 + i * 11;
        g.beginPath(); g.moveTo(side > 0 ? 512 : 0, y);
        const dir = side > 0 ? -1 : 1, x0 = side > 0 ? 512 : 0;
        const len = 200 + Math.sin(i * 1.7) * 90;
        g.quadraticCurveTo(x0 + dir * len * 0.6, y - 28, x0 + dir * len, y - 8 + (i % 2) * 14);
        g.quadraticCurveTo(x0 + dir * len * 0.5, y + 10, x0, y + 12);
        g.fill();
      }
      g.globalCompositeOperation = 'source-atop';
      const gr = g.createLinearGradient(side > 0 ? 512 : 0, 0, side > 0 ? 200 : 312, 0);
      gr.addColorStop(0, '#ffe14a'); gr.addColorStop(1, col);
      g.fillStyle = gr; g.fillRect(0, 0, 512, 128);
      break;
    }
    case 'pl': {
      g.fillStyle = '#ffffff'; g.fillRect(0, 40, 512, 22);
      g.fillStyle = '#dc143c'; g.fillRect(0, 62, 512, 22);
      break;
    }
    case 'checker': {
      for (let x = 0; x < 512; x += 24) for (let y = 40; y < 90; y += 24) {
        g.fillStyle = ((x + y) / 24) % 2 ? col : '#111'; g.fillRect(x, y, 24, 24);
      }
      break;
    }
    case 'text': {
      g.fillStyle = col; g.font = 'bold italic 64px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText((car.decalText || '').slice(0, 14).toUpperCase(), 256, 68);
      break;
    }
    case 'stripes': {
      g.fillStyle = col; g.fillRect(0, 96, 512, 10);
      break;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function buildRim(style, r, color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.3 });
  const rr = r * 0.68;
  const face = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.04, 18), style === 'steel' ? new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.6 }) : darkMat);
  face.rotation.z = Math.PI / 2;
  g.add(face);
  const spoke = (n, w, len) => {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, w, len), mat);
      s.rotation.x = (i / n) * Math.PI * 2;
      s.position.x = 0.025;
      g.add(s);
    }
  };
  const ring = (inner, outer) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 20), mat);
    m.rotation.y = Math.PI / 2; m.position.x = 0.03; g.add(m);
  };
  switch (style) {
    case 'steel': {
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.35, rr * 0.35, 0.06, 10), chromeMat);
      hub.rotation.z = Math.PI / 2; g.add(hub);
      break;
    }
    case 'five': spoke(5, rr * 0.22, rr * 2); ring(rr * 0.85, rr); break;
    case 'multi': spoke(10, rr * 0.08, rr * 2); ring(rr * 0.88, rr); break;
    case 'dish': ring(rr * 0.55, rr); spoke(6, rr * 0.1, rr * 1.1); break;
    case 'turbine': {
      for (let i = 0; i < 12; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, rr * 0.18, rr * 0.9), mat);
        b.rotation.x = (i / 12) * Math.PI * 2; b.rotation.y = 0.5;
        b.position.set(0.025, Math.cos((i / 12) * Math.PI * 2) * rr * 0.5, Math.sin((i / 12) * Math.PI * 2) * rr * 0.5);
        g.add(b);
      }
      ring(rr * 0.9, rr);
      break;
    }
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.15, rr * 0.15, 0.08, 8), chromeMat);
  cap.rotation.z = Math.PI / 2; g.add(cap);
  return g;
}

// Buduje model auta. Przód = +z. Zwraca Group z userData {wheels, frontPivots, body}
export function buildCar(car) {
  const spec = CARS[car.model];
  const prof = PROFILES[spec.body];
  const L = spec.len, W = spec.wid, H = spec.hgt;
  const drop = (car.tuning ? car.tuning.susp * 0.025 : 0) + (car.drop || 0);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = -drop;
  root.add(body);
  const inner = new THREE.Group();
  inner.rotation.y = -Math.PI / 2; // +x profilu -> +z świata
  body.add(inner);

  const paint = paintMaterial(car);
  const lower = new THREE.Mesh(extrude(prof.body, L, H, W, 0.06), paint);
  lower.castShadow = true;
  inner.add(lower);

  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL(0.6, 0.25, 0.3 * (1 - car.tint * 0.85)),
    metalness: 0.7, roughness: 0.08, transparent: true, opacity: 0.7 + car.tint * 0.3,
  });
  const cab = new THREE.Mesh(extrude(prof.cabin, L, H, W * 0.84, 0.05), glass);
  cab.castShadow = true;
  inner.add(cab);
  // dach w kolorze nadwozia
  const c = prof.cabin;
  const roofPts = [[c[1][0] + 0.01, H * c[1][1] - 0.02], [c[2][0] - 0.01, H * c[2][1] - 0.02]];
  const roof = new THREE.Mesh(new THREE.BoxGeometry((roofPts[1][0] - roofPts[0][0]) * L, 0.06, W * 0.8), paint);
  roof.position.set((roofPts[0][0] + roofPts[1][0]) / 2 * L, H * c[1][1] + 0.0, 0);
  inner.add(roof);
  // słupki
  for (const z of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.08, (c[1][1] - c[0][1]) * H, 0.05), paint);
    pillar.position.set(((c[0][0] + c[1][0]) / 2) * L, ((c[0][1] + c[1][1]) / 2) * H, z * W * 0.42);
    pillar.rotation.z = -Math.atan2((c[1][0] - c[0][0]) * L, (c[1][1] - c[0][1]) * H);
    inner.add(pillar);
  }
  if (spec.scoop) {
    const sc = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.5), darkMat);
    sc.position.set(prof.hood[0] * L, prof.hood[1] * H + 0.06, 0);
    inner.add(sc);
  }
  // światła
  for (const z of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.34), lightMat);
    hl.position.set(L * 0.5 + 0.06, H * 0.42, z * W * 0.33);
    hl.userData.part = 'hl';
    inner.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.36), tailMat);
    tl.position.set(-L * 0.5 - 0.06, H * 0.48, z * W * 0.33);
    tl.userData.part = 'tl';
    inner.add(tl);
  }
  // grill, zderzaki
  const grill = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, W * 0.4), darkMat);
  grill.position.set(L * 0.5 + 0.06, H * 0.36, 0); inner.add(grill);
  for (const s of [-1, 1]) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, W * 0.96), darkMat);
    bump.position.set(s * (L * 0.5 + 0.07), H * 0.24, 0); bump.userData.part = s > 0 ? 'bumpF' : 'bumpR'; inner.add(bump);
  }
  // wydech
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 8), chromeMat);
  ex.rotation.z = Math.PI / 2; ex.position.set(-L * 0.5 - 0.12, H * 0.2, W * 0.3); inner.add(ex);

  // spoiler
  const spoilerStart = inner.children.length;
  const deckX = prof.deck * L, deckY = prof.deckY * H;
  if (car.spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, W * 0.85), paint);
    lip.position.set(deckX - 0.02, deckY + 0.03, 0); lip.rotation.z = 0.2; inner.add(lip);
  } else if (car.spoiler === 'wing' || car.spoiler === 'gt') {
    const gt = car.spoiler === 'gt';
    const hgt = gt ? 0.32 : 0.18;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(gt ? 0.32 : 0.24, 0.04, W * (gt ? 0.98 : 0.86)), gt ? darkMat : paint);
    plank.position.set(deckX + 0.03, deckY + hgt, 0); plank.rotation.z = 0.12; inner.add(plank);
    for (const z of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, hgt, 0.04), darkMat);
      post.position.set(deckX + 0.05, deckY + hgt / 2, z * W * 0.3); inner.add(post);
      if (gt) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.02), darkMat);
        ep.position.set(deckX + 0.03, deckY + hgt + 0.02, z * W * 0.49); inner.add(ep);
      }
    }
  }

  for (let i = spoilerStart; i < inner.children.length; i++) inner.children[i].userData.part = 'spoiler';
  // naklejki
  if (car.decal && car.decal !== 'none') {
    if (car.decal === 'stripes') {
      const smat = new THREE.MeshStandardMaterial({ color: car.decalColor, roughness: 0.4 });
      const segs = [];
      const b = prof.body;
      // maska
      segs.push([prof.hood[0] - 0.06, 0.5, prof.hood[1] + 0.005, 0.24]);
      segs.push([(c[1][0] + c[2][0]) / 2, c[2][0] - c[1][0], c[1][1] + 0.03, 0]);
      if (prof.trunkLen > 0.05) segs.push([prof.deck + 0.08, prof.trunkLen, prof.deckY + 0.005, 0]);
      for (const [x, len, y] of segs) for (const z of [-0.12, 0.12]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(len * L * (x > 0.25 ? 0.4 : 1), 0.012, 0.16), smat);
        s.position.set(x * L, y * H, z * W * 0.9); inner.add(s);
      }
      void b;
    }
    for (const side of [-1, 1]) {
      const tex = decalTexture(car, side);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.66, L * 0.165), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.position.set(-L * 0.03, H * 0.43, side * (W / 2 + 0.012));
      if (side < 0) m.rotation.y = Math.PI;
      inner.add(m);
    }
  }

  // neon
  const neon = NEONS.find(n => n.id === car.neon);
  if (neon && neon.color) {
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.3, L * 1.05), new THREE.MeshBasicMaterial({ color: neon.color, transparent: true, opacity: 0.55, depthWrite: false }));
    nm.rotation.x = -Math.PI / 2; nm.position.y = 0.03 + drop; root.add(nm);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.03, L * 0.85), new THREE.MeshBasicMaterial({ color: neon.color }));
    glow.position.y = H * 0.19; body.add(glow);
  }

  // koła
  const r = spec.wheelR;
  const wb = L * 0.62;
  const wheels = [], pivots = [];
  for (const [zs, front] of [[1, true], [-1, false]]) for (const xs of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(xs * (W / 2 - 0.12), r, zs * wb / 2);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.24, 18), tireMat);
    tire.rotation.z = Math.PI / 2; tire.castShadow = true;
    spin.add(tire);
    const rim = buildRim(car.rim, r, car.rimColor);
    rim.position.x = xs * 0.1;
    if (xs < 0) rim.rotation.y = Math.PI;
    spin.add(rim);
    pivot.add(spin);
    root.add(pivot);
    wheels.push(spin);
    if (front) pivots.push(pivot);
  }
  // wnęki kół (ciemne)
  root.userData = { wheels, pivots, body, wheelR: r, wheelBase: wb, len: L, wid: W };
  applyDamage(root, car);
  return root;
}

export function disposeCar(obj) {
  obj.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material.map) o.material.map.dispose();
    if (o.material && ![tireMat, darkMat, lightMat, tailMat, chromeMat].includes(o.material)) o.material.dispose();
  });
}

// Uproszczony model (jedna siatka, kolory wierzchołków) dla ruchu ulicznego - mało wywołań rysowania
export function buildSimpleCarGeometry(car) {
  const root = buildCar({ ...car, decal: 'none', neon: 'none' });
  root.updateMatrixWorld(true);
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  const nm = new THREE.Matrix3();
  root.traverse(o => {
    if (!o.isMesh) return;
    const mat = o.material;
    if (mat.map) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    c.copy(mat.color);
    if (mat.transparent) c.setRGB(0.08, 0.1, 0.13);
    if (mat.emissive && mat.emissiveIntensity > 0.3) c.lerp(mat.emissive, 0.6);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  });
  disposeCar(root);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

// Uszkodzenia: wgniecenia w siatce + odpadające/zbite części
export function applyDamage(root, car) {
  const dmg = car.damage, dents = car.dents;
  if (!dmg && !(dents && dents.length)) return;
  root.updateMatrixWorld(true);
  const body = root.userData.body;
  const v = new THREE.Vector3(), inv = new THREE.Matrix4();
  if (dents && dents.length) {
    body.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.position) return;
      const pos = o.geometry.attributes.position;
      inv.copy(o.matrixWorld).invert();
      let changed = false;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        let moved = false;
        for (const [dx, dy, dz, nx, nz, depth] of dents) {
          const d = Math.hypot(v.x - dx, (v.y - dy) * 0.8, v.z - dz);
          const R = 0.75;
          if (d >= R) continue;
          const f = depth * Math.pow(1 - d / R, 1.5);
          const jitter = 0.7 + 0.6 * Math.abs(Math.sin(i * 12.9898 + dx * 78.2));
          v.x -= nx * f * jitter; v.z -= nz * f * jitter; v.y -= f * 0.25;
          moved = true;
        }
        if (moved) { v.applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z); changed = true; }
      }
      if (changed) { pos.needsUpdate = true; o.geometry.computeVertexNormals(); }
    });
  }
  if (dmg) {
    body.traverse(o => {
      const part = o.userData.part;
      if (!part) return;
      if (part === 'hl' && dmg.front >= 45) o.visible = false;
      if (part === 'tl' && dmg.rear >= 45) o.visible = false;
      if (part === 'bumpF' && dmg.front >= 65) { o.rotation.z = 0.35; o.position.y -= 0.12; }
      if (part === 'bumpR' && dmg.rear >= 65) { o.rotation.z = -0.3; o.position.y -= 0.1; }
      if (part === 'spoiler' && dmg.rear >= 85) o.visible = false;
    });
  }
}
