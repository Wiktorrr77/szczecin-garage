import * as THREE from 'three';
import { CARS, NEONS } from './cars.js';

// Sylwetki aut. x: -0.5 tył .. 0.5 przód (ułamek długości), y: ułamek wysokości.
// top: linia górna dolnej bryły (od tyłu do przodu), cabin: kabina [tył-dół, tył-góra, przód-góra, przód-dół]
const PROFILES = {
  liftback: { // FSO Polonez: kanciasty, długa szyba tylna
    top: [[-.5, .54], [-.485, .6], [.29, .6], [.47, .56], [.5, .52]], yb: [.2, .22],
    cabin: [[-.47, .6], [-.24, .975], [.07, .985], [.29, .6]],
    deck: -.45, deckY: .62, hood: [.38, .6], trunkLen: .02,
    grille: 'wide', lights: 'rect',
  },
  hatch: { // VW Golf: krótki tył, pionowa klapa
    top: [[-.5, .58], [-.485, .66], [.21, .655], [.46, .58], [.5, .5]], yb: [.21, .2],
    cabin: [[-.475, .655], [-.37, .965], [.02, .99], [.23, .655]],
    deck: -.46, deckY: .93, hood: [.34, .62], trunkLen: .02,
    grille: 'slim', lights: 'wide',
  },
  sedan: { // Subaru Impreza: sedan z wlotem na masce
    top: [[-.5, .55], [-.475, .645], [-.27, .66], [.27, .645], [.47, .575], [.5, .5]], yb: [.21, .2],
    cabin: [[-.28, .66], [-.125, .985], [.1, .985], [.28, .645]],
    deck: -.42, deckY: .66, hood: [.38, .61], trunkLen: .2,
    grille: 'hex', lights: 'swept',
  },
  coupe: { // BMW E46 coupe
    top: [[-.5, .55], [-.475, .64], [-.27, .655], [.27, .635], [.47, .57], [.5, .5]], yb: [.2, .19],
    cabin: [[-.29, .655], [-.085, .97], [.08, .97], [.29, .635]],
    deck: -.42, deckY: .655, hood: [.38, .6], trunkLen: .2,
    grille: 'kidney', lights: 'swept',
  },
  muscle: { // Ford Mustang: długa maska, fastback
    top: [[-.5, .58], [-.475, .665], [-.36, .675], [.22, .655], [.47, .625], [.5, .56]], yb: [.22, .21],
    cabin: [[-.37, .675], [-.15, .97], [.02, .97], [.22, .655]],
    deck: -.44, deckY: .675, hood: [.34, .64], trunkLen: .14,
    grille: 'muscle', lights: 'round',
  },
};

const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.85 });
const darkMat = new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.6 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0x202224, roughness: 0.45, metalness: 0.2 });
const lightMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 0.7, roughness: 0.1 });
const tailMat = new THREE.MeshStandardMaterial({ color: 0xb00000, emissive: 0xff1010, emissiveIntensity: 0.45, roughness: 0.2 });
const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, metalness: 1, roughness: 0.15 });
const linerMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 1, side: THREE.DoubleSide });
const discMat = new THREE.MeshStandardMaterial({ color: 0x8a8d90, metalness: 0.8, roughness: 0.35 });
const caliperMat = new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.4 });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clamp01 = v => clamp(v, 0, 1);
let LOD = false; // uproszczona siatka dla ruchu ulicznego / parkujących
const SHARED = [tireMat, darkMat, trimMat, lightMat, tailMat, chromeMat, linerMat, discMat, caliperMat];

// zagęszczony kształt z punktów w metrach (wgniecenia potrzebują wierzchołków)
function shapeFromAbs(P, step = 0.2) {
  const s = new THREE.Shape();
  s.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i <= P.length; i++) {
    const a = P[i - 1], b = P[i % P.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 1; k <= n; k++) if (i < P.length || k < n) s.lineTo(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
  }
  return s;
}
function extrudeShape(shape, width, bevel, steps = 7) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, steps, curveSegments: 6,
  });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  return g;
}
// zgodność wsteczna (używane przez stare wywołania)
function extrude(pts, L, H, width, bevel = 0.05) {
  return extrudeShape(shapeFromAbs(pts.map(([x, y]) => [x * L, y * H])), width, bevel);
}

function plateTexture(car) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 56;
  const g = cv.getContext('2d');
  g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 256, 56);
  g.fillStyle = '#1d3fbf'; g.fillRect(0, 0, 30, 56);
  g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.textAlign = 'center'; g.fillText('PL', 15, 48);
  g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 253, 53);
  g.fillStyle = '#111'; g.font = 'bold 38px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const id = String(car.number ?? 7).padStart(2, '0');
  const letters = 'ACEFGHKLMNPRSTUVWXY';
  const code = letters[(car.id || 'a').charCodeAt(car.id ? car.id.length - 1 : 0) % letters.length];
  g.fillText(`ZS ${id}${code}${(id.charCodeAt(1) % 9) + 1}`, 143, 30);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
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


// ---------- koła ----------
function buildRim(style, r, color) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, metalness: style === 'steel' ? 0.3 : 0.85, roughness: style === 'steel' ? 0.55 : 0.25 });
  const rr = r * 0.7;
  const disc = (rad, th, m, x = 0) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, th, LOD ? 10 : 24), m); c.rotation.z = Math.PI / 2; c.position.x = x; g.add(c); return c; };
  const ring = (inner, outer, x = 0.022) => { const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, LOD ? 10 : 28), mat); m.rotation.y = Math.PI / 2; m.position.x = x; g.add(m); };
  const spokes = (n, w, len, x = 0.012, twist = 0) => {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.025, w, len), mat);
      const a = (i / n) * Math.PI * 2;
      s.rotation.x = a; s.rotation.y = twist;
      s.position.set(x, -Math.sin(a) * (len / 2 + rr * 0.12), Math.cos(a) * (len / 2 + rr * 0.12));
      g.add(s);
    }
  };
  // barrel (wnętrze felgi)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.16, LOD ? 10 : 24, 1, true), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }));
  barrel.rotation.z = Math.PI / 2; barrel.position.x = -0.07; g.add(barrel);
  switch (style) {
    case 'steel': {
      disc(rr, 0.02, mat, 0);
      if (!LOD) for (let i = 0; i < 8; i++) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 8), darkMat); h.rotation.z = Math.PI / 2; const a = i / 8 * Math.PI * 2; h.position.set(0.006, Math.sin(a) * rr * 0.62, Math.cos(a) * rr * 0.62); g.add(h); }
      disc(rr * 0.38, 0.05, chromeMat, 0.015);
      break;
    }
    case 'five': ring(rr * 0.86, rr); spokes(5, rr * 0.24, rr * 0.8); break;
    case 'multi': ring(rr * 0.9, rr); spokes(12, rr * 0.07, rr * 0.82, 0.012, 0); break;
    case 'dish': {
      ring(rr * 0.62, rr, 0.03);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.018, LOD ? 3 : 6, LOD ? 10 : 28), chromeMat); lip.rotation.y = Math.PI / 2; lip.position.x = 0.03; g.add(lip);
      spokes(6, rr * 0.1, rr * 0.55, 0.0);
      break;
    }
    case 'turbine': {
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.02, rr * 0.2, rr * 0.85), mat);
        b.rotation.x = a + 0.35;
        b.position.set(0.012, -Math.sin(a) * rr * 0.5, Math.cos(a) * rr * 0.5);
        g.add(b);
      }
      ring(rr * 0.9, rr);
      break;
    }
  }
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.17, rr * 0.17, 0.05, LOD ? 6 : 12), style === 'steel' ? chromeMat : mat);
  cap.rotation.z = Math.PI / 2; cap.position.x = 0.012; g.add(cap);
  return g;
}

