import * as THREE from 'three';
import { CARS, newCar } from './cars.js';
import { buildCar } from './carModel.js';

// Wyścigi - punkty trasy opisane nazwami ulic z OpenStreetMap
export const RACES = [
  {
    id: 'waly', name: 'Sprint na Wały Chrobrego', type: 'sprint', reward: 1200, ai: 0.82,
    desc: 'Z placu Grunwaldzkiego aleją Jana Pawła II nad samą Odrę.',
    via: ['Plac Grunwaldzki', 'Aleja Papieża Jana Pawła II', 'Plac Żołnierza Polskiego', 'Wały Chrobrego'],
  },
  {
    id: 'gwiazdy', name: 'Pętla Gwiaździsta', type: 'loop', laps: 2, reward: 2200, ai: 0.88,
    desc: 'Dookoła placów Śródmieścia: Grunwaldzki, Zwycięstwa, Rodła.',
    via: ['Plac Rodła', 'Aleja Wyzwolenia', 'Plac Grunwaldzki', 'Aleja Niepodległości', 'Plac Zwycięstwa', 'Plac Brama Portowa'],
  },
  {
    id: 'blonia', name: 'Jasne Błonia', type: 'loop', laps: 1, reward: 3000, ai: 0.92,
    desc: 'Pod Urząd Miasta i z powrotem Aleją Wojska Polskiego.',
    via: ['Plac Grunwaldzki', 'Aleja Papieża Jana Pawła II', 'Plac Armii Krajowej', 'Aleja Wojska Polskiego', 'Plac Szarych Szeregów'],
  },
  {
    id: 'zamkowa', name: 'Trasa Zamkowa', type: 'sprint', reward: 4000, ai: 0.95,
    desc: 'Przez most nad Odrą na Łasztownię i dalej na wschód.',
    via: ['Plac Żołnierza Polskiego', 'Wały Chrobrego', 'Trasa Zamkowa im. Piotra Zaremby', 'Energetyków'],
  },
  {
    id: 'wielka', name: 'Wielka Pętla Szczecina', type: 'loop', laps: 1, reward: 7000, ai: 1.0,
    desc: 'Najdłuższa trasa: Piastów, Wojska Polskiego, Wyzwolenia, Matejki, Kolumba.',
    via: ['Aleja Piastów', 'Aleja Wojska Polskiego', 'Aleja Wyzwolenia', 'Jana Matejki', 'Księdza kardynała Stefana Wyszyńskiego', 'Krzysztofa Kolumba', 'Aleja Piastów'],
  },
];

const AI_MODELS = ['golf', 'e46', 'impreza', 'mustang', 'polonez'];
const AI_COLORS = ['#e8e8e8', '#111111', '#2e8b3e', '#7a1fa2', '#ff5a1f', '#00b4c8'];

// zamienia ścieżkę węzłów w gęstą polilinię
function densify(pts, step = 4) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(l / step));
    for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * k / n, z: a.z + (b.z - a.z) * k / n });
  }
  out.push({ x: pts[pts.length - 1].x, y: pts[pts.length - 1].y || 0, z: pts[pts.length - 1].z });
  // wygładzenie
  for (let it = 0; it < 3; it++) for (let i = 1; i < out.length - 1; i++) {
    out[i].x = (out[i - 1].x + out[i].x * 2 + out[i + 1].x) / 4;
    out[i].z = (out[i - 1].z + out[i].z * 2 + out[i + 1].z) / 4;
  }
  let s = 0;
  out[0].s = 0;
  for (let i = 1; i < out.length; i++) { s += Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z); out[i].s = s; }
  return out;
}

