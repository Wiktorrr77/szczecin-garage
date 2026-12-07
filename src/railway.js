import * as THREE from 'three';

// Kolej: tory (podsypka, podkłady, szyny), perony, wiaty, budynek dworca Szczecin Główny i jeżdżący pociąg.

function hash(n) { const s = Math.sin(n * 91.7 + 17.3) * 43758.5453; return s - Math.floor(s); }

function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// podsypka z podkładami: u w poprzek toru (0..1 = 3.4 m), v wzdłuż (1 = 2.4 m, 4 podkłady)
function ballastTexture() {
  return canvasTex(64, 128, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let i = 0; i < w * h; i++) { const v = 95 + hash(i) * 70; d.data.set([v * 0.95, v * 0.9, v * 0.82, 255], i * 4); }
    g.putImageData(d, 0, 0);
    for (let k = 0; k < 4; k++) {
      const y = k * 32 + 8;
      g.fillStyle = '#5b4a3c'; g.fillRect(8, y, 48, 12);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(8, y + 10, 48, 2);
    }
  });
}

// cegła z oknami zakończonymi łukiem: 1 u = 4 m, 1 v = 4.5 m (jedna kondygnacja)
function stationTexture() {
  return canvasTex(256, 288, (g, w, h) => {
    g.fillStyle = '#9a4b34'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) for (let x = -((y / 6) % 2) * 8; x < w; x += 16) {
      const r = hash(x * 7 + y * 131);
      g.fillStyle = `rgb(${150 + r * 40},${70 + r * 25},${50 + r * 18})`;
      g.fillRect(x + 1, y + 1, 14, 4);
    }
    // gzyms międzykondygnacyjny
    g.fillStyle = '#e2d3b0'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 6, w, 6);
    // okno z łukiem
    const ox = 78, ow = 100, oy = 60, oh = 170;
    g.fillStyle = '#e2d3b0';
    g.beginPath(); g.moveTo(ox - 10, oy + oh + 8); g.lineTo(ox - 10, oy + ow / 2); g.arc(ox + ow / 2, oy + ow / 2, ow / 2 + 10, Math.PI, 0); g.lineTo(ox + ow + 10, oy + oh + 8); g.fill();
    const grd = g.createLinearGradient(0, oy, 0, oy + oh);
    grd.addColorStop(0, '#5f7891'); grd.addColorStop(1, '#2a3540');
    g.fillStyle = grd;
    g.beginPath(); g.moveTo(ox, oy + oh); g.lineTo(ox, oy + ow / 2); g.arc(ox + ow / 2, oy + ow / 2, ow / 2, Math.PI, 0); g.lineTo(ox + ow, oy + oh); g.fill();
    g.strokeStyle = '#ddd6c8'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(ox + ow / 2, oy); g.lineTo(ox + ow / 2, oy + oh); g.moveTo(ox, oy + 105); g.lineTo(ox + ow, oy + 105); g.stroke();
    // klucz łuku
    g.fillStyle = '#cdbb94'; g.fillRect(ox + ow / 2 - 9, oy - 14, 18, 18);
  });
}

function signTexture(text) {
  return canvasTex(1024, 96, (g, w, h) => {
    g.fillStyle = '#1d3f73'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e8edf3'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#ffffff'; g.font = 'bold 62px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 3);
  });
}

function clockFace() {
  return canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#2b2b2b'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    g.fillStyle = '#f5f1e6'; g.beginPath(); g.arc(c, c, c - 12, 0, 7); g.fill();
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      g.save(); g.translate(c + Math.sin(a) * (c - 30), c - Math.cos(a) * (c - 30)); g.rotate(a);
      g.fillRect(-4, -12, 8, i % 3 ? 16 : 26); g.restore();
    }
  });
}

// prosty kolektor geometrii (trójkąty)
class Geo {
  constructor(uv = false) { this.p = []; this.u = uv ? [] : null; }
  quad(a, b, c, d, ua, ub, uc, ud) {
    this.p.push(...a, ...b, ...c, ...a, ...c, ...d);
    if (this.u) this.u.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  }
  mesh(mat, shadow = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    if (this.u) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true; m.castShadow = shadow;
    return m;
  }
}