function buildWheel(car, r, tw, xs, front) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  // opona z zaokrągloną ścianą boczną
  const pts = [[r * 0.71, -tw / 2], [r - 0.05, -tw / 2], [r - 0.012, -tw / 2 + 0.03], [r, -tw / 4], [r, tw / 4], [r - 0.012, tw / 2 - 0.03], [r - 0.05, tw / 2], [r * 0.71, tw / 2]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  const tg = new THREE.LatheGeometry(pts, LOD ? 12 : 28);
  tg.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tg, tireMat);
  tire.castShadow = true;
  spin.add(tire);
  // wewnętrzna zaślepka
  const back = new THREE.Mesh(new THREE.CircleGeometry(r * 0.72, LOD ? 8 : 20), linerMat);
  back.rotation.y = xs > 0 ? -Math.PI / 2 : Math.PI / 2; back.position.x = -xs * tw * 0.35; spin.add(back);
  // tarcza hamulcowa
  const bd = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.03, LOD ? 8 : 20), discMat);
  bd.rotation.z = Math.PI / 2; bd.position.x = xs * 0.0; spin.add(bd);
  const rim = buildRim(car.rim || 'steel', r, car.rimColor || '#c0c4c8');
  rim.position.x = xs * (tw / 2 - 0.05);
  if (xs < 0) rim.rotation.y = Math.PI;
  spin.add(rim);
  pivot.add(spin);
  // zacisk (nie obraca się z kołem)
  if (car.rim && car.rim !== 'steel') {
    const cal = new THREE.Mesh(new THREE.BoxGeometry(0.06, r * 0.32, r * 0.22), caliperMat);
    cal.position.set(xs * 0.035, r * 0.33, front ? -r * 0.3 : r * 0.3);
    pivot.add(cal);
  }
  return { pivot, spin };
}


function addSpoiler(inner, car, deckX, deckY, W, paint) {
  if (car.spoiler === 'lip') {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, W * 0.84), paint);
    lip.position.set(deckX - 0.04, deckY + 0.02, 0); lip.rotation.z = 0.25; inner.add(lip);
  } else if (car.spoiler === 'wing' || car.spoiler === 'gt') {
    const gt = car.spoiler === 'gt';
    const hgt = gt ? 0.3 : 0.17;
    const plank = new THREE.Mesh(new THREE.BoxGeometry(gt ? 0.32 : 0.24, 0.035, W * (gt ? 0.98 : 0.86)), gt ? trimMat : paint);
    plank.position.set(deckX + 0.04, deckY + hgt, 0); plank.rotation.z = 0.12; inner.add(plank);
    for (const z of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, hgt, 0.03), gt ? trimMat : paint);
      post.position.set(deckX + 0.06, deckY + hgt / 2, z * W * 0.3); inner.add(post);
      if (gt) {
        const ep = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.17, 0.015), trimMat);
        ep.position.set(deckX + 0.04, deckY + hgt + 0.02, z * W * 0.49); inner.add(ep);
      }
    }
  }
}
function addSideDecals(inner, car, L, x, y, hw, len = L * 0.5) {
  for (const side of [-1, 1]) {
    const tex = decalTexture(car, side);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, len * 0.25), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.position.set(x, y, side * hw);
    if (side < 0) m.rotation.y = Math.PI;
    inner.add(m);
  }
}