export function buildRoute(world, race) {
  if (race._route) return race._route;
  const nodes = [];
  let prevC = null;
  for (const name of race.via) {
    const c = world.streetCenter(name);
    if (!c) continue;
    // punkt ulicy najbliższy poprzedniemu punktowi (płynniejsza trasa), w przeciwnym razie środek ulicy
    let n = world.nearestNode(c[0], c[1], name);
    if (prevC && name !== race.via[0]) {
      const mid = world.nearestNode((c[0] * 2 + prevC[0]) / 3, (c[1] * 2 + prevC[1]) / 3, name);
      if (mid) n = mid;
    }
    if (n) { nodes.push(n); prevC = [n.x, n.z]; }
  }
  if (race.type === 'loop') nodes.push(nodes[0]);
  let path = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    if (nodes[i] === nodes[i + 1]) continue;
    const p = world.shortestPath(nodes[i], nodes[i + 1]);
    if (!p) continue;
    path = path.concat(i && path.length ? p.slice(1) : p);
  }
  // usuń "zawrotki" (A-B-A)
  for (let k = 0; k < 3; k++) for (let i = 1; i < path.length - 1; i++) if (path[i - 1] === path[i + 1]) { path.splice(i, 2); i = Math.max(0, i - 2); }
  const line = densify(path, 4);
  // punkty kontrolne co ~110 m
  const cps = [];
  let next = 60;
  for (let i = 1; i < line.length; i++) {
    if (line[i].s >= next || i === line.length - 1) {
      const a = line[Math.max(0, i - 2)], b = line[Math.min(line.length - 1, i + 2)];
      cps.push({ x: line[i].x, y: line[i].y, z: line[i].z, h: Math.atan2(b.x - a.x, b.z - a.z), s: line[i].s, i });
      next = line[i].s + 110;
    }
  }
  const length = line[line.length - 1].s;
  race._route = { line, cps, length };
  return race._route;
}

export class Race {
  constructor(game, race, playerCar) {
    this.game = game;
    this.def = race;
    this.route = buildRoute(game.world, race);
    this.laps = race.type === 'loop' ? race.laps : 1;
    this.totalCps = this.route.cps.length * this.laps;
    this.cpIndex = 0; // ile punktów zaliczono
    this.time = 0;
    this.countdown = 3.5;
    this.finished = false;
    this.playerCar = playerCar;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.buildGates();
    this.buildRouteLine();
    this.spawnAI();
  }