export function buildRailways(world, group) {
  const data = world.data, T = world.terrain;
  const ballast = new Geo(true), rails = new Geo(), plat = new Geo(true), roofs = new Geo(), pillars = new Geo();
  const tracks = [];

  // ---------- tory ----------
  (data.railways || []).forEach(([bridge, service, p], ri) => {
    const deck = world.railDeck.get(ri);
    const n = p.length / 2;
    if (n < 2) return;
    const pts = [];
    for (let i = 0; i < n - 1; i++) {
      const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3];
      const l = Math.hypot(x1 - x0, z1 - z0);
      const k = Math.max(1, Math.ceil(l / 8));
      for (let s = i ? 1 : 0; s <= k; s++) {
        const t = s / k, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
        const y = deck ? deck[i] + (deck[i + 1] - deck[i]) * t + 0.05 : T.at(x, z) + 0.04;
        pts.push([x, y, z]);
      }
    }
    tracks.push({ pts, service, bridge });
    const half = service ? 1.5 : 1.7, gauge = 0.72;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0, z0] = pts[i], [x1, y1, z1] = pts[i + 1];
      const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue;
      const nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
      const v0 = acc / 2.4, v1 = (acc + l) / 2.4; acc += l;
      const h = 0.22;
      // korona podsypki
      ballast.quad([x0 + nx * half, y0 + h, z0 + nz * half], [x1 + nx * half, y1 + h, z1 + nz * half], [x1 - nx * half, y1 + h, z1 - nz * half], [x0 - nx * half, y0 + h, z0 - nz * half],
        [0, v0], [0, v1], [1, v1], [1, v0]);
      // skarpy
      for (const s of [1, -1]) {
        const o = half + 0.6;
        ballast.quad([x0 + nx * half * s, y0 + h, z0 + nz * half * s], [x1 + nx * half * s, y1 + h, z1 + nz * half * s], [x1 + nx * o * s, y1 - 0.05, z1 + nz * o * s], [x0 + nx * o * s, y0 - 0.05, z0 + nz * o * s],
          [0.02, v0], [0.02, v1], [0.03, v1], [0.03, v0]);
      }
      // szyny
      for (const s of [1, -1]) {
        const ax = x0 + nx * gauge * s, az = z0 + nz * gauge * s, bx = x1 + nx * gauge * s, bz = z1 + nz * gauge * s;
        const rw = 0.04, top = h + 0.17;
        rails.quad([ax + nx * rw, y0 + top, az + nz * rw], [bx + nx * rw, y1 + top, bz + nz * rw], [bx - nx * rw, y1 + top, bz - nz * rw], [ax - nx * rw, y0 + top, az - nz * rw]);
        for (const q of [1, -1]) rails.quad([ax + nx * rw * q, y0 + h, az + nz * rw * q], [bx + nx * rw * q, y1 + h, bz + nz * rw * q], [bx + nx * rw * q, y1 + top, bz + nz * rw * q], [ax + nx * rw * q, y0 + top, az + nz * rw * q]);
      }
    }
  });
  const bMat = new THREE.MeshStandardMaterial({ map: ballastTexture(), roughness: 1, side: THREE.DoubleSide });
  group.add(ballast.mesh(bMat, false));
  group.add(rails.mesh(new THREE.MeshStandardMaterial({ color: 0x9da3a8, metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide }), false));

  // ---------- perony ----------
  const PH = 0.85;
  const platTop = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b9b5ad'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${hash(i) * 0.08})`; g.fillRect(hash(i * 3) * w, hash(i * 5) * h, 3, 3); }
    g.strokeStyle = 'rgba(80,80,80,0.35)'; g.lineWidth = 1;
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
  const edgeTop = new Geo(); // żółta linia bezpieczeństwa
  const addWallRing = (ring, base) => {
    const n = ring.length;
    for (let i = 0; i < n; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % n];
      const b0 = base(x0, z0), b1 = base(x1, z1);
      plat.quad([x0, b0 - 0.4, z0], [x1, b1 - 0.4, z1], [x1, b1 + PH, z1], [x0, b0 + PH, z0], [0, 0], [0.1, 0], [0.1, 0.02], [0, 0.02]);
      world.addEdge(x0, z0, x1, z1);
    }
  };
  const platRings = [];
  // tylko perony kolejowe (przy torach), nie przystanki tramwajowe
  const near = new Set();
  for (const t of tracks) for (const [x, , z] of t.pts) near.add(Math.floor(x / 20) * 100000 + Math.floor(z / 20));
  const byTrack = (x, z) => {
    const ci = Math.floor(x / 20), cj = Math.floor(z / 20);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (near.has((ci + i) * 100000 + cj + j)) return true;
    return false;
  };
  for (const [closed, p0] of data.platforms || []) {
    let p = p0;
    let mx = 0, mz = 0; for (let i = 0; i < p.length; i += 2) { mx += p[i] * 2 / p.length; mz += p[i + 1] * 2 / p.length; }
    if (!byTrack(mx, mz)) continue;
    let onRoad = 0; for (let i = 0; i < p.length; i += 2) if (world.surface(p[i], p[i + 1]) === 1) onRoad++;
    if (onRoad > p.length / 4) continue;
    if (closed) {
      if (p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p = p.slice(0, -2);
      const ring = []; for (let i = 0; i < p.length; i += 2) ring.push([p[i], p[i + 1]]);
      if (ring.length < 3) continue;
      platRings.push(ring);
    } else {
      // peron jako linia: pas 5 m
      const n = p.length / 2; if (n < 2) continue;
      const L = [], R = [];
      for (let i = 0; i < n; i++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        const dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l * 2.5, nz = dx / l * 2.5;
        L.push([p[i * 2] + nx, p[i * 2 + 1] + nz]); R.push([p[i * 2] - nx, p[i * 2 + 1] - nz]);
      }
      platRings.push(L.concat(R.reverse()));
    }
  }
  for (const ring of platRings) {
    let base = 1e9;
    for (const [x, z] of ring) base = Math.min(base, T.at(x, z));
    const top = base + PH;
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { continue; }
    for (const t of tris) for (const k of t) { plat.p.push(contour[k].x, top, contour[k].y); plat.u.push(contour[k].x / 4, contour[k].y / 4); }
    addWallRing(ring, () => base);
    for (let i = 0; i < ring.length; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
      const l = Math.hypot(x1 - x0, z1 - z0); if (l < 6) continue;
      const nx = -(z1 - z0) / l * 0.35, nz = (x1 - x0) / l * 0.35;
      const y = top + 0.015;
      edgeTop.quad([x0, y, z0], [x1, y, z1], [x1 + nx, y, z1 + nz], [x0 + nx, y, z0 + nz]);
      edgeTop.quad([x0, y, z0], [x1, y, z1], [x1 - nx, y, z1 - nz], [x0 - nx, y, z0 - nz]);
    }
  }
  group.add(plat.mesh(new THREE.MeshStandardMaterial({ map: platTop, roughness: 0.95, side: THREE.DoubleSide }), false));
  group.add(edgeTop.mesh(new THREE.MeshStandardMaterial({ color: 0xe8c21c, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }), false));

  // ---------- wiaty peronowe: dach na słupach ----------
  for (const [hTag, p0] of data.canopies || []) {
    let p = p0;
    if (p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p = p.slice(0, -2);
    const n = p.length / 2; if (n < 3) continue;
    const ring = []; for (let i = 0; i < n; i++) ring.push([p[i * 2], p[i * 2 + 1]]);
    let cx = 0, cz = 0, base = 1e9;
    for (const [x, z] of ring) { cx += x / n; cz += z / n; base = Math.min(base, T.at(x, z)); }
    const onPlat = ring.some(([x, z]) => platRings.some(r => pointIn(r, x, z)));
    const y = base + (onPlat ? PH : 0) + Math.max(3.6, Math.min(hTag || 4.2, 7));
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    let tris; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch (e) { continue; }
    for (const t of tris) for (const k of t) roofs.p.push(contour[k].x, y, contour[k].y);
    for (let i = 0; i < n; i++) {
      const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % n];
      roofs.quad([x0, y - 0.35, z0], [x1, y - 0.35, z1], [x1, y + 0.05, z1], [x0, y + 0.05, z0]);
    }
    // główna oś (PCA) i słupy co 12 m wzdłuż osi
    let sxx = 0, szz = 0, sxz = 0;
    for (const [x, z] of ring) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
    const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = Math.cos(ang), az = Math.sin(ang);
    let mn = 1e9, mx = -1e9;
    for (const [x, z] of ring) { const d = (x - cx) * ax + (z - cz) * az; mn = Math.min(mn, d); mx = Math.max(mx, d); }
    const len = mx - mn, cnt = Math.max(1, Math.round(len / 12));
    for (let k = 0; k < cnt; k++) {
      const d = mn + (k + 0.5) * len / cnt, px = cx + ax * d, pz = cz + az * d;
      if (!pointIn(ring, px, pz)) continue;
      const by = base + (onPlat ? PH : 0), r = 0.14;
      for (let s = 0; s < 6; s++) {
        const a0 = s / 6 * Math.PI * 2, a1 = (s + 1) / 6 * Math.PI * 2;
        pillars.quad([px + Math.cos(a0) * r, by, pz + Math.sin(a0) * r], [px + Math.cos(a1) * r, by, pz + Math.sin(a1) * r], [px + Math.cos(a1) * r, y - 0.3, pz + Math.sin(a1) * r], [px + Math.cos(a0) * r, y - 0.3, pz + Math.sin(a0) * r]);
      }
    }
  }
  group.add(roofs.mesh(new THREE.MeshStandardMaterial({ color: 0x5d6a72, roughness: 0.6, metalness: 0.4, side: THREE.DoubleSide })));
  group.add(pillars.mesh(new THREE.MeshStandardMaterial({ color: 0x3b5f48, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide })));

  // ---------- budynek dworca ----------
  for (const [hTag, p0, name] of data.station || []) {
    if (!/G[łl]ówny/i.test(name)) continue;
    buildStation(world, group, p0, Math.max(hTag || 0, 14), name, tracks);
  }

  // ---------- pociąg ----------
  const train = makeTrain(world, group, tracks);
  return {
    tracks,
    update(dt) { if (train) train.update(dt); },
    collide(phys, onHit) { return train ? train.collide(phys, onHit) : false; },
    train,
  };
}