// ---------- karoseria ----------
export function buildCar(car) {
  LOD = !!car.lod;
  if (!LOD && TEMPLATES[car.model]) return buildRealCar(car, TEMPLATES[car.model]);
  const spec = CARS[car.model];
  const prof = PROFILES[spec.body];
  const L = spec.len, W = spec.wid, H = spec.hgt;
  const r = spec.wheelR, tw = 0.23, wb = L * 0.62;
  const drop = (car.tuning ? car.tuning.susp * 0.025 : 0) + (car.drop || 0);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = -drop;
  root.add(body);
  const inner = new THREE.Group();
  inner.rotation.y = -Math.PI / 2; // +x profilu -> +z świata (przód), +z profilu -> -x... lewo/prawo symetryczne
  body.add(inner);
  const paint = paintMaterial(car);
  const BEV = 0.08;

  // --- nadwozie jako gładka bryła "loft": przekroje poprzeczne wzdłuż auta ---
  const top = prof.top.map(([x, y]) => [x * L, y * H]);
  const ybR = prof.yb[0] * H, ybF = prof.yb[1] * H;
  const R = r + 0.07;
  const lerpPoly = (P, x) => {
    if (x <= P[0][0]) return P[0][1];
    for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const t = (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t; }
    return P[P.length - 1][1];
  };
  // wygładzona linia górna (maska, pas, bagażnik)
  const NS = 150, xs0 = [], topS = [];
  for (let i = 0; i <= NS; i++) { const x = -L / 2 + L * i / NS; xs0.push(x); topS.push(lerpPoly(top, x)); }
  for (let it = 0; it < 6; it++) for (let i = 1; i < NS; i++) topS[i] = (topS[i - 1] + 2 * topS[i] + topS[i + 1]) / 4;
  const topAt = x => { const f = clamp01((x + L / 2) / L) * NS, i = Math.min(NS - 1, Math.floor(f)); return topS[i] + (topS[i + 1] - topS[i]) * (f - i); };
  const PLAN = 4.2, SEC = 7;
  const hwAt = x => (W / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / (L / 2), 11)), 1 / PLAN) * (x > 0 ? 1 - 0.035 * (x / (L / 2)) ** 2 : 1);
  const archAt = x => {
    let y = 0;
    for (const xa of [wb / 2, -wb / 2]) { const d = x - xa; if (Math.abs(d) < R) y = Math.max(y, r + Math.sqrt(R * R - d * d)); }
    return y;
  };
  const sect = x => {
    const e = clamp01((Math.abs(x) - (L / 2 - 0.22)) / 0.22);
    let yT = topAt(x) - e * e * 0.07;
    let yB = Math.max(x > 0 ? ybF : ybR, archAt(x)) + e * e * 0.06;
    yB = Math.min(yB, yT - 0.12);
    return { yT, yB, hw: hwAt(x) };
  };
  // półszerokość przekroju na wysokości y (do rozmieszczania detali)
  const surfZ = (x, y) => {
    const { yT, yB, hw } = sect(x); const yc = (yT + yB) / 2, hh = (yT - yB) / 2;
    const v = clamp((y - yc) / hh, -1, 1);
    return hw * Math.pow(1 - Math.pow(Math.abs(v), SEC), 1 / SEC) * (1 - 0.07 * Math.max(0, v) ** 2 - 0.06 * Math.max(0, -v) ** 2);
  };
  // skrajne x powierzchni dla danego z (i wysokości y): przód sgn=1, tył -1
  const surfX = (z, sgn, y) => {
    let lo = 0, hi = L / 2;
    for (let k = 0; k < 22; k++) {
      const m = (lo + hi) / 2, x = sgn * m;
      const inside = y === undefined ? hwAt(x) > Math.abs(z) : (() => { const q = sect(x); return y > q.yB && y < q.yT && surfZ(x, y) > Math.abs(z); })();
      if (inside) lo = m; else hi = m;
    }
    return sgn * lo;
  };
  const faceRot = (z, sgn, y) => { // obrót detalu stycznie do zaokrąglonego przodu/tyłu
    const e = 0.02 * (Math.sign(z) || 1);
    const d = (surfX(z + e, sgn, y) - surfX(z, sgn, y)) / e;
    const nx = sgn, nz = -sgn * d, l = Math.hypot(nx, nz);
    return Math.atan2(-nz / l, nx / l);
  };
  const loft = (stations, ringFn, M, closed) => {
    const pos = [], idx = [];
    for (const x of stations) for (let j = 0; j < M; j++) { const [z, y] = ringFn(x, j / (closed ? M : M - 1)); pos.push(x, y, z); }
    const S = stations.length, J = closed ? M : M - 1;
    for (let i = 0; i < S - 1; i++) for (let j = 0; j < J; j++) {
      const a = i * M + j, b = i * M + (j + 1) % M, c2 = (i + 1) * M + j, d = (i + 1) * M + (j + 1) % M;
      idx.push(a, c2, b, b, c2, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // stacje gęściej przy nadkolach i końcach
  const st = [];
  for (let x = -L / 2; x < L / 2; ) {
    st.push(x);
    const nearArch = Math.min(Math.abs(Math.abs(x) - wb / 2)) < R + 0.05, nearEnd = Math.abs(x) > L / 2 - 0.3;
    x += LOD ? (nearEnd ? 0.07 : nearArch ? 0.09 : 0.3) : nearEnd ? 0.012 : nearArch ? 0.03 : 0.07;
  }
  st.push(L / 2);
  const lowerG = loft(st, (x, t) => {
    const { yT, yB, hw } = sect(x); const yc = (yT + yB) / 2, hh = (yT - yB) / 2;
    const a = t * Math.PI * 2 - Math.PI / 2; // od spodu, prawy bok, góra, lewy bok
    const c = Math.cos(a), s = Math.sin(a);
    const v = Math.sign(s) * Math.pow(Math.abs(s), 2 / SEC);
    let z = Math.sign(c) * Math.pow(Math.abs(c), 2 / SEC) * hw;
    z *= 1 - 0.07 * Math.max(0, v) ** 2 - 0.06 * Math.max(0, -v) ** 2;
    let y = yc + hh * v;
    if (v > 0) y += 0.025 * (1 - (z / Math.max(0.01, hw)) ** 2) * Math.min(1, hw / 0.5); // wypukła maska/dach
    return [z, y];
  }, LOD ? 18 : 40, true);
  {
    const lp = lowerG.attributes.position, li = lowerG.index.array, pI = [], tI = [];
    for (let k = 0; k < li.length; k += 6) {
      let x = 0, y = 0;
      for (let q = 0; q < 6; q++) { x += lp.getX(li[k + q]) / 6; y += lp.getY(li[k + q]) / 6; }
      const q = sect(x), endZone = Math.abs(x) > L / 2 - 0.42;
      const bumperBand = endZone && y < q.yB + 0.17 && y > q.yB + 0.005;
      (bumperBand || (y < q.yB + 0.06 && Math.abs(x) < wb / 2)) ? tI.push(...li.slice(k, k + 6)) : pI.push(...li.slice(k, k + 6));
    }
    for (const [ids, mat] of [[pI, paint], [tI, trimMat]]) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', lp.clone()); g.setAttribute('normal', lowerG.attributes.normal.clone()); g.setIndex(ids);
      const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; inner.add(m);
    }
  }
  // nadkola (ciemne wnętrza)
  for (const xa of [wb / 2, -wb / 2]) {
    const lg = new THREE.CylinderGeometry(R - 0.015, R - 0.015, W - 0.12, LOD ? 8 : 20, 1, true, Math.PI / 2, Math.PI);
    lg.rotateX(Math.PI / 2);
    const liner = new THREE.Mesh(lg, linerMat);
    liner.position.set(xa, r, 0);
    inner.add(liner);
  }

  // --- kabina: szyby, dach i słupki jako jedna gładka bryła ---
  const c = prof.cabin.map(([x, y]) => [x * L, y * H]);
  const xr0 = c[0][0], xr1 = c[1][0], xf1 = c[2][0], xf0 = c[3][0];
  const roofAt = x => {
    // linia dachu: wygładzona łamana kabiny
    const P = [[xr0, topAt(xr0)], [xr1, c[1][1]], [xf1, c[2][1]], [xf0, topAt(xf0)]];
    let y = 0, n = 0;
    for (let k = -3; k <= 3; k++) { y += lerpPoly(P, clamp(x + k * 0.05, xr0, xf0)); n++; }
    return y / n;
  };
  const sideEnd = xr0 + (xr1 - xr0) * ({ liftback: 0.72, hatch: 0.9, sedan: 0.6, coupe: 0.62, muscle: 0.55 }[spec.body] || 0.65);
  const bx = (xr1 + xf1) / 2 + (spec.body === 'coupe' || spec.body === 'muscle' ? 0.18 : 0.02);
  const brk = [xf1 + 0.05, xr1 - 0.05, sideEnd, bx - 0.05, bx + 0.05, xf0 - 0.06];
  let gst = [];
  const GN = LOD ? 14 : 70;
  for (let i = 0; i <= GN; i++) gst.push(xr0 + 0.01 + (xf0 - xr0 - 0.02) * i / GN);
  gst = gst.filter(x => brk.every(b => Math.abs(x - b) > 0.012)).concat(brk.filter(b => b > xr0 + 0.01 && b < xf0 - 0.01)).sort((a, b) => a - b);
  const GM = LOD ? 12 : 26;
  const gring = (x, t) => {
    const yb = topAt(x) - 0.02, yr = Math.max(yb + 0.01, roofAt(x));
    const hwB = surfZ(x, yb) * 0.97;
    const a = t * Math.PI; // 0 = prawy bok, PI/2 = dach, PI = lewy bok
    const c0 = Math.cos(a), s0 = Math.sin(a);
    const v = Math.pow(s0, 2 / 3);
    const z = Math.sign(c0) * Math.pow(Math.abs(c0), 2 / 3) * hwB * (1 - 0.2 * v);
    return [z, yb + (yr - yb) * v];
  };
  const gGeo = loft(gst, gring, GM, false);
  // podział trójkątów: szkło / lakier (dach, słupki) / czarne uszczelki
  const gp = gGeo.attributes.position, gi = gGeo.index.array;
  const groups = { glass: [], paint: [], trim: [] };
  for (let k = 0; k < gi.length; k += 6) {
    let x = 0, tt = 0;
    for (let q = 0; q < 6; q++) { const vi = gi[k + q]; x += gp.getX(vi) / 6; const j = vi % GM; tt += Math.min(j, GM - 1 - j) / ((GM - 1) / 2) / 6; }
    // tt: 0 = dół boku, 1 = środek dachu
    const inF = x > xf1 + 0.05, inR = x < xr1 - 0.05;
    let m;
    if (tt < 0.07) m = 'trim';
    else if (tt > 0.5 && tt < 0.62) m = 'paint'; // listwa dachowa / słupki A i C
    else if (tt >= 0.62) m = inF || inR ? 'glass' : 'paint';
    else if (Math.abs(x - bx) < 0.05) m = 'trim'; // słupek B
    else if (x < sideEnd) m = 'paint'; // słupek C
    else if (x > xf0 - 0.06) m = 'paint';
    else m = 'glass';
    groups[m].push(...gi.slice(k, k + 6));
  }
  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color().setHSL(0.58, 0.25, 0.12 * (1 - car.tint * 0.8)), metalness: 0.2, roughness: 0.04,
    clearcoat: 1, transparent: true, opacity: 0.86 + car.tint * 0.13, side: THREE.DoubleSide,
  });
  for (const [k, mat] of [['glass', glass], ['paint', paint], ['trim', darkMat]]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', gp.clone());
    g.setAttribute('normal', gGeo.attributes.normal.clone());
    g.setIndex(groups[k]);
    const m = new THREE.Mesh(g, mat); m.castShadow = k !== 'glass';
    inner.add(m);
  }
  const Wc = surfZ((xr1 + xf1) / 2, topAt((xr1 + xf1) / 2)) * 2;
  // lusterka, klamki, progi
  for (const sd of [1, -1]) {
    const mx = xf0 - 0.16, my = topAt(xf0 - 0.16) + 0.08, mz = surfZ(mx, my - 0.14) + 0.06;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.04, 0.1), darkMat);
    arm.position.set(mx, my - 0.02, sd * (mz - 0.05)); inner.add(arm);
    const mir = new THREE.Mesh(new THREE.SphereGeometry(0.1, LOD ? 6 : 14, LOD ? 4 : 10), paint);
    mir.scale.set(0.75, 0.62, 1); mir.position.set(mx, my + 0.02, sd * (mz + 0.04)); inner.add(mir);
    const mg = new THREE.Mesh(new THREE.CircleGeometry(0.06, 14), chromeMat);
    mg.scale.set(1, 0.7, 1); mg.position.set(mx - 0.068, my + 0.02, sd * (mz + 0.05)); mg.rotation.y = -Math.PI / 2; inner.add(mg);
    for (const hx of spec.body === 'hatch' || spec.body === 'sedan' || spec.body === 'liftback' ? [bx + 0.35, bx - 0.45] : [bx - 0.25]) {
      const hy = topAt(hx) - 0.09;
      const hd = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.12, LOD ? 1 : 4, LOD ? 4 : 8), chromeMat);
      hd.rotation.z = Math.PI / 2; hd.position.set(hx, hy, sd * (surfZ(hx, hy) + 0.01)); inner.add(hd);
    }
    // listwa progowa
    const sy = (ybF + ybR) / 2 + 0.05;
    const sk = new THREE.Mesh(new THREE.BoxGeometry(wb - 2 * R - 0.05, 0.06, 0.03), trimMat);
    sk.position.set(0, sy, sd * (surfZ(0, sy) - 0.005)); inner.add(sk);
  }
  if (spec.scoop) {
    const sc = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.55), trimMat);
    sc.position.set(prof.hood[0] * L - 0.05, topAt(prof.hood[0] * L - 0.05) + 0.05, 0); sc.rotation.z = -0.05;
    inner.add(sc);
  }

  // --- przód: światła, grill, zderzak (dopasowane do zaokrąglonej bryły) ---
  const xF0 = surfX(0, 1);
  const yFront = topAt(L / 2 - 0.25), yRear = topAt(-L / 2 + 0.25);
  const lampY = yFront - 0.12, tailY = yRear - 0.12;
  const onFace = (z, sgn, inset = 0.0, y) => [surfX(z, sgn, y) - sgn * inset, faceRot(z, sgn, y)];
  const addBox = (w, h, d, mat, x, y, z, part, rot = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat); m.position.set(x, y, z); m.rotation.y = rot; if (part) m.userData.part = part; inner.add(m); return m; };
  const addFront = (w, h, mat, y, z, part, d = 0.03, sgn = 1) => {
    // detal dzielony na wąskie pasy, każdy przylega do krzywizny nadwozia
    const n = Math.max(1, Math.ceil(w / (LOD ? 0.2 : 0.05))), g = new THREE.Group();
    for (let k = 0; k < n; k++) {
      const zc = z - w / 2 + w * (k + 0.5) / n;
      const [x, rot] = onFace(zc, sgn, d * 0.5, y);
      const m = new THREE.Mesh(new THREE.BoxGeometry(d, h, w / n / Math.max(0.3, Math.abs(Math.cos(rot))) + 0.012), mat);
      m.position.set(x, y, zc); m.rotation.y = rot; g.add(m);
    }
    if (part) g.userData.part = part;
    inner.add(g); return g;
  };
  for (const sd of [1, -1]) {
    if (prof.lights === 'round') {
      for (const [zz, rr] of [[W * 0.36, 0.085], [W * 0.25, 0.065]]) {
        const [x, rot] = onFace(sd * zz, 1, 0.02, lampY);
        const hl = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.07, 18), lightMat);
        hl.rotation.set(0, rot, Math.PI / 2, 'YXZ'); hl.position.set(x, lampY, sd * zz); hl.userData.part = 'hl'; inner.add(hl);
      }
    } else {
      const w = prof.lights === 'wide' ? 0.34 : prof.lights === 'rect' ? 0.28 : 0.3;
      const h = prof.lights === 'rect' ? 0.14 : 0.1;
      const z = sd * (W / 2 - w / 2 - 0.12);
      addFront(w, h, lightMat, lampY, z, 'hl', 0.07);
    }
    addFront(0.1, 0.045, new THREE.MeshStandardMaterial({ color: 0xffa020, emissive: 0x663300 }), lampY - 0.12, sd * (W / 2 - 0.2));
    // tylne światła
    if (spec.body === 'muscle') for (let k = 0; k < 3; k++) addFront(0.07, 0.15, tailMat, tailY, sd * (W * 0.2 + k * 0.09), 'tl', 0.07, -1);
    else { addFront(W * 0.27, 0.13, tailMat, tailY, sd * W * 0.31, 'tl', 0.07, -1); }
  }
  switch (prof.grille) {
    case 'kidney':
      for (const sd of [1, -1]) { addFront(0.15, 0.12, darkMat, lampY - 0.01, sd * 0.1); addFront(0.17, 0.14, chromeMat, lampY - 0.01, sd * 0.1, null, 0.04); }
      break;
    case 'wide': addFront(W * 0.38, 0.13, darkMat, lampY, 0); for (let k = 0; k < 3; k++) addFront(W * 0.37, 0.012, chromeMat, lampY - 0.04 + k * 0.04, 0, null, 0.04); break;
    case 'slim': addFront(W * 0.34, 0.06, darkMat, lampY + 0.01, 0); break;
    case 'hex': addFront(0.42, 0.13, darkMat, lampY - 0.03, 0); addFront(0.45, 0.02, chromeMat, lampY + 0.04, 0, null, 0.04); break;
    case 'muscle': addFront(W * 0.42, 0.17, darkMat, lampY - 0.03, 0); for (let k = 0; k < 4; k++) addFront(W * 0.41, 0.01, trimMat, lampY - 0.09 + k * 0.045, 0, null, 0.04); break;
  }
  // dolny wlot i zderzaki (pas wzdłuż zaokrąglenia; część "bumpF/bumpR" może odpaść)
  const yEndF = sect(xF0 - 0.03).yB, yEndR = sect(-xF0 + 0.03).yB;
  addFront(W * 0.6, 0.09, darkMat, yEndF + 0.12, 0);
  const bumper = (sgn, y, part) => {
    const g = new THREE.Group(); g.userData.part = part;
    const n = 9;
    for (let k = 0; k < n; k++) {
      const z0 = -W * 0.47 + W * 0.94 * k / n, z1 = -W * 0.47 + W * 0.94 * (k + 1) / n, zm = (z0 + z1) / 2;
      const [x, rot] = onFace(zm, sgn, -0.02, y);
      if (Math.abs(x) < L * 0.3) continue;
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.07, (z1 - z0) / Math.abs(Math.cos(rot)) + 0.01), trimMat);
      b.position.set(x, y, zm); b.rotation.y = rot; g.add(b);
    }
    inner.add(g);
  };
  void bumper;
  const xF = surfX(0, 1), xR = surfX(0, -1);
  // tablice rejestracyjne
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(car), roughness: 0.4 });
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  pf.rotation.y = Math.PI / 2; pf.position.set(surfX(0, 1, ybF + 0.2) + 0.012, ybF + 0.2, 0); inner.add(pf);
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  pr.rotation.y = -Math.PI / 2; pr.position.set(surfX(0, -1, tailY - 0.17) - 0.012, tailY - 0.17, 0); inner.add(pr);
  // wydech
  const twin = ['e46', 'impreza', 'mustang', 'golf'].includes(car.model);
  for (const s of twin ? [1, -1] : [1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.16, LOD ? 6 : 12), chromeMat);
    ex.rotation.z = Math.PI / 2; ex.position.set(surfX(s * W * 0.3, -1, ybR + 0.12) - 0.02, ybR + 0.06, s * W * 0.3); inner.add(ex);
  }

  // --- spoiler ---
  const spoilerStart = inner.children.length;
  const deckX = prof.deck * L, deckY = spec.body === 'hatch' ? roofAt(xr0 + 0.12) + 0.01 : topAt(deckX) + 0.03;
  addSpoiler(inner, car, deckX, deckY, W, paint);
  for (let i = spoilerStart; i < inner.children.length; i++) inner.children[i].userData.part = 'spoiler';

  // --- naklejki ---
  if (car.decal && car.decal !== 'none') {
    if (car.decal === 'stripes') {
      const smat = new THREE.MeshStandardMaterial({ color: car.decalColor, roughness: 0.35 });
      const segs = [];
      const run = (x0, x1, yf) => {
        const n = Math.max(1, Math.round((x1 - x0) / 0.18));
        for (let k = 0; k < n; k++) {
          const a0 = x0 + (x1 - x0) * k / n, a1 = x0 + (x1 - x0) * (k + 1) / n;
          const y0 = yf(a0), y1 = yf(a1);
          segs.push([(a0 + a1) / 2, Math.hypot(a1 - a0, y1 - y0) + 0.01, (y0 + y1) / 2, Math.atan2(y1 - y0, a1 - a0)]);
        }
      };
      run(xf0 + 0.08, xF - 0.12, x => topAt(x) + 0.032);
      run(xr1 + 0.05, xf1 - 0.05, x => roofAt(x) + 0.012);
      if (prof.trunkLen > 0.05) run(-L / 2 + 0.15, xr0 - 0.08, x => topAt(x) + 0.032);
      for (const [x, len, y, rot] of segs) for (const z of [-0.13, 0.13]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, len), 0.012, 0.16), smat);
        s.position.set(x, y, z * W); s.rotation.z = rot; inner.add(s);
      }
    }
    addSideDecals(inner, car, L, -L * 0.02, (ybF + yFront) / 2 + 0.04, W / 2 + 0.012);
  }

  // --- neon ---
  const neon = NEONS.find(n => n.id === car.neon);
  if (neon && neon.color) {
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.3, L * 1.05), new THREE.MeshBasicMaterial({ color: neon.color, transparent: true, opacity: 0.55, depthWrite: false }));
    nm.rotation.x = -Math.PI / 2; nm.position.y = 0.03; root.add(nm);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.03, L * 0.8), new THREE.MeshBasicMaterial({ color: neon.color }));
    glow.position.y = ybF + 0.01; body.add(glow);
  }

  // --- koła (w nadkolach, bez przenikania z nadwoziem) ---
  const wheels = [], pivots = [];
  for (const [zs, front] of [[1, true], [-1, false]]) for (const xs of [-1, 1]) {
    const { pivot, spin } = buildWheel(car, r, tw, xs, front);
    pivot.position.set(xs * (W / 2 - tw / 2 - 0.03), r, zs * wb / 2);
    root.add(pivot);
    wheels.push(spin);
    if (front) pivots.push(pivot);
  }
  root.userData = { wheels, pivots, body, wheelR: r, wheelBase: wb, len: L, wid: W };
  applyDamage(root, car);
  return root;
}

