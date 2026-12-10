import * as THREE from 'three';

// Efekty: dym z uszkodzonego silnika, iskry przy zderzeniach, odłamki, ślady opon.
function puffTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const SKID_MAX = 1500;

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const tex = puffTexture();
    this.smoke = [];
    for (let i = 0; i < 60; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x777777, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; scene.add(s);
      this.smoke.push({ s, life: 0 });
    }
    this.si = 0; this.smokeAcc = 0;
    // iskry i odłamki jako punkty
    this.partMax = 300;
    this.parts = [];
    const pg = new THREE.BufferGeometry();
    this.pPos = new Float32Array(this.partMax * 3); this.pCol = new Float32Array(this.partMax * 3);
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    pg.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.points = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.22, vertexColors: true }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    // ślady opon
    this.skidPos = new Float32Array(SKID_MAX * 6 * 3);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3));
    sg.setDrawRange(0, 0);
    this.skid = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    this.skid.frustumCulled = false;
    scene.add(this.skid);
    this.skidN = 0; this.skidCount = 0; this.lastWheels = null;

    // płomień nitro z wydechu
    this.flames = [];
    for (let i = 0; i < 2; i++) {
      const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0x4fa8ff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
      f.visible = core.visible = false; scene.add(f, core);
      this.flames.push({ f, core });
    }
  }

  clear() {
    for (const p of this.smoke) { p.life = 0; p.s.visible = false; }
    this.parts = [];
    this.skidN = 0; this.skidCount = 0; this.skid.geometry.setDrawRange(0, 0);
    this.lastWheels = null;
  }

  sparks(x, z, n) {
    for (let i = 0; i < n; i++) this.parts.push({ x, y: (this.baseY || 0) + 0.6, fl: this.baseY || 0, z, vx: (Math.random() - 0.5) * 8, vy: Math.random() * 5, vz: (Math.random() - 0.5) * 8, life: 0.4 + Math.random() * 0.4, c: [1, 0.75 + Math.random() * 0.25, 0.3] });
  }
  debris(x, z, type) {
    const c = type === 'tree' ? [0.25, 0.45, 0.18] : [0.25, 0.27, 0.3];
    for (let i = 0; i < 25; i++) this.parts.push({ x, y: (this.baseY || 0) + 1 + Math.random() * 3, fl: this.baseY || 0, z, vx: (Math.random() - 0.5) * 6, vy: Math.random() * 3, vz: (Math.random() - 0.5) * 6, life: 1 + Math.random(), c });
  }

  addSkid(a0, a1, b0, b1) {
    const w = 0.12;
    for (const [p, q] of [[a0, a1], [b0, b1]]) {
      const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz);
      if (l < 0.05 || l > 3) continue;
      const nx = -dz / l * w, nz = dx / l * w;
      const o = (this.skidN % SKID_MAX) * 18, y = (this.baseY || 0) + 0.1;
      const arr = this.skidPos;
      const v = [p[0] + nx, y, p[1] + nz, p[0] - nx, y, p[1] - nz, q[0] + nx, y, q[1] + nz, p[0] - nx, y, p[1] - nz, q[0] - nx, y, q[1] - nz, q[0] + nx, y, q[1] + nz];
      arr.set(v, o);
      this.skidN++;
      this.skidCount = Math.min(SKID_MAX, this.skidCount + 1);
    }
    this.skid.geometry.attributes.position.needsUpdate = true;
    this.skid.geometry.setDrawRange(0, this.skidCount * 6);
  }

  update(dt, phys, inp) {
    this.baseY = phys.y;
    {
      const on = !!(inp && inp.boost), fx = Math.sin(phys.h), fz = Math.cos(phys.h), lx = Math.cos(phys.h), lz = -Math.sin(phys.h);
      this.flames.forEach((q, i) => {
        q.f.visible = q.core.visible = on;
        if (!on) return;
        const side = (i ? 1 : -1) * phys.wid * 0.22, back = phys.len * 0.5 + 0.35 - (phys.L / 2 - phys.b);
        const fl = 0.8 + Math.random() * 0.5;
        const x = phys.x - fx * back + lx * side, z = phys.z - fz * back + lz * side, y = phys.y + 0.35;
        q.f.position.set(x - fx * 0.5 * fl, y, z - fz * 0.5 * fl); q.f.scale.set(1.3 * fl, 0.9 * fl, 1);
        q.core.position.set(x - fx * 0.15, y, z - fz * 0.15); q.core.scale.setScalar(0.45 * fl);
      });
    }
    // dym
    const dmg = phys.dmg;
    const fx = Math.sin(phys.h), fz = Math.cos(phys.h);
    if (dmg && dmg.smoke > 0) {
      this.smokeAcc += dt * (6 + dmg.smoke * 30);
      while (this.smokeAcc > 1) {
        this.smokeAcc--;
        const p = this.smoke[this.si++ % this.smoke.length];
        p.life = 1.8; p.max = 1.8;
        p.s.position.set(phys.x + fx * phys.len * 0.32 + (Math.random() - 0.5) * 0.5, 1.1 + phys.y, phys.z + fz * phys.len * 0.32 + (Math.random() - 0.5) * 0.5);
        p.vx = phys.vx * 0.3; p.vz = phys.vz * 0.3;
        const g = dmg.wrecked ? 0.12 : 0.55 - dmg.smoke * 0.35;
        p.s.material.color.setRGB(g, g, g);
        p.s.visible = true;
      }
    }
    for (const p of this.smoke) {
      if (p.life <= 0) continue;
      p.life -= dt;
      const t = 1 - p.life / p.max;
      p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 1.6;
      p.vx *= 0.96; p.vz *= 0.96;
      p.s.scale.setScalar(0.6 + t * 3);
      p.s.material.opacity = 0.55 * (1 - t);
      if (p.life <= 0) p.s.visible = false;
    }
    // cząstki
    let n = 0;
    this.parts = this.parts.filter(p => (p.life -= dt) > 0);
    if (this.parts.length > this.partMax) this.parts.splice(0, this.parts.length - this.partMax);
    for (const p of this.parts) {
      p.vy -= 12 * dt; p.x += p.vx * dt; p.y = Math.max(p.fl + 0.05, p.y + p.vy * dt); p.z += p.vz * dt;
      if (p.y <= p.fl + 0.05) { p.vx *= 0.8; p.vz *= 0.8; p.vy = Math.abs(p.vy) * 0.3; }
      this.pPos.set([p.x, p.y, p.z], n * 3); this.pCol.set(p.c, n * 3); n++;
    }
    this.points.geometry.setDrawRange(0, n);
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
    // ślady opon (tylne koła)
    const lx = Math.cos(phys.h), lz = -Math.sin(phys.h);
    const back = -phys.len * 0.31, half = phys.wid * 0.42;
    const w0 = [phys.x + fx * back + lx * half, phys.z + fz * back + lz * half];
    const w1 = [phys.x + fx * back - lx * half, phys.z + fz * back - lz * half];
    if (phys.slip > 0.35 && Math.abs(phys.u) > 3 && phys.surf !== 3) {
      if (this.lastWheels) this.addSkid(this.lastWheels[0], w0, this.lastWheels[1], w1);
      this.lastWheels = [w0, w1];
    } else this.lastWheels = null;
    void inp;
  }
}
