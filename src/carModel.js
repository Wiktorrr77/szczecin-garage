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
  const disc = (rad, th, m, x = 0) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad, th, 24), m); c.rotation.z = Math.PI / 2; c.position.x = x; g.add(c); return c; };
  const ring = (inner, outer, x = 0.022) => { const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 28), mat); m.rotation.y = Math.PI / 2; m.position.x = x; g.add(m); };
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
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, 0.16, 24, 1, true), new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.55), metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide }));
  barrel.rotation.z = Math.PI / 2; barrel.position.x = -0.07; g.add(barrel);
  switch (style) {
    case 'steel': {
      disc(rr, 0.02, mat, 0);
      for (let i = 0; i < 8; i++) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.025, 8), darkMat); h.rotation.z = Math.PI / 2; const a = i / 8 * Math.PI * 2; h.position.set(0.006, Math.sin(a) * rr * 0.62, Math.cos(a) * rr * 0.62); g.add(h); }
      disc(rr * 0.38, 0.05, chromeMat, 0.015);
      break;
    }
    case 'five': ring(rr * 0.86, rr); spokes(5, rr * 0.24, rr * 0.8); break;
    case 'multi': ring(rr * 0.9, rr); spokes(12, rr * 0.07, rr * 0.82, 0.012, 0); break;
    case 'dish': {
      ring(rr * 0.62, rr, 0.03);
      const lip = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.018, 6, 28), chromeMat); lip.rotation.y = Math.PI / 2; lip.position.x = 0.03; g.add(lip);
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
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.17, rr * 0.17, 0.05, 12), style === 'steel' ? chromeMat : mat);
  cap.rotation.z = Math.PI / 2; cap.position.x = 0.012; g.add(cap);
  return g;
}

function buildWheel(car, r, tw, xs, front) {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  // opona z zaokrągloną ścianą boczną
  const pts = [[r * 0.71, -tw / 2], [r - 0.05, -tw / 2], [r - 0.012, -tw / 2 + 0.03], [r, -tw / 4], [r, tw / 4], [r - 0.012, tw / 2 - 0.03], [r - 0.05, tw / 2], [r * 0.71, tw / 2]]
    .map(([a, b]) => new THREE.Vector2(a, b));
  const tg = new THREE.LatheGeometry(pts, 28);
  tg.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tg, tireMat);
  tire.castShadow = true;
  spin.add(tire);
  // wewnętrzna zaślepka
  const back = new THREE.Mesh(new THREE.CircleGeometry(r * 0.72, 20), linerMat);
  back.rotation.y = xs > 0 ? -Math.PI / 2 : Math.PI / 2; back.position.x = -xs * tw * 0.35; spin.add(back);
  // tarcza hamulcowa
  const bd = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.03, 20), discMat);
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