export function disposeCar(obj) {
  obj.traverse(o => {
    if (o.geometry && !TPL_RES.has(o.geometry)) o.geometry.dispose();
    if (o.material && o.material.map && !TPL_RES.has(o.material.map)) o.material.map.dispose();
    if (o.material && !SHARED.includes(o.material) && !TPL_RES.has(o.material)) o.material.dispose();
  });
}

// Uproszczony model (jedna siatka, kolory wierzchołków) dla ruchu ulicznego - mało wywołań rysowania
export function buildSimpleCarGeometry(car) {
  const root = buildCar({ ...car, decal: 'none', neon: 'none', lod: true });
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

// ======================================================================
// Prawdziwe modele 3D (Sketchfab, CC BY) – wczytywane raz, potem klonowane
// ======================================================================
const tag = (o) => `${o.material && o.material.name}|${o.name}`;
const MODEL_CFG = {
  polonez: {
    front: 1, drop: /vlg_far/, noPaintMap: true,
    paint: o => /^(meshcaroautu-material|primary-material|caroatushuts-material|vehicle_generic_smallspecmap)/.test(o.name),
    glass: o => /^glass-material|caroatuglasswindows/.test(o.name),
    light: o => /caroatulights/.test(o.name),
    keep: o => /^(vehicle_generic_detail2|chassis-material|grill-material)/.test(o.name) || /chassis|grill/.test(o.material.name),
    // model nie ma kół: pozycje (m) po przeskalowaniu, przód = +z
    wheels: { zf: 1.24, zr: -1.33, x: 0.71, r: 0.30, w: 0.19, ground: 0.115 },
  },
  golf: {
    front: -1, paint: o => o.material.name === 'Nuovo.6', glass: o => o.material.name === 'Nuovo.5',
    tire: o => o.material.name === 'Nuovo', tail: o => o.material.name === 'Nuovo.9',
  },
  e46: {
    front: -1, paint: o => o.material.name === 'M305', glass: o => o.material.name === 'vidrios',
    tire: o => o.material.name === 'llanta',
  },
  impreza: {
    front: 1, stockWing: true, paint: o => o.material.name === 'CarPaint', glass: o => /^(Glass|BlackGlass)$/.test(o.material.name),
    tire: o => o.material.name === 'Tire', tail: o => o.material.name === 'Taillight',
  },
  mustang: {
    front: 1, paint: o => o.material.name === 'Carpaint_Flakes_Ruby', glass: o => /^(Glass_Clear|Material_300)$/.test(o.material.name),
    tire: o => /^rubbr/.test(o.material.name), tail: o => /^(redglass|reddrk)$/.test(o.material.name),
  },
};
const TEMPLATES = {};
const TPL_RES = new WeakSet(); // zasoby szablonów (nie zwalniać przy disposeCar)

function bake(o, M) {
  const g = o.geometry, idx = g.index, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  const n = idx ? idx.count : pos.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2);
  const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(M);
  const flip = M.determinant() < 0;
  for (let i = 0; i < n; i++) {
    let j = i;
    if (flip) { const t = i % 3; j = t === 1 ? i + 1 : t === 2 ? i - 1 : i; }
    const k = idx ? idx.getX(i) : i;
    v.fromBufferAttribute(pos, k).applyMatrix4(M); P[j * 3] = v.x; P[j * 3 + 1] = v.y; P[j * 3 + 2] = v.z;
    if (nor) { v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); N[j * 3] = v.x; N[j * 3 + 1] = v.y; N[j * 3 + 2] = v.z; }
    if (uv) { U[j * 2] = uv.getX(k); U[j * 2 + 1] = uv.getY(k); }
  }
  // dwustronne materiały: normalne zgodne z kierunkiem trójkąta (oświetlenie od strony widza)
  if (nor && o.material.side === THREE.DoubleSide) {
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = 0; i < n; i += 3) {
      a.fromArray(P, i * 3); b.fromArray(P, i * 3 + 3); c.fromArray(P, i * 3 + 6);
      b.sub(a); c.sub(a); b.cross(c);
      for (let q = 0; q < 3; q++) {
        const o3 = (i + q) * 3;
        if (N[o3] * b.x + N[o3 + 1] * b.y + N[o3 + 2] * b.z < 0) { N[o3] = -N[o3]; N[o3 + 1] = -N[o3 + 1]; N[o3 + 2] = -N[o3 + 2]; }
      }
    }
  }
  return { P, N, U, hasN: !!nor };
}

