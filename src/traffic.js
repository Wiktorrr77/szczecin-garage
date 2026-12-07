import * as THREE from 'three';
import { CARS, newCar } from './cars.js';
import { buildSimpleCarGeometry } from './carModel.js';

// Ruch uliczny: auta jeżdżące po grafie ulic prawym pasem, hamujące przed przeszkodami.
const MODELS = ['polonez', 'golf', 'e46', 'impreza', 'mustang'];
const COLORS = ['#e8e8e8', '#9aa3ad', '#111111', '#1d3f7a', '#8b1a1a', '#2e5a3a', '#c9b98a', '#f0f0f0', '#5a6670', '#b03a2e'];
const MASS = 1300;

export class Traffic {
  constructor(world, scene, count = 40) {
    this.world = world;
    this.scene = scene;
    this.count = count;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 });
    this.templates = [];
    let k = 0;
    for (const m of MODELS) for (let i = 0; i < 3; i++) {
      const car = newCar(m, 't');
      car.paint = COLORS[(k * 3 + i) % COLORS.length];
      car.rim = 'steel'; car.spoiler = 'none'; car.tint = 0.4;
      this.templates.push({ geo: buildSimpleCarGeometry(car), len: CARS[m].len, wid: CARS[m].wid });
      k++;
    }
    this.cars = [];
    for (let i = 0; i < count; i++) {
      const tpl = this.templates[i % this.templates.length];
      const mesh = new THREE.Mesh(tpl.geo, this.mat);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      this.cars.push({ mesh, len: tpl.len, wid: tpl.wid, state: 'off', x: 0, z: 0, h: 0, speed: 0, vx: 0, vz: 0, r: 0 });
    }
    this.enabled = true;
  }

  setEnabled(on) {
    this.enabled = on;
    for (const c of this.cars) { c.state = 'off'; c.mesh.visible = false; }
  }

  spawn(c, px, pz, near = false) {
    const nodes = this.world.mainComp;
    for (let tries = 0; tries < 40; tries++) {
      const n = nodes[(Math.random() * nodes.length) | 0];
      const d = Math.hypot(n.x - px, n.z - pz);
      if (d < (near ? 40 : 140) || d > 380) continue;
      if (!n.adj.length) continue;
      const [nid, len, w] = n.adj[(Math.random() * n.adj.length) | 0];
      if (len < 3) continue;
      // nie blisko innych aut
      if (this.cars.some(o => o !== c && o.state !== 'off' && Math.hypot(o.x - n.x, o.z - n.z) < 12)) continue;
      c.a = n; c.b = this.world.nodes[nid]; c.len = len; c.w = w; c.t = 0;
      c.state = 'drive'; c.speed = 6; c.cruise = (w >= 12 ? 13.5 : w >= 9 ? 11 : 8) * (0.85 + Math.random() * 0.3);
      this.place(c, true);
      c.mesh.visible = true;
      return true;
    }
    return false;
  }

  nextEdge(c) {
    const b = c.b;
    let opts = b.adj.filter(([id]) => id !== c.a.id);
    if (!opts.length) opts = b.adj;
    // preferuj jazdę prosto
    const dirIn = Math.atan2(c.b.x - c.a.x, c.b.z - c.a.z);
    opts = opts.map(o => {
      const m = this.world.nodes[o[0]];
      let d = Math.atan2(m.x - b.x, m.z - b.z) - dirIn; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      return [o, 1 + Math.cos(d) * 1.5 + Math.random()];
    }).sort((p, q) => q[1] - p[1]);
    const [nid, len, w] = opts[0][0];
    c.a = b; c.b = this.world.nodes[nid]; c.len = len; c.w = w;
  }

  place(c, snap) {
    const dx = (c.b.x - c.a.x) / c.len, dz = (c.b.z - c.a.z) / c.len;
    const lane = Math.min(3.4, Math.max(1.4, c.w / 4));
    const tx = c.a.x + dx * c.t - dz * lane, tz = c.a.z + dz * c.t + dx * lane;
    const th = Math.atan2(dx, dz);
    c.y = (c.a.y || 0) + ((c.b.y || 0) - (c.a.y || 0)) * Math.min(1, c.t / c.len);
    c.pitch = Math.atan2((c.b.y || 0) - (c.a.y || 0), c.len);
    if (snap) { c.x = tx; c.z = tz; c.h = th; }
    else {
      c.x += (tx - c.x) * 0.25; c.z += (tz - c.z) * 0.25;
      let d = th - c.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      c.h += d * 0.15;
    }
    c.vx = Math.sin(c.h) * c.speed; c.vz = Math.cos(c.h) * c.speed;
  }

  update(dt, phys, onCrash) {
    if (!this.enabled) return;
    const px = phys.x, pz = phys.z;
    for (const c of this.cars) {
      if (c.state === 'off') { this.spawn(c, px, pz, false); continue; }
      const dist = Math.hypot(c.x - px, c.z - pz);
      if (dist > 460 || (c.state === 'crashed' && c.timer > 25 && dist > 60)) { c.state = 'off'; c.mesh.visible = false; continue; }
      if (c.state === 'drive') {
        let target = c.cruise;
        // zwalnianie przed skrzyżowaniem
        const toEnd = c.len - c.t;
        if (c.b.adj.length >= 3 && toEnd < 14) target = Math.min(target, 5 + toEnd * 0.4);
        // przeszkody przed autem (inne auta i gracz)
        const fx = Math.sin(c.h), fz = Math.cos(c.h);
        const check = (ox, oz) => {
          const rx = ox - c.x, rz = oz - c.z;
          const fwd = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx);
          if (fwd > 0 && fwd < 22 && lat < 2.6) target = Math.min(target, Math.max(0, (fwd - 6.5) * 0.9));
        };
        for (const o of this.cars) if (o !== c && o.state !== 'off' && Math.abs(o.x - c.x) < 25 && Math.abs(o.z - c.z) < 25) check(o.x, o.z);
        check(px, pz);
        c.speed += Math.max(-8 * dt, Math.min(2.5 * dt, target - c.speed));
        c.t += c.speed * dt;
        let guard = 0;
        while (c.t >= c.len && guard++ < 5) { c.t -= c.len; this.nextEdge(c); }
        this.place(c, false);
      } else {
        // auto rozbite: ślizg z tarciem
        c.timer += dt;
        const v = Math.hypot(c.vx, c.vz);
        if (v > 0) { const nv = Math.max(0, v - 7 * dt); c.vx *= nv / v; c.vz *= nv / v; }
        c.x += c.vx * dt; c.z += c.vz * dt;
        c.h += c.r * dt; c.r *= Math.max(0, 1 - 2.5 * dt);
        const push = this.world.collideCircle(c.x, c.z, c.wid * 0.55);
        if (push) { c.x += push[0]; c.z += push[1]; c.vx *= 0.5; c.vz *= 0.5; }
      }
      if (c.state === 'crashed' || c.y === undefined) c.y = this.world.groundY(c.x, c.z, c.y);
      c.mesh.position.set(c.x, c.y, c.z);
      c.mesh.rotation.set(-(c.pitch || 0), c.h, 0, 'YXZ');
      // zderzenie z graczem: okręgi wzdłuż osi obu aut
      if (dist < 8 && Math.abs((c.y || 0) - phys.y) < 2.5) this.collidePlayer(c, phys, onCrash);
    }
    // ruch rozbitych aut względem siebie pomijamy (rzadkie)
  }

  collidePlayer(c, phys, onCrash) {
    const pf = [Math.sin(phys.h), Math.cos(phys.h)], cf = [Math.sin(c.h), Math.cos(c.h)];
    const pr = phys.wid * 0.52, cr = c.wid * 0.52;
    for (const po of [phys.len * 0.3, -phys.len * 0.3, 0]) for (const co of [c.len * 0.3, -c.len * 0.3, 0]) {
      const ax = phys.x + pf[0] * po, az = phys.z + pf[1] * po;
      const bx = c.x + cf[0] * co, bz = c.z + cf[1] * co;
      const dx = ax - bx, dz = az - bz, d = Math.hypot(dx, dz);
      if (d >= pr + cr || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d;
      const pen = pr + cr - d;
      phys.x += nx * pen * 0.6; phys.z += nz * pen * 0.6;
      c.x -= nx * pen * 0.4; c.z -= nz * pen * 0.4;
      const hit = phys.applyImpulse(pf[0] * po - nx * pr, pf[1] * po - nz * pr, nx, nz, 0.3, 1 / MASS, c.vx, c.vz);
      if (hit > 0) {
        const J = phys.lastJ || 0;
        if (c.state === 'drive') { c.state = 'crashed'; c.timer = 0; c.r = 0; }
        c.vx -= J * nx / MASS; c.vz -= J * nz / MASS;
        c.r += (Math.random() - 0.5) * J / MASS * 0.8;
        c.speed = 0;
        if (hit > 1.5 && onCrash) onCrash(hit, po, nx, nz);
      }
      return;
    }
  }
}