function pointIn(ring, x, z) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}

function buildStation(world, group, p0, h, name, tracks) {
  const T = world.terrain;
  let p = p0;
  if (p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p = p.slice(0, -2);
  const n = p.length / 2;
  const ring = []; for (let i = 0; i < n; i++) ring.push([p[i * 2], p[i * 2 + 1]]);
  let area = 0; for (let i = 0; i < n; i++) { const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % n]; area += x0 * z1 - x1 * z0; }
  const ccw = area > 0; // w (x,z): ccw => normalna zewnętrzna = (dz, -dx)
  let tMin = 1e9, tSum = 0;
  for (const [x, z] of ring) { const t = T.at(x, z); tMin = Math.min(tMin, t); tSum += t; }
  const y0 = tMin - 0.5, yT = tSum / n + h;
  const walls = new Geo(true), trim = new Geo(), roof = new Geo();
  let acc = 0;
  const outN = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0) || 1; const nx = (z1 - z0) / l, nz = -(x1 - x0) / l; return ccw ? [nx, nz] : [-nx, -nz]; };
  // punkty torów do wyboru elewacji frontowej
  const trackPts = [];
  for (const t of tracks) for (let i = 0; i < t.pts.length; i += 3) trackPts.push(t.pts[i]);
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % n];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const [nx, nz] = outN(x0, z0, x1, z1);
    walls.quad([x0, y0, z0], [x1, y0, z1], [x1, yT, z1], [x0, yT, z0], [acc / 4, (y0 - yT) / 4.5], [(acc + len) / 4, (y0 - yT) / 4.5], [(acc + len) / 4, 0], [acc / 4, 0]);
    acc += len;
    world.addEdge(x0, z0, x1, z1);
    void len;
    // gzyms i attyka
    const o = 0.35;
    trim.quad([x0 + nx * o, yT - 0.9, z0 + nz * o], [x1 + nx * o, yT - 0.9, z1 + nz * o], [x1 + nx * o, yT + 0.6, z1 + nz * o], [x0 + nx * o, yT + 0.6, z0 + nz * o]);
    trim.quad([x0, yT - 0.9, z0], [x1, yT - 0.9, z1], [x1 + nx * o, yT - 0.9, z1 + nz * o], [x0 + nx * o, yT - 0.9, z0 + nz * o]);
    trim.quad([x0, y0, z0], [x1, y0, z1], [x1 + nx * 0.2, y0, z1 + nz * 0.2], [x0 + nx * 0.2, y0, z0 + nz * 0.2]);
    trim.quad([x0 + nx * 0.2, y0, z0 + nz * 0.2], [x1 + nx * 0.2, y0, z1 + nz * 0.2], [x1 + nx * 0.2, tMin + 1.1, z1 + nz * 0.2], [x0 + nx * 0.2, tMin + 1.1, z0 + nz * 0.2]);
  }
  // dach: płaski + lekko spadzisty pas wzdłuż obrysu
  const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
  try { for (const t of THREE.ShapeUtils.triangulateShape(contour, [])) for (const k of t) roof.p.push(contour[k].x, yT + 0.3, contour[k].y); } catch (e) { /* skip */ }
  const brick = new THREE.MeshStandardMaterial({ map: stationTexture(), roughness: 0.92, side: THREE.DoubleSide });
  group.add(walls.mesh(brick));
  group.add(trim.mesh(new THREE.MeshStandardMaterial({ color: 0xe2d3b0, roughness: 0.85, side: THREE.DoubleSide })));
  group.add(roof.mesh(new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.8, side: THREE.DoubleSide })));
  // fasada: oś główna budynku (PCA), strona odwrócona od torów
  let cx = 0, cz = 0; for (const [x, z] of ring) { cx += x / n; cz += z / n; }
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of ring) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz), ax = Math.cos(ang), az = Math.sin(ang);
  let nx = -az, nz = ax;
  const far = (px, pz) => { let d = 1e9; for (const [tx, , tz] of trackPts) d = Math.min(d, (tx - px) ** 2 + (tz - pz) ** 2); return d; };
  if (far(cx - nx * 40, cz - nz * 40) > far(cx + nx * 40, cz + nz * 40)) { nx = -nx; nz = -nz; }
  let amin = 1e9, amax = -1e9; for (const [x, z] of ring) { const d = (x - cx) * ax + (z - cz) * az; amin = Math.min(amin, d); amax = Math.max(amax, d); }
  const amid = (amin + amax) / 2;
  let bestN = -1e9, mx = cx, mz = cz;
  for (let i = 0; i < n; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % n];
    for (let k = 0; k <= 8; k++) {
      const x = x0 + (x1 - x0) * k / 8, z = z0 + (z1 - z0) * k / 8;
      const da = (x - cx) * ax + (z - cz) * az - amid;
      if (Math.abs(da) > 8) continue;
      const dn = (x - cx) * nx + (z - cz) * nz;
      if (dn > bestN) { bestN = dn; mx = cx + ax * (amid) + nx * dn; mz = cz + az * (amid) + nz * dn; }
    }
  }
  const len = amax - amin, rot = Math.atan2(nx, nz);
  const facade = new THREE.Group();
  facade.position.set(mx, 0, mz); facade.rotation.y = rot; // lokalnie +z = na zewnątrz
  group.add(facade);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(7, yT + 9 - y0, 7), brick.clone());
  tower.material.map = tower.material.map.clone(); tower.material.map.repeat.set(7 / 4, (yT + 9 - y0) / 4.5); tower.material.map.needsUpdate = true;
  tower.position.set(0, (yT + 9 + y0) / 2, 0.6 - 3.5 + 0.9); tower.castShadow = true; facade.add(tower);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(5.6, 4.5, 4), new THREE.MeshStandardMaterial({ color: 0x3f6b5e, roughness: 0.5, metalness: 0.4 }));
  cap.rotation.y = Math.PI / 4; cap.position.set(0, yT + 9 + 2.25, tower.position.z); facade.add(cap);
  const capTrim = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.8, 7.6), new THREE.MeshStandardMaterial({ color: 0xe2d3b0, roughness: 0.85 }));
  capTrim.position.set(0, yT + 9, tower.position.z); facade.add(capTrim);
  // zegar (tarcza + wskazówki ustawiane wg czasu rzeczywistego)
  const clock = new THREE.Group();
  clock.position.set(0, yT + 5.5, tower.position.z + 3.52); facade.add(clock);
  const face = new THREE.Mesh(new THREE.CircleGeometry(2, 40), new THREE.MeshStandardMaterial({ map: clockFace(), roughness: 0.5, emissive: 0x222018 }));
  clock.add(face);
  const handMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const hourH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.05), handMat); hourH.geometry.translate(0, 0.45, 0.04);
  const minH = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.6, 0.05), handMat); minH.geometry.translate(0, 0.7, 0.07);
  clock.add(hourH, minH);
  const now = new Date();
  minH.rotation.z = -now.getMinutes() / 60 * Math.PI * 2;
  hourH.rotation.z = -((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2;
  // napis SZCZECIN GŁÓWNY
  const sw = Math.min(len * 0.8, 26);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, sw * 96 / 1024), new THREE.MeshStandardMaterial({ map: signTexture(name.toUpperCase()), roughness: 0.6, emissive: 0x0a1630 }));
  sign.position.set(len > 40 ? -sw / 2 - 5 : 0, yT - 2.2, 0.45 + (len > 40 ? 0 : 4.1)); facade.add(sign);
  if (len > 40) { const s2 = sign.clone(); s2.position.x = sw / 2 + 5; facade.add(s2); }
  // wejście: przeszklone drzwi i daszek
  const door = new THREE.Mesh(new THREE.BoxGeometry(5, 3.4, 0.2), new THREE.MeshStandardMaterial({ color: 0x324756, roughness: 0.1, metalness: 0.6 }));
  door.position.set(0, tMin + 1.7, tower.position.z + 3.55); facade.add(door);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 3), new THREE.MeshStandardMaterial({ color: 0x2e3a40, metalness: 0.6, roughness: 0.4 }));
  canopy.position.set(0, tMin + 4, tower.position.z + 5); canopy.castShadow = true; facade.add(canopy);
  // kolizja wieży
  const wx = v => [mx + Math.cos(rot) * v[0] + Math.sin(rot) * v[1], mz - Math.sin(rot) * v[0] + Math.cos(rot) * v[1]];
  const tz = tower.position.z, c = [wx([-3.5, tz - 3.5]), wx([3.5, tz - 3.5]), wx([3.5, tz + 3.5]), wx([-3.5, tz + 3.5])];
  for (let i = 0; i < 4; i++) world.addEdge(c[i][0], c[i][1], c[(i + 1) % 4][0], c[(i + 1) % 4][1]);
  world.stationFront = { x: mx + nx * 25, z: mz + nz * 25, h: Math.atan2(-nx, -nz) };
}