// ---------- karoseria ----------
export function buildCar(car) {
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

  // --- dolna bryła z wycięciami nadkoli ---
  const top = prof.top.map(([x, y]) => [x * L, y * H]);
  const ybR = prof.yb[0] * H, ybF = prof.yb[1] * H;
  const R = r + 0.15;
  const arch = (xa, yB) => {
    const out = [];
    const dy = yB - r; const dx = Math.sqrt(Math.max(0.01, R * R - dy * dy));
    const t0 = Math.atan2(dy, dx), t1 = Math.PI - t0;
    for (let k = 0; k <= 14; k++) { const t = t0 + (t1 - t0) * k / 14; out.push([xa + R * Math.cos(t), r + R * Math.sin(t)]); }
    return out;
  };
  const P = [[-L / 2, ybR], ...top, [L / 2, ybF], ...arch(wb / 2, ybF), ...arch(-wb / 2, ybR)];
  const lowerG = extrudeShape(shapeFromAbs(P, 0.18), W, BEV, 8);
  const lower = new THREE.Mesh(lowerG, paint);
  lower.castShadow = true;
  inner.add(lower);
  // nadkola (ciemne wnętrza)
  for (const [xa, yB] of [[wb / 2, ybF], [-wb / 2, ybR]]) {
    const lg = new THREE.CylinderGeometry(R - BEV - 0.01, R - BEV - 0.01, W - 0.1, 18, 1, true, Math.PI / 2, Math.PI);
    lg.rotateX(Math.PI / 2);
    const liner = new THREE.Mesh(lg, linerMat);
    liner.position.set(xa, r, 0);
    liner.rotation.z = 0; // półokrąg nad kołem
    inner.add(liner);
    void yB;
  }

  // --- kabina (w kolorze nadwozia) + szyby ---
  const c = prof.cabin.map(([x, y]) => [x * L, y * H]);
  const Wc = W * 0.8;
  const cab = new THREE.Mesh(extrudeShape(shapeFromAbs(c, 0.2), Wc, 0.09, 5), paint);
  cab.castShadow = true;
  inner.add(cab);
  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color().setHSL(0.58, 0.3, 0.16 * (1 - car.tint * 0.8)), metalness: 0.9, roughness: 0.05,
    transparent: true, opacity: 0.82 + car.tint * 0.17, side: THREE.DoubleSide,
  });
  // okna boczne
  const cx0 = (c[0][0] + c[1][0] + c[2][0] + c[3][0]) / 4, cy0 = (c[0][1] + c[1][1] + c[2][1] + c[3][1]) / 4;
  const inset = c.map(([x, y]) => { const dx = cx0 - x, dy = cy0 - y, l = Math.hypot(dx, dy); return [x + dx / l * 0.1, y + dy / l * 0.1]; });
  inset[0][1] = inset[3][1] = Math.max(inset[0][1], c[0][1] + 0.06);
  const sw = new THREE.Shape(inset.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sw), glass);
    m.position.z = s * (Wc / 2 + 0.004);
    inner.add(m);
    // słupek B
    if (spec.body !== 'hatch') {
      const bx = (c[1][0] + c[2][0]) / 2 + (spec.body === 'sedan' ? 0 : 0.12);
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.07, (c[1][1] - c[0][1]) * 0.85, 0.01), trimMat);
      bp.position.set(bx, (c[0][1] + c[1][1]) / 2 + 0.02, s * (Wc / 2 + 0.008));
      inner.add(bp);
    }
  }
  // szyba przednia i tylna
  const slanted = (A, B, outward) => {
    const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
    const nx = outward * dy / l, ny = -outward * dx / l;
    const o = 0.095;
    const p0 = [A[0] + dx * 0.07 + nx * o, A[1] + dy * 0.07 + ny * o], p1 = [A[0] + dx * 0.93 + nx * o, A[1] + dy * 0.93 + ny * o];
    const hw = Wc / 2 - 0.1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([p0[0], p0[1], -hw, p0[0], p0[1], hw, p1[0], p1[1], -hw, p1[0], p1[1], hw], 3));
    g.setIndex([0, 1, 2, 1, 3, 2]); g.computeVertexNormals();
    inner.add(new THREE.Mesh(g, glass));
  };
  slanted(c[3], c[2], 1);   // przednia
  slanted(c[0], c[1], -1);  // tylna
  // lusterka
  for (const s of [1, -1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.16), paint);
    mir.position.set(c[3][0] - 0.12, c[3][1] + 0.07, s * (Wc / 2 + 0.12));
    inner.add(mir);
    const mg = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.07), chromeMat);
    mg.position.set(c[3][0] - 0.195, c[3][1] + 0.07, s * (Wc / 2 + 0.12)); mg.rotation.y = -Math.PI / 2;
    inner.add(mg);
    // klamki
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.02), chromeMat);
    hd.position.set((c[0][0] + c[3][0]) / 2 + 0.1, c[3][1] - 0.08, s * (W / 2 + 0.005));
    inner.add(hd);
    // listwa progowa
    const sk = new THREE.Mesh(new THREE.BoxGeometry(wb - 2 * R + 0.05, 0.07, 0.03), trimMat);
    sk.position.set(0, (ybF + ybR) / 2 + 0.035, s * (W / 2 + 0.004));
    inner.add(sk);
  }
  if (spec.scoop) {
    const sc = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.55), trimMat);
    sc.position.set(prof.hood[0] * L - 0.05, prof.hood[1] * H + 0.06, 0); sc.rotation.z = -0.05;
    inner.add(sc);
  }

  // --- przód: światła, grill, zderzak ---
  const xF = L / 2 + BEV - 0.01, xR = -L / 2 - BEV + 0.01;
  const yFront = top[top.length - 1][1], yRear = top[0][1];
  const lampY = yFront - 0.1;
  const addBox = (w, h, d, mat, x, y, z, part) => { const m = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), mat); m.position.set(x, y, z); if (part) m.userData.part = part; inner.add(m); return m; };
  for (const s of [1, -1]) {
    if (prof.lights === 'round') {
      const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.06, 16), lightMat);
      hl.rotation.z = Math.PI / 2; hl.position.set(xF, lampY, s * W * 0.36); hl.userData.part = 'hl'; inner.add(hl);
      const hl2 = hl.clone(); hl2.scale.setScalar(0.7); hl2.position.z = s * W * 0.25; inner.add(hl2);
    } else {
      const w = prof.lights === 'wide' ? 0.36 : prof.lights === 'rect' ? 0.3 : 0.34;
      const h = prof.lights === 'rect' ? 0.15 : 0.11;
      const hl = addBox(w, h, 0.05, lightMat, xF, lampY, s * (W / 2 - w / 2 - 0.08), 'hl');
      if (prof.lights === 'swept') hl.rotation.x = s * 0.12;
      addBox(w + 0.03, h + 0.03, 0.03, chromeMat, xF - 0.015, lampY, s * (W / 2 - w / 2 - 0.08));
    }
    // kierunkowskazy
    addBox(0.1, 0.05, 0.04, new THREE.MeshStandardMaterial({ color: 0xffa020, emissive: 0x663300 }), xF, lampY - 0.11, s * (W / 2 - 0.16));
    // tylne światła
    if (spec.body === 'muscle') for (let k = 0; k < 3; k++) addBox(0.07, 0.15, 0.05, tailMat, xR, yRear - 0.1, s * (W * 0.2 + k * 0.09), 'tl');
    else addBox(W * 0.3, 0.13, 0.05, tailMat, xR, yRear - 0.1, s * W * 0.3, 'tl');
  }
  switch (prof.grille) {
    case 'kidney':
      for (const s of [1, -1]) { addBox(0.15, 0.12, 0.05, darkMat, xF, lampY - 0.01, s * 0.1); addBox(0.17, 0.14, 0.03, chromeMat, xF - 0.012, lampY - 0.01, s * 0.1); }
      break;
    case 'wide': addBox(W * 0.38, 0.13, 0.05, darkMat, xF, lampY, 0); for (let k = 0; k < 3; k++) addBox(W * 0.37, 0.012, 0.055, chromeMat, xF, lampY - 0.04 + k * 0.04, 0); break;
    case 'slim': addBox(W * 0.34, 0.07, 0.05, darkMat, xF, lampY + 0.01, 0); break;
    case 'hex': addBox(0.42, 0.13, 0.05, darkMat, xF, lampY - 0.02, 0); addBox(0.45, 0.02, 0.055, chromeMat, xF, lampY + 0.05, 0); break;
    case 'muscle': addBox(W * 0.42, 0.17, 0.05, darkMat, xF, lampY - 0.02, 0); for (let k = 0; k < 4; k++) addBox(W * 0.41, 0.01, 0.055, trimMat, xF, lampY - 0.08 + k * 0.045, 0); break;
  }
  // dolne wloty i zderzaki (część "bumpF/bumpR" może odpaść)
  addBox(W * 0.62, 0.09, 0.05, darkMat, xF, ybF + 0.12, 0);
  addBox(W * 0.98, 0.07, 0.1, trimMat, xF + 0.01, ybF + 0.035, 0, 'bumpF');
  addBox(W * 0.98, 0.07, 0.1, trimMat, xR - 0.01, ybR + 0.035, 0, 'bumpR');
  // tablice rejestracyjne
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(car), roughness: 0.4 });
  const pf = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  pf.rotation.y = Math.PI / 2; pf.position.set(xF + 0.03, ybF + 0.2, 0); inner.add(pf);
  const pr = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.115), plateMat);
  pr.rotation.y = -Math.PI / 2; pr.position.set(xR - 0.03, yRear - 0.26, 0); inner.add(pr);
  // wydech
  const twin = ['e46', 'impreza', 'mustang', 'golf'].includes(car.model);
  for (const s of twin ? [1, -1] : [1]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.16, 12), chromeMat);
    ex.rotation.z = Math.PI / 2; ex.position.set(xR - 0.05, ybR + 0.05, s * W * 0.3); inner.add(ex);
  }

  // --- spoiler ---
  const spoilerStart = inner.children.length;
  const deckX = prof.deck * L, deckY = prof.deckY * H + (spec.body === 'hatch' ? 0.02 : 0.03);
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
  for (let i = spoilerStart; i < inner.children.length; i++) inner.children[i].userData.part = 'spoiler';

  // --- naklejki ---
  if (car.decal && car.decal !== 'none') {
    if (car.decal === 'stripes') {
      const smat = new THREE.MeshStandardMaterial({ color: car.decalColor, roughness: 0.35 });
      const segs = [
        [(c[3][0] + xF) / 2, xF - c[3][0] - 0.1, (prof.hood[1] * H + c[3][1]) / 2 + 0.07, -Math.atan2(c[3][1] - yFront, xF - c[3][0]) * 0.8],
        [(c[1][0] + c[2][0]) / 2, c[2][0] - c[1][0] - 0.1, c[1][1] + 0.09, 0],
      ];
      if (prof.trunkLen > 0.05) segs.push([(c[0][0] + deckX) / 2 - 0.05, c[0][0] - deckX + 0.1, prof.deckY * H + 0.09, 0]);
      for (const [x, len, y, rot] of segs) for (const z of [-0.13, 0.13]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.1, len), 0.012, 0.16), smat);
        s.position.set(x, y, z * W); s.rotation.z = rot; inner.add(s);
      }
    }
    for (const side of [-1, 1]) {
      const tex = decalTexture(car, side);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.5, L * 0.125), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.position.set(-L * 0.02, (ybF + yFront) / 2 + 0.04, side * (W / 2 + 0.012));
      if (side < 0) m.rotation.y = Math.PI;
      inner.add(m);
    }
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
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material.map) o.material.map.dispose();
    if (o.material && !SHARED.includes(o.material)) o.material.dispose();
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