  buildGates() {
    const mat = new THREE.MeshBasicMaterial({ color: 0x2fd0ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    const fin = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    const postMat = new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0x996600 });
    this.gates = [];
    for (let k = 0; k < 2; k++) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(14, 5), k === 0 ? mat : mat.clone());
      ring.position.y = 2.5; g.add(ring);
      for (const s of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 6, 0.4), postMat);
        p.position.set(s * 7, 3, 0); g.add(p);
      }
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2, 4), postMat);
      arrow.rotation.x = Math.PI; arrow.position.y = 8; g.add(arrow);
      g.userData = { ring, arrow };
      this.group.add(g);
      this.gates.push(g);
    }
    this.finMat = fin;
    this.updateGates();
  }

  buildRouteLine() {
    const pts = this.route.line.map(p => new THREE.Vector3(p.x, (p.y || 0) + 0.15, p.z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    this.group.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x2fd0ff, transparent: true, opacity: 0.5 })));
  }

  updateGates() {
    const cps = this.route.cps;
    for (let k = 0; k < 2; k++) {
      const idx = this.cpIndex + k;
      const g = this.gates[k];
      if (idx >= this.totalCps) { g.visible = false; continue; }
      g.visible = true;
      const cp = cps[idx % cps.length];
      g.position.set(cp.x, cp.y || 0, cp.z);
      g.rotation.y = cp.h;
      const last = idx === this.totalCps - 1;
      g.userData.ring.material = last ? this.finMat : g.userData.ring.material;
      g.userData.ring.material.opacity = k === 0 ? (last ? 0.6 : 0.4) : 0.15;
      g.scale.setScalar(k === 0 ? 1 : 0.8);
    }
  }

  spawnAI() {
    this.ai = [];
    const line = this.route.line;
    const start = line[0], dir = Math.atan2(line[3].x - start.x, line[3].z - start.z);
    // siatka startowa
    const fx = Math.sin(dir), fz = Math.cos(dir), rx = -fz, rz = fx;
    const slots = [[0, -2.2], [0, 2.2], [-8, -2.2], [-8, 2.2]];
    const pSlot = slots[3];
    this.playerStart = { x: start.x + fx * pSlot[0] + rx * pSlot[1], z: start.z + fz * pSlot[0] + rz * pSlot[1], h: dir, y: start.y };
    for (let i = 0; i < 3; i++) {
      const model = AI_MODELS[(i + this.def.id.length) % AI_MODELS.length];
      const car = newCar(model, 'ai' + i);
      car.paint = AI_COLORS[(i * 2 + this.def.reward) % AI_COLORS.length];
      car.rim = ['steel', 'five', 'steel', 'multi'][(i + this.def.reward) % 4];
      car.decal = 'number'; car.number = i + 2;
      car.spoiler = i === 1 ? 'wing' : car.spoiler;
      const mesh = buildCar(car);
      this.group.add(mesh);
      const [o, l] = slots[i];
      const spec = CARS[model];
      const skill = this.def.ai * (0.93 + i * 0.035);
      this.ai.push({
        mesh, car, s: o, lane: l, laneTarget: (i - 1) * 2.2, v: 0, skill,
        accel: Math.min(7, 2 + spec.power / spec.mass * 30), vmax: 26 + spec.power / 9, lap: 0, done: false, finishTime: 0,
      });
    }
  }

  // maksymalna prędkość wynikająca z krzywizny trasy przed nami
  curveSpeed(s) {
    const line = this.route.line;
    const L = this.route.length;
    let minV = 60;
    for (let d = 10; d <= 70; d += 15) {
      const a = this.pointAt(s + d), b = this.pointAt(s + d + 12), c = this.pointAt(s + d - 12);
      const h1 = Math.atan2(a.x - c.x, a.z - c.z), h2 = Math.atan2(b.x - a.x, b.z - a.z);
      let dh = Math.abs(h2 - h1); if (dh > Math.PI) dh = 2 * Math.PI - dh;
      const R = 12 / Math.max(0.01, dh);
      const v = Math.sqrt(9.0 * R) + d * 0.35;
      minV = Math.min(minV, v);
    }
    void line; void L;
    return minV;
  }

  pointAt(s) {
    const line = this.route.line, L = this.route.length;
    if (this.def.type === 'loop') { s = ((s % L) + L) % L; } else s = Math.max(0, Math.min(L, s));
    // wyszukiwanie binarne
    let lo = 0, hi = line.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (line[m].s <= s) lo = m; else hi = m; }
    const a = line[lo], b = line[hi];
    const t = (s - a.s) / ((b.s - a.s) || 1);
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
  }

  update(dt, phys) {
    if (this.countdown > 0) {
      this.countdown -= dt;
      for (const a of this.ai) this.placeAI(a);
      return;
    }
    if (!this.finished) this.time += dt;
    const total = this.route.length * this.laps;
    // gracz: punkty kontrolne
    if (!this.finished) {
      const cps = this.route.cps;
      const cp = cps[this.cpIndex % cps.length];
      if (Math.hypot(phys.x - cp.x, phys.z - cp.z) < 13) {
        this.cpIndex++;
        this.game.audio.beep(this.cpIndex >= this.totalCps ? 1200 : 880);
        if (this.cpIndex >= this.totalCps) {
          this.finished = true;
          this.playerPlace = 1 + this.ai.filter(a => a.done).length;
          this.game.onRaceFinish(this);
        }
        this.updateGates();
      }
    }
    // AI
    const pProg = this.playerProgressExact(phys);
    for (const a of this.ai) {
      if (a.done) { a.v = Math.max(0, a.v - 8 * dt); a.s += a.v * dt; this.placeAI(a); continue; }
      let target = Math.min(a.vmax, this.curveSpeed(a.s)) * a.skill;
      // gumka: delikatnie dopasowanie do gracza
      const gap = a.s - pProg;
      if (gap > 80) target *= 0.92; else if (gap < -120) target *= 1.08;
      if (a.v < target) a.v = Math.min(target, a.v + a.accel * dt);
      else a.v = Math.max(target, a.v - 12 * dt);
      // kolizja z graczem
      const p = this.pointAt(a.s);
      const dx = phys.x - p.x, dz = phys.z - p.z, d = Math.abs((p.y || 0) - phys.y) > 2.5 ? 1e9 : Math.hypot(dx, dz);
      if (d < 2.6 && d > 0.01) {
        const push = (2.6 - d);
        phys.x += dx / d * push * 0.7; phys.z += dz / d * push * 0.7;
        const vn = (phys.vx * dx + phys.vz * dz) / d;
        if (vn < 0) { phys.vx -= vn * dx / d * 1.2; phys.vz -= vn * dz / d * 1.2; phys.syncLocalVel(); }
        a.v *= 0.97;
      }
      a.s += a.v * dt;
      // omijanie ruchu ulicznego: zmiana pasa albo hamowanie
      const tr = this.game.traffic;
      if (tr) {
        const q = this.pointAt(a.s + 4);
        const hx = q.x - p.x, hz = q.z - p.z, hl = Math.hypot(hx, hz) || 1;
        const fx = hx / hl, fz = hz / hl, rx = -fz, rz = fx;
        const ax = p.x + rx * a.lane, az = p.z + rz * a.lane;
        for (const c of tr.cars) {
          if (c.state === 'off') continue;
          const ox = c.x - ax, oz = c.z - az;
          const fwd = ox * fx + oz * fz;
          if (fwd < 0 || fwd > 28) continue;
          const lat = ox * rx + oz * rz;
          if (Math.abs(lat) < 2.4) {
            a.laneTarget = lat > 0 ? Math.max(-4, a.lane - 3.2) : Math.min(4, a.lane + 3.2);
            if (fwd < 9) a.v = Math.min(a.v, Math.max(c.speed, 4));
          }
        }
      }
      a.lane += (a.laneTarget - a.lane) * Math.min(1, dt * 1.5);
      if (Math.random() < dt * 0.2) a.laneTarget = (Math.random() - 0.5) * 3;
      if (a.s >= total) { a.done = true; a.finishTime = this.time; }
      this.placeAI(a, dt);
    }
  }

  playerProgressExact(phys) {
    const cps = this.route.cps, n = cps.length, L = this.route.length;
    const idx = Math.min(this.cpIndex, this.totalCps - 1);
    const gs = k => Math.floor(k / n) * L + cps[k % n].s;
    const next = cps[idx % n], nextS = gs(idx);
    const prev = idx > 0 ? cps[(idx - 1) % n] : this.route.line[0];
    const prevS = idx > 0 ? gs(idx - 1) : 0;
    const dPrev = Math.hypot(phys.x - prev.x, phys.z - prev.z), dNext = Math.hypot(phys.x - next.x, phys.z - next.z);
    return prevS + (nextS - prevS) * (dPrev / ((dPrev + dNext) || 1));
  }

  placeAI(a, dt = 0) {
    const p = this.pointAt(a.s), q = this.pointAt(a.s + 3);
    const h = Math.atan2(q.x - p.x, q.z - p.z);
    const rx = -Math.cos(h), rz = Math.sin(h);
    a.mesh.position.set(p.x + rx * a.lane, p.y, p.z + rz * a.lane);
    a.y = p.y;
    a.mesh.rotation.y = h;
    const ud = a.mesh.userData;
    for (const w of ud.wheels) w.rotation.x += a.v * dt / ud.wheelR;
  }

  position(phys) {
    if (this.finished) return this.playerPlace;
    const pp = this.playerProgressExact(phys);
    return 1 + this.ai.filter(a => a.done || a.s > pp).length;
  }

  dispose() {
    this.game.scene.remove(this.group);
    this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
}