function convertMaterial(m, kind) {
  if (kind === 'glass') {
    const g = new THREE.MeshPhysicalMaterial({ color: 0x1b2328, metalness: 0.1, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false });
    g.userData.glass = true; return g;
  }
  if (m.transmission > 0 || kind === 'tail') {
    const red = kind === 'tail' || (m.color && m.color.r > 0.6 && m.color.g < 0.4);
    const out = new THREE.MeshStandardMaterial({
      color: red ? 0xb00000 : m.color, map: m.map || null, metalness: 0.3, roughness: 0.1,
      emissive: red ? 0xff1010 : 0x000000, emissiveIntensity: red ? 0.35 : 0,
      transparent: !red, opacity: red ? 1 : 0.55, depthWrite: red,
    });
    out.name = m.name; return out;
  }
  if (m.transparent && m.opacity > 0.95 && !m.map) m.transparent = false;
  return m;
}

async function loadTemplate(id, loader) {
  const cfg = MODEL_CFG[id], spec = CARS[id];
  const gltf = await loader.loadAsync(`./models/${id}.glb`);
  const scene = gltf.scene; scene.updateMatrixWorld(true);
  const rot = new THREE.Matrix4().makeRotationY(cfg.front < 0 ? Math.PI : 0);
  const items = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    if (Array.isArray(o.material)) o.material = o.material[0];
    if (cfg.drop && cfg.drop.test(tag(o))) return;
    let kind = cfg.paint(o) ? 'paint' : cfg.glass(o) ? 'glass' : cfg.tire && cfg.tire(o) ? 'tire' : cfg.tail && cfg.tail(o) ? 'tail' : cfg.light && cfg.light(o) ? 'light' : 'other';
    items.push({ o, kind, ...bake(o, new THREE.Matrix4().multiplyMatrices(rot, o.matrixWorld)) });
  });
  // skala do długości auta
  const box = new THREE.Box3();
  for (const it of items) for (let i = 0; i < it.P.length; i += 3) box.expandByPoint(new THREE.Vector3(it.P[i], it.P[i + 1], it.P[i + 2]));
  const s = spec.len / (box.max.z - box.min.z);
  const cx = (box.min.x + box.max.x) / 2;
  for (const it of items) for (let i = 0; i < it.P.length; i += 3) { it.P[i] = (it.P[i] - cx) * s; it.P[i + 1] *= s; it.P[i + 2] *= s; }
  box.min.multiplyScalar(s); box.max.multiplyScalar(s);
  // koła: trójkąty opon dzielone na 4 narożniki
  const corners = [];
  if (cfg.wheels) {
    const w = cfg.wheels, gy = box.min.y - w.ground;
    for (const [zc, front] of [[w.zf, true], [w.zr, false]]) for (const xs of [1, -1])
      corners.push({ c: new THREE.Vector3(xs * w.x, gy + w.r, zc), r: w.r, w: w.w, xs, front, synth: true });
  } else {
    const cb = {};
    let zmid = 0, zn = 0;
    for (const it of items) if (it.kind === 'tire') for (let i = 0; i < it.P.length; i += 3) { zmid += it.P[i + 2]; zn++; }
    zmid /= Math.max(1, zn);
    for (const it of items) if (it.kind === 'tire') for (let i = 0; i < it.P.length; i += 3) {
      const key = (it.P[i] > 0 ? 'L' : 'R') + (it.P[i + 2] > zmid ? 'F' : 'B');
      (cb[key] || (cb[key] = new THREE.Box3())).expandByPoint(new THREE.Vector3(it.P[i], it.P[i + 1], it.P[i + 2]));
    }
    for (const [key, b] of Object.entries(cb)) {
      const c = b.getCenter(new THREE.Vector3());
      corners.push({ c, r: Math.max(b.max.y - b.min.y, b.max.z - b.min.z) / 2, w: b.max.x - b.min.x, xs: key[0] === 'L' ? 1 : -1, front: key[1] === 'F' });
    }
  }
  const groundY = cfg.wheels ? corners[0].c.y - corners[0].r : Math.min(...corners.map(k => k.c.y - k.r));
  const zF = corners.filter(k => k.front).reduce((a, k) => a + k.c.z, 0) / 2, zR = corners.filter(k => !k.front).reduce((a, k) => a + k.c.z, 0) / 2;
  const oz = (zF + zR) / 2;
  for (const it of items) for (let i = 0; i < it.P.length; i += 3) { it.P[i + 1] -= groundY; it.P[i + 2] -= oz; }
  for (const k of corners) { k.c.y -= groundY; k.c.z -= oz; k.parts = new Map(); }
  box.min.y -= groundY; box.max.y -= groundY; box.min.z -= oz; box.max.z -= oz;
  // podział trójkątów: nadwozie (wg materiału) / koła (narożnik + materiał)
  const body = new Map();
  const push = (map, mat, kind, it, i) => {
    let b = map.get(mat); if (!b) map.set(mat, b = { kind, P: [], N: [], U: [], hasN: true, src: it.o.material.name });
    for (let q = 0; q < 3; q++) {
      b.P.push(it.P[(i + q) * 3], it.P[(i + q) * 3 + 1], it.P[(i + q) * 3 + 2]);
      b.N.push(it.N[(i + q) * 3], it.N[(i + q) * 3 + 1], it.N[(i + q) * 3 + 2]);
      b.U.push(it.U[(i + q) * 2], it.U[(i + q) * 2 + 1]);
    }
    if (!it.hasN) b.hasN = false;
  };
  const inWheel = (it, i) => {
    if (it.kind === 'paint' || it.kind === 'glass') return null;
    for (const k of corners) {
      if (k.synth) return null;
      let ok = true;
      for (let q = 0; q < 3 && ok; q++) {
        const x = it.P[(i + q) * 3], y = it.P[(i + q) * 3 + 1], z = it.P[(i + q) * 3 + 2];
        if (Math.abs(x - k.c.x) > k.w * 0.75 || Math.hypot(y - k.c.y, z - k.c.z) > k.r * 1.01) ok = false;
      }
      if (ok) return k;
    }
    return null;
  };
  const matCache = new Map();
  const matOf = (it) => {
    const key = it.o.material.uuid + it.kind + (id === 'polonez' ? it.o.name.replace(/-material.*/, '') : '');
    if (!matCache.has(key)) {
      let m = it.o.material;
      if (it.kind === 'glass' || it.kind === 'tail') m = convertMaterial(m, it.kind);
      else if (it.kind === 'light') m = lightMat;
      else if (id === 'polonez' && it.kind === 'other' && !MODEL_CFG.polonez.keep(it.o)) {
        // model bez sensownych kolorów – wnętrze, zderzaki i detale w ciemnych odcieniach
        m = /futro|siedzenia|intercaro/.test(it.o.name) ? new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.9, side: THREE.DoubleSide })
          : /^z[123]-|meshcaroautu2|smallspecmap/.test(it.o.name) ? new THREE.MeshStandardMaterial({ color: 0x2b2d2f, roughness: 0.6, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.7, side: THREE.DoubleSide });
        m.name = it.o.name.replace(/-material.*/, '');
      } else m = convertMaterial(m, it.kind);
      matCache.set(key, m);
    }
    return matCache.get(key);
  };
  for (const it of items) {
    const mat = matOf(it);
    for (let i = 0; i < it.P.length / 3; i += 3) {
      const k = it.kind === 'paint' || it.kind === 'glass' ? null : inWheel(it, i);
      if (k) {
        // współrzędne względem środka koła
        const tmp = { ...it, P: it.P.slice(i * 3, i * 3 + 9), N: it.N.slice(i * 3, i * 3 + 9), U: it.U.slice(i * 2, i * 2 + 6) };
        for (let q = 0; q < 3; q++) { tmp.P[q * 3] -= k.c.x; tmp.P[q * 3 + 1] -= k.c.y; tmp.P[q * 3 + 2] -= k.c.z; }
        push(k.parts, mat, it.kind, tmp, 0);
      } else push(body, it.kind === 'light' && it.P[i * 3 + 2] < 0 ? tailMat : mat, it.kind, it, i);
    }
  }
  const mkGeo = (b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.P, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.U, 2));
    if (b.hasN) g.setAttribute('normal', new THREE.Float32BufferAttribute(b.N, 3)); else g.computeVertexNormals();
    g.computeBoundingSphere(); g.computeBoundingBox();
    TPL_RES.add(g);
    return g;
  };
  const parts = [...body].map(([mat, b]) => ({ geo: mkGeo(b), mat, kind: b.kind, src: b.src }));
  for (const k of corners) k.meshes = [...k.parts].map(([mat, b]) => ({ geo: mkGeo(b), mat })), delete k.parts;
  for (const p of parts) { TPL_RES.add(p.mat); for (const t of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) if (p.mat[t]) TPL_RES.add(p.mat[t]); }
  for (const k of corners) for (const p of k.meshes) { TPL_RES.add(p.mat); if (p.mat.map) TPL_RES.add(p.mat.map); }
  // profil górnej powierzchni (do pasów i spoilera) i boku (do naklejek)
  const probe = new THREE.Group();
  for (const p of parts) if (p.kind !== 'tire') { const m = new THREE.Mesh(p.geo, p.mat); m.userData.kind = p.kind; probe.add(m); }
  probe.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const W = box.max.x - box.min.x, H = box.max.y;
  const top = [];
  for (let z = box.min.z + 0.02; z < box.max.z; z += 0.06) {
    ray.set(new THREE.Vector3(W * 0.13, H + 1, z), down);
    const h = ray.intersectObject(probe, true)[0];
    top.push({ z, y: h ? h.point.y : 0, glass: h ? h.object.userData.kind === 'glass' : false });
  }
  const side = (z, y) => { ray.set(new THREE.Vector3(W, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(probe, true)[0]; return h ? h.point.x : 0; };
  const roofY = Math.max(...top.map(t => t.y));
  const sideY = H * 0.4;
  let sideX = 0; for (let z = -spec.len * 0.25; z <= spec.len * 0.2; z += 0.2) sideX = Math.max(sideX, side(z, sideY));
  probe.clear();
  // spoiler: koniec dachu (hatchback) albo klapa bagażnika
  let deck;
  if (spec.body === 'hatch') { const r = top.filter(t => t.y > roofY * 0.93); deck = r[0]; }
  else {
    // klapa bagażnika: najniższy punkt tuż za szybą (ignoruje fabryczny spoiler)
    const r = top.filter(t => t.z > box.min.z + 0.08 && t.z < box.min.z + 0.5 && !t.glass);
    deck = { z: box.min.z + 0.22, y: Math.min(...r.map(t => t.y)) };
  }
  const wheelR = corners.reduce((a, k) => a + k.r, 0) / corners.length;
  TEMPLATES[id] = { parts, corners, box, W, H, top, roofY, sideX, sideY, deckZ: deck.z, deckY: deck.y, wheelR, wb: zF - zR, tireW: corners[0].w };
  spec.wb = zF - zR; spec.wheelR = wheelR;
}

export async function loadCarModels(onProgress) {
  let GLTFLoader;
  try { ({ GLTFLoader } = await import('../vendor/addons/loaders/GLTFLoader.js')); } catch (e) { console.warn('GLTFLoader', e); return; }
  const loader = new GLTFLoader();
  let done = 0;
  const ids = Object.keys(MODEL_CFG);
  await Promise.all(ids.map(id => loadTemplate(id, loader)
    .catch(e => console.warn('model', id, e))
    .finally(() => onProgress && onProgress(++done / ids.length))));
}

function realPaint(car, orig) {
  const finish = car.finish || 'gloss';
  const p = { gloss: [0.2, 0.32, 1], metal: [0.7, 0.32, 1], matte: [0.0, 0.8, 0], chrome: [1.0, 0.06, 0.5] }[finish];
  const m = new THREE.MeshPhysicalMaterial({ color: car.paint, metalness: p[0], roughness: p[1], clearcoat: p[2], clearcoatRoughness: 0.06 });
  if (orig && orig.map && !(MODEL_CFG[car.model] || {}).noPaintMap) m.map = orig.map;
  if (orig && orig.normalMap) m.normalMap = orig.normalMap;
  if (orig) m.side = orig.side;
  return m;
}

function buildRealCar(car, T) {
  const spec = CARS[car.model];
  const drop = (car.tuning ? car.tuning.susp * 0.025 : 0) + (car.drop || 0);
  const root = new THREE.Group(), body = new THREE.Group();
  body.position.y = -drop; root.add(body);
  const paintMats = new Map();
  const glassMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color().setHSL(0.55, 0.2, 0.1 * (1 - car.tint * 0.8)), metalness: 0.1, roughness: 0.03, clearcoat: 1, transparent: true, opacity: 0.45 + car.tint * 0.5, side: THREE.DoubleSide, depthWrite: false });
  const dented = car.dents && car.dents.length;
  for (const p of T.parts) {
    let mat = p.mat;
    if (p.kind === 'paint') { if (!paintMats.has(p.mat)) paintMats.set(p.mat, realPaint(car, p.mat)); mat = paintMats.get(p.mat); }
    else if (p.kind === 'glass') mat = glassMat;
    const m = new THREE.Mesh(dented ? p.geo.clone() : p.geo, mat);
    m.castShadow = p.kind !== 'glass'; m.receiveShadow = false;
    if (p.kind === 'tail') m.userData.part = 'tl';
    m.userData.src = p.src;
    body.add(m);
  }
  const paint = paintMats.values().next().value || paintMaterial(car);
  // spoiler, naklejki (w układzie "inner" jak w modelach proceduralnych: x = przód)
  const inner = new THREE.Group(); inner.rotation.y = -Math.PI / 2; body.add(inner);
  const W = T.sideX * 2;
  const n0 = inner.children.length;
  if (!(car.spoiler === 'wing' && (MODEL_CFG[car.model] || {}).stockWing)) addSpoiler(inner, car, T.deckZ + 0.03, T.deckY - (spec.body === 'hatch' ? 0.03 : 0), W * 0.96, paint);
  for (let i = n0; i < inner.children.length; i++) inner.children[i].userData.part = 'spoiler';
  if (car.decal && car.decal !== 'none') {
    if (car.decal === 'stripes') {
      const smat = new THREE.MeshStandardMaterial({ color: car.decalColor, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 });
      for (let i = 0; i < T.top.length - 1; i++) {
        const a = T.top[i], b = T.top[i + 1];
        if (a.glass || b.glass || Math.abs(b.y - a.y) > 0.15 || a.y < 0.4) continue;
        const len = Math.hypot(b.z - a.z, b.y - a.y) + 0.01;
        for (const z of [-0.13, 0.13]) {
          const s = new THREE.Mesh(new THREE.BoxGeometry(len, 0.01, 0.16), smat);
          s.position.set((a.z + b.z) / 2, (a.y + b.y) / 2 + 0.006, z * W); s.rotation.z = Math.atan2(b.y - a.y, b.z - a.z); inner.add(s);
        }
      }
    }
    addSideDecals(inner, car, spec.len, -spec.len * 0.02, T.sideY, T.sideX + 0.012, spec.len * 0.46);
  }
  const neon = NEONS.find(n => n.id === car.neon);
  if (neon && neon.color) {
    const nm = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.3, spec.len * 1.05), new THREE.MeshBasicMaterial({ color: neon.color, transparent: true, opacity: 0.55, depthWrite: false }));
    nm.rotation.x = -Math.PI / 2; nm.position.y = 0.03; root.add(nm);
    const glow = new THREE.Mesh(new THREE.BoxGeometry(W * 0.9, 0.03, spec.len * 0.8), new THREE.MeshBasicMaterial({ color: neon.color }));
    glow.position.y = 0.2; body.add(glow);
  }
  // koła: fabryczne z modelu albo felgi z tuningu
  const stock = !car.rim || car.rim === 'steel';
  const wheels = [], pivots = [];
  const order = [...T.corners].sort((a, b) => (b.front - a.front) || (a.xs - b.xs));
  for (const k of order) {
    let pivot, spin;
    if (stock && !k.synth) {
      pivot = new THREE.Group(); spin = new THREE.Group(); pivot.add(spin);
      for (const p of k.meshes) { const m = new THREE.Mesh(p.geo, p.mat); m.castShadow = true; spin.add(m); }
    } else {
      ({ pivot, spin } = buildWheel(car, k.r, Math.max(0.16, k.w * 0.9), k.xs, k.front));
      spin.position.x = -k.xs * 0.01;
    }
    pivot.position.copy(k.c);
    root.add(pivot); wheels.push(spin); if (k.front) pivots.push(pivot);
  }
  root.userData = { wheels, pivots, body, wheelR: T.wheelR, wheelBase: T.wb, len: spec.len, wid: W, real: true };
  applyDamage(root, car);
  return root;
}