// ---------- pociąg kursujący wahadłowo po torze przez dworzec ----------
function makeTrain(world, group, tracks) {
  const st = (world.data.station || []).find(s => /G[łl]ówny/i.test(s[2]));
  let sx = 100, sz = 1250;
  if (st) { let a = 0, b = 0; const n = st[1].length / 2; for (let i = 0; i < n; i++) { a += st[1][i * 2] / n; b += st[1][i * 2 + 1] / n; } sx = a; sz = b; }
  // najdłuższy tor szlakowy przechodzący blisko dworca
  let best = null, bestL = 0;
  for (const t of tracks) {
    if (t.service || t.pts.length < 10) continue;
    let near = 1e9, L = 0;
    for (let i = 0; i < t.pts.length; i++) {
      near = Math.min(near, Math.hypot(t.pts[i][0] - sx, t.pts[i][2] - sz));
      if (i) L += Math.hypot(t.pts[i][0] - t.pts[i - 1][0], t.pts[i][2] - t.pts[i - 1][2]);
    }
    const score = near < 250 ? L : L * 0.2;
    if (score > bestL) { bestL = score; best = t; }
  }
  if (!best) return null;
  const P = best.pts, cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][2] - P[i - 1][2]));
  const L = cum[cum.length - 1];
  const at = s => {
    s = Math.max(0, Math.min(L, s));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const t = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
    const a = P[lo], b = P[hi];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.43, a[2] + (b[2] - a[2]) * t];
  };
  // wagony: lokomotywa + 4 wagony (ogólne barwy, bez logo)
  const units = [];
  const winTex = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#e9ecef'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1f3b66'; g.fillRect(0, 40, w, 24);
    g.fillStyle = '#c62f2f'; g.fillRect(0, 36, w, 4);
    g.fillStyle = '#26323c'; for (let x = 8; x < w; x += 42) g.fillRect(x, 12, 32, 18);
  });
  const bodyMat = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.45, metalness: 0.2 });
  const plain = new THREE.MeshStandardMaterial({ color: 0x1f3b66, roughness: 0.5, metalness: 0.2 });
  const under = new THREE.MeshStandardMaterial({ color: 0x222426, roughness: 0.8 });
  const roofM = new THREE.MeshStandardMaterial({ color: 0x8d949a, roughness: 0.6, metalness: 0.4 });
  const mkUnit = (len, loco) => {
    const g = new THREE.Group();
    const mats = [plain, plain, roofM, under, loco ? plain : bodyMat, loco ? plain : bodyMat];
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.85, 3.2, len), mats);
    body.position.y = 2.25; body.castShadow = true; g.add(body);
    // boki: tekstura okien na bokach (px/nx to x); BoxGeometry kolejność: +x,-x,+y,-y,+z,-z
    body.material = [loco ? plain : bodyMat, loco ? plain : bodyMat, roofM, under, plain, plain];
    if (!loco) body.geometry.attributes.uv.array.forEach((v, i, a) => { if (i < 16 && i % 2 === 0) a[i] = v * len / 6; });
    const bog = new THREE.BoxGeometry(2.4, 0.7, 2.6);
    for (const s of [1, -1]) { const b = new THREE.Mesh(bog, under); b.position.set(0, 0.45, s * (len / 2 - 3)); g.add(b); }
    if (loco) {
      for (const s of [1, -1]) {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 0.1), new THREE.MeshStandardMaterial({ color: 0x1b242c, roughness: 0.1, metalness: 0.5 }));
        cab.position.set(0, 3.0, s * (len / 2 + 0.02)); g.add(cab);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.35, 0.1), new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.5 }));
        stripe.position.set(0, 1.4, s * (len / 2 + 0.03)); g.add(stripe);
        for (const q of [1, -1]) {
          const l = new THREE.Mesh(new THREE.CircleGeometry(0.14, 12), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff2cc, emissiveIntensity: 2 }));
          l.position.set(q * 0.9, 1.0, s * (len / 2 + 0.09)); if (s < 0) l.rotation.y = Math.PI; g.add(l);
        }
      }
      const panto = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 0.1), roofM); panto.position.set(0, 4.1, 2); g.add(panto);
    }
    group.add(g);
    return { g, len };
  };
  units.push(mkUnit(17, true));
  for (let i = 0; i < 4; i++) units.push(mkUnit(24.5, false));
  const trainLen = units.reduce((a, u) => a + u.len + 0.8, 0);
  if (L < trainLen + 80) { for (const u of units) group.remove(u.g); return null; }
  let s = trainLen + 5, dir = 1, v = 0, wait = 4;
  const VMAX = 17, ACC = 0.8;
  const place = () => {
    let off = 0;
    for (const u of units) {
      const f = s - dir * off, r = s - dir * (off + u.len);
      const a = at(f), b = at(r);
      u.g.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.2, (a[2] + b[2]) / 2);
      u.g.rotation.y = Math.atan2(a[0] - b[0], a[2] - b[2]);
      u.g.rotation.x = 0;
      u.f = a; u.r = b;
      off += u.len + 0.8;
    }
  };
  place();
  return {
    units,
    get speed() { return v; },
    update(dt) {
      if (wait > 0) { wait -= dt; v = 0; place(); return; }
      const remain = dir > 0 ? L - 5 - s : s - 5;
      const vTarget = Math.min(VMAX, Math.sqrt(Math.max(0, 2 * ACC * remain)));
      v += Math.max(-ACC * 2 * dt, Math.min(ACC * dt, vTarget - v));
      s += dir * Math.max(0, v) * dt;
      if (remain < 0.5) { // koniec trasy: postój i powrót (skład wahadłowy)
        s -= dir * trainLen; dir = -dir; v = 0; wait = 12;
      }
      place();
    },
    // kolizja z graczem: segment wagonu vs okrąg auta
    collide(phys, onHit) {
      let hit = false;
      for (const u of units) {
        if (!u.f) continue;
        if (Math.abs(phys.y - u.f[1]) > 3) continue;
        const [ax, , az] = u.f, [bx, , bz] = u.r;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        let t = ((phys.x - ax) * dx + (phys.z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
        const cx = ax + dx * t, cz = az + dz * t;
        const ox = phys.x - cx, oz = phys.z - cz, d = Math.hypot(ox, oz), R = 1.45 + phys.wid / 2 + 0.3;
        if (d < R && d > 1e-4) {
          const nx = ox / d, nz = oz / d;
          phys.x += nx * (R - d); phys.z += nz * (R - d);
          const l = Math.sqrt(l2), tvx = -dir * dx / l * v, tvz = -dir * dz / l * v;
          const rel = (phys.vx - tvx) * nx + (phys.vz - tvz) * nz;
          if (rel < 0) {
            phys.applyImpulse(phys.x - nx * phys.wid / 2, phys.z - nz * phys.wid / 2, nx, nz, 0.25, 0, tvx, tvz);
            if (onHit) onHit(Math.abs(rel), nx, nz);
          }
          hit = true;
        }
      }
      return hit;
    },
  };
}
