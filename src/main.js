import * as THREE from 'three';
import { World, BOUNDS } from './world.js';
import { buildCar, disposeCar, loadCarModels } from './carModel.js';
import { preloadAssets, tex } from './assets.js';
import { CarPhysics } from './physics.js';
import { Race, RACES, buildRoute } from './race.js';
import { loadSave, writeSave } from './save.js';
import { Audio } from './audio.js';
import { initUI } from './ui.js';
import { Props } from './props.js';
import { Traffic } from './traffic.js';
import { StreetLife } from './streetlife.js';
import { Furniture } from './furniture.js';
import { damageEffects } from './cars.js';
import { Effects } from './effects.js';
import { Skills } from './skills.js';
import { Collectibles } from './collect.js';

const _SUN = { x: 0.43, y: 0.86, z: 0.27 };
const $ = id => document.getElementById(id);

window.addEventListener('error', e => showError(e.message + '\n' + (e.error && e.error.stack || '')));
window.addEventListener('unhandledrejection', e => showError(String(e.reason && e.reason.stack || e.reason)));
function showError(msg) { const el = $('err'); el.textContent = 'Błąd gry:\n' + msg; el.classList.remove('hidden'); }

class Game {
  constructor() {
    this.save = loadSave();
    this.audio = new Audio();
    this.keys = {};
    this.state = 'loading';
    this.camMode = 0;
    this.renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.clock = new THREE.Timer();
    this.env = this.makeEnv();
    this.setupCity();
    this.setupShowroom();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.bindKeys();
  }

  get car() { return this.save.cars.find(c => c.id === this.save.current) || this.save.cars[0]; }
  persist() { writeSave(this.save); }

  // ---------------- sceny ----------------
  // proste otoczenie do odbić (lakier, chrom, szyby)
  makeEnv() {
    const es = new THREE.Scene();
    const geo = new THREE.SphereGeometry(50, 32, 16);
    const cols = [];
    const pos = geo.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 50;
      if (y > 0) c.setRGB(0.55 + 0.3 * (1 - y), 0.7 + 0.2 * (1 - y), 0.95); else c.setRGB(0.25, 0.24, 0.22).lerp(new THREE.Color(0.8, 0.8, 0.8), Math.max(0, 1 + y * 4));
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    es.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
    for (const [x, y, z, w, h] of [[0, 40, 0, 30, 30], [40, 15, 10, 6, 20], [-35, 12, -20, 10, 12]]) {
      const b = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
      b.color = b.material.color.multiplyScalar(3);
      b.position.set(x, y, z); b.lookAt(0, 0, 0); es.add(b);
    }
    const pm = new THREE.PMREMGenerator(this.renderer);
    const rt = pm.fromScene(es, 0.03);
    pm.dispose();
    return rt.texture;
  }

  setupCity() {
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0xa9c8e8);
    s.environment = this.env; s.environmentIntensity = 0.45;
    s.fog = new THREE.Fog(0xa9c8e8, 250, 900);
    this.camera = new THREE.PerspectiveCamera(65, 1, 0.3, 2500);
    s.add(this.hemi = new THREE.HemisphereLight(0xdfeeff, 0x6b6250, 1.0));
    const sun = this.sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -70; sc.right = 70; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 400;
    sun.shadow.bias = -0.0005;
    s.add(sun, sun.target);
  }

  // zdjęcie nieba (HDRI Poly Haven) jako tło + oświetlenie otoczenia; słońce zgodne ze zdjęciem
  applySky() {
    const t = tex('sky', { repeat: false });
    if (!t) return;
    t.mapping = THREE.EquirectangularReflectionMapping;
    const s = this.scene;
    s.background = t;
    s.backgroundIntensity = 1.0;
    const pm = new THREE.PMREMGenerator(this.renderer);
    s.environment = pm.fromEquirectangular(t).texture; pm.dispose();
    s.environmentIntensity = 0.75;
    s.fog.color.set(0xaeb6c4);
    this.sunDir = new THREE.Vector3(0.554, 0.743, 0.375).normalize();
    this.sun.color.set(0xfff0d8); this.sun.intensity = 2.6;
    this.hemi.intensity = 0.45;
  }

  // tryb nocny (klawisz N): ciemne niebo, świecące okna i latarnie, reflektory auta
  setNight(on) {
    this.night = on;
    const s = this.scene;
    s.backgroundIntensity = on ? 0.035 : 1.0;
    s.environmentIntensity = on ? 0.1 : 0.75;
    s.fog.color.set(on ? 0x0c1220 : 0xaeb6c4);
    this.sun.color.set(on ? 0x8fa8ff : 0xfff0d8); this.sun.intensity = on ? 0.28 : 2.6;
    this.hemi.intensity = on ? 0.12 : 0.45;
    this.renderer.toneMappingExposure = on ? 1.25 : 1.05;
    this.world.setNight(on); this.props.setNight(on);
    if (!this.headL) {
      this.headL = new THREE.SpotLight(0xfff1d6, 0, 60, 0.5, 0.5, 1.3);
      this.headL.castShadow = false;
      this.scene.add(this.headL, this.headL.target);
      const cv = document.createElement('canvas'); cv.width = cv.height = 64;
      const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,245,220,0.6)'); gr.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      const t = new THREE.CanvasTexture(cv);
      this.headGlow = [0, 1].map(() => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: 0xfff3dc, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(1.1); this.scene.add(sp); return sp; });
      this.tailGlow = [0, 1].map(() => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: 0xff2a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(0.8); this.scene.add(sp); return sp; });
    }
    this.headL.intensity = on ? 420 : 0;
    for (const sp of [...this.headGlow, ...this.tailGlow]) sp.visible = on;
  }

  updateHeadlight() {
    if (!this.night || !this.headL) return;
    const p = this.phys, fx = Math.sin(p.h), fz = Math.cos(p.h), lx = Math.cos(p.h), lz = -Math.sin(p.h);
    const mo = p.L / 2 - p.b, cx = p.x + fx * mo, cz = p.z + fz * mo;
    const fr = p.len / 2 - 0.05, w = p.wid * 0.36;
    this.headL.position.set(cx + fx * fr, p.y + 0.8, cz + fz * fr);
    this.headL.target.position.set(cx + fx * 30, p.y - 1.5, cz + fz * 30);
    this.headGlow.forEach((sp, i) => sp.position.set(cx + fx * (fr + 0.05) + lx * w * (i ? 1 : -1), p.y + 0.7, cz + fz * (fr + 0.05) + lz * w * (i ? 1 : -1)));
    const brake = this._brk ? 0.85 : 0.45;
    this.tailGlow.forEach((sp, i) => { sp.position.set(cx - fx * (fr + 0.05) + lx * w * (i ? 1 : -1), p.y + 0.8, cz - fz * (fr + 0.05) + lz * w * (i ? 1 : -1)); sp.scale.setScalar(brake); });
  }

  setupShowroom() {
    const s = this.show = new THREE.Scene();
    s.background = new THREE.Color(0x15181f);
    s.environment = this.env; s.environmentIntensity = 0.8;
    s.fog = new THREE.Fog(0x15181f, 14, 40);
    this.showCam = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    s.add(new THREE.HemisphereLight(0xffffff, 0x333344, 0.7));
    const key = new THREE.DirectionalLight(0xffffff, 2.5); key.position.set(5, 8, 4); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    s.add(key);
    const rim = new THREE.DirectionalLight(0x88aaff, 1.5); rim.position.set(-6, 3, -5); s.add(rim);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 48), new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.6, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.7, 0.1, 48), new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.3, metalness: 0.5 }));
    disc.position.y = 0.05; disc.receiveShadow = true; s.add(disc);
    this.turntable = new THREE.Group(); this.turntable.position.y = 0.1; s.add(this.turntable);
    // pasy świetlne na ścianie
    for (let i = 0; i < 9; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 5, 0.15), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffcc00 : 0xffffff }));
      const a = Math.PI * 0.7 + i * 0.2;
      bar.position.set(Math.cos(a) * 14, 2.5, Math.sin(a) * 14); s.add(bar);
    }
    this.orbit = { a: 0.7, e: 0.28, d: 9, drag: false, auto: true };
    const cv = $('c');
    cv.addEventListener('pointerdown', e => { this.orbit.ta = undefined; this.orbit.drag = true; this.orbit.px = e.clientX; this.orbit.py = e.clientY; this.orbit.auto = false; });
    window.addEventListener('pointerup', () => { this.orbit.drag = false; });
    window.addEventListener('pointermove', e => {
      if (!this.orbit.drag) return;
      this.orbit.a -= (e.clientX - this.orbit.px) * 0.008;
      this.orbit.e = Math.max(0.05, Math.min(1.2, this.orbit.e + (e.clientY - this.orbit.py) * 0.005));
      this.orbit.px = e.clientX; this.orbit.py = e.clientY;
    });
    cv.addEventListener('wheel', e => { this.orbit.d = Math.max(5, Math.min(16, this.orbit.d + e.deltaY * 0.01)); }, { passive: true });
  }

  showCar(car) {
    if (this.showMesh) { this.turntable.remove(this.showMesh); disposeCar(this.showMesh); }
    this.showMesh = buildCar(car);
    this.showMesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.turntable.add(this.showMesh);
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.camera, this.showCam]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }

  async load() {
    const res = await fetch('data/szczecin.json');
    const total = +res.headers.get('content-length') || 2000000;
    const reader = res.body.getReader();
    const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      $('loadBar').style.width = Math.min(70, got / total * 70) + '%';
    }
    const text = new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
    const data = JSON.parse(text);
    $('loadText').textContent = 'Ładowanie modeli aut…';
    await Promise.all([loadCarModels(), preloadAssets(f => { $('loadBar').style.width = (70 + f * 5) + '%'; })]);
    this.applySky();
    $('loadText').textContent = 'Budowanie miasta (ulice, kamienice, parki)…';
    $('loadBar').style.width = '75%';
    await new Promise(r => setTimeout(r, 30));
    this.world = new World(data, this.scene);
    $('loadText').textContent = 'Sadzenie drzew i stawianie latarni…';
    await new Promise(r => setTimeout(r, 30));
    this.furniture = new Furniture(this.world, this.scene);
    this.props = new Props(this.world, this.scene);
    this.traffic = new Traffic(this.world, this.scene, 40);
    this.street = new StreetLife(this.world, this.scene, this.traffic.templates, this.traffic.mat, this.props);
    this.fx = new Effects(this.scene);
    this.skills = new Skills(this);
    this.collect = new Collectibles(this);
    $('loadText').textContent = 'Wyznaczanie tras wyścigów…';
    $('loadBar').style.width = '90%';
    await new Promise(r => setTimeout(r, 30));
    for (const r of RACES) buildRoute(this.world, r);
    // pierwsze renderowanie (kompilacja shaderów)
    this.renderer.compile(this.scene, this.camera);
    $('loadBar').style.width = '100%';
    this.ui = initUI(this);
    $('loading').classList.remove('show');
    this.go('menu');
    this.loop();
  }

  // ---------------- przełączanie ekranów ----------------
  go(state, arg) {
    for (const id of ['menu', 'garage', 'dealer', 'races', 'help', 'pause', 'results']) $(id).classList.remove('show');
    const city = state === 'drive' || state === 'race';
    $('hud').classList.toggle('hidden', !city);
    $('topbar').classList.toggle('hidden', city);
    if (state !== 'pause' && this.race && !city) { this.race.dispose(); this.race = null; }
    this.state = state;
    if (state === 'drive') this.startDrive();
    else if (state === 'race') this.startRace(arg);
    else {
      if (this.playerMesh && !['pause'].includes(state)) this.audio.engine(0, 0, false, 0);
      $(state) && $(state).classList.add('show');
      if (['menu', 'garage', 'help'].includes(state)) this.showCar(this.car);
      this.ui.refresh(state);
    }
    this.ui.updateMoney();
  }

  spawnPlayer() {
    if (this.playerMesh) { this.scene.remove(this.playerMesh); disposeCar(this.playerMesh); }
    this.playerMesh = buildCar(this.car);
    this.playerMesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(this.playerMesh);
    this.phys = new CarPhysics(this.car);
    this.phys.dmg = damageEffects(this.car);
    this.phys.onImpact = (px, pz, nx, nz, speed) => this.carHit(px, pz, nx, nz, speed);
    this.props.reset();
    this.traffic.setEnabled(true);
    this.fx.clear();
    this._dmgWarn = {};
    if (this.skills) this.skills.reset();
    if (this.collect) { this.collect.refresh(); this.collect.group.visible = !this.race; }
  }

  // uderzenie w auto gracza: px,pz punkt styku względem środka (świat), n normalna od przeszkody do auta
  carHit(px, pz, nx, nz, speed, mult = 1) {
    if (speed < 3.5) return;
    const p = this.phys, car = this.car;
    const fx = Math.sin(p.h), fz = Math.cos(p.h), lx = Math.cos(p.h), lz = -Math.sin(p.h);
    const along = px * fx + pz * fz, side = px * lx + pz * lz;
    const amount = Math.min(55, (speed - 3.5) * 2.6 * mult);
    const d = car.damage || (car.damage = { front: 0, rear: 0, left: 0, right: 0 });
    const zone = along > p.len * 0.22 ? 'front' : along < -p.len * 0.22 ? 'rear' : side > 0 ? 'left' : 'right';
    d[zone] = Math.min(100, d[zone] + amount);
    // wgniecenie w lokalnych współrzędnych modelu (x = lewo, z = przód)
    const onx = -(nx * lx + nz * lz), onz = -(nx * fx + nz * fz);
    const dx = Math.max(-p.wid / 2, Math.min(p.wid / 2, side)), dz = Math.max(-p.len / 2, Math.min(p.len / 2, along));
    const depth = Math.min(0.22, amount * 0.008);
    car.dents = car.dents || [];
    const near = car.dents.find(q => Math.hypot(q[0] - dx, q[2] - dz) < 0.35);
    if (near) near[5] = Math.min(0.3, near[5] + depth * 0.6);
    else { car.dents.push([dx, 0.6, dz, onx, onz, depth]); if (car.dents.length > 28) car.dents.shift(); }
    p.dmg = damageEffects(car);
    this._rebuild = true;
    this.shake = Math.min(0.8, speed * 0.05);
    this.fx.sparks(p.x + px, p.z + pz, Math.min(30, speed * 2));
    // komunikaty
    const w = this._dmgWarn;
    if (p.dmg.wrecked && !w.wreck) { w.wreck = 1; this.toast('💥 Auto rozbite! Jedzie ledwo – napraw je w garażu', 4000); }
    else if (d.front >= 40 && !w.eng) { w.eng = 1; this.toast('🔧 Silnik uszkodzony – spadek mocy', 3000); }
    else if ((d.left >= 40 || d.right >= 40) && !w.susp) { w.susp = 1; this.toast('🔧 Zawieszenie krzywe – auto ściąga', 3000); }
    this._saveT = 1;
    if (speed > 5 && this.skills) this.skills.crash();
  }

  startDrive() {
    this.audio.init(); this.audio.resume();
    this.spawnPlayer();
    const c = this.world.streetCenter('Plac Żołnierza Polskiego') || [0, 0];
    this.resetToRoad(c[0], c[1]);
    this.snapCamera();
    $('raceInfo').innerHTML = '';
    $('countdown').textContent = '';
    $('arrow').style.display = 'none';
    this.toast('Jazda swobodna – przejedź szybko przez fotoradary, by zarobić!', 3500);
    this.setupTraps();
  }

  // fotoradary w jeździe swobodnej: nagroda za prędkość
  setupTraps() {
    if (!this.traps) {
      const spots = ['Aleja Niepodległości', 'Aleja Wyzwolenia', 'Aleja Piastów', 'Wały Chrobrego', 'Trasa Zamkowa im. Piotra Zaremby', 'Aleja Wojska Polskiego', 'Aleja Papieża Jana Pawła II', 'Krzysztofa Kolumba', 'Jana z Kolna'];
      this.traps = [];
      const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2f2 }), box = new THREE.MeshStandardMaterial({ color: 0xffcc00, emissive: 0x553300 });
      for (const name of spots) {
        const c = this.world.streetCenter(name); if (!c) continue;
        const n = this.world.nearestNode(c[0], c[1], name); if (!n) continue;
        const g = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.5, 8), mat); pole.position.y = 2.25; g.add(pole);
        const cam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.9, 1.1), box); cam.position.y = 4.6; g.add(cam);
        g.position.set(n.x + 7, this.world.terrain.at(n.x + 7, n.z), n.z); this.scene.add(g);
        this.traps.push({ x: n.x, z: n.z, name, cool: 0, group: g });
      }
    }
    for (const t of this.traps) t.group.visible = true;
  }

  updateTraps(dt) {
    if (!this.traps) return;
    const p = this.phys;
    for (const t of this.traps) {
      t.cool = Math.max(0, t.cool - dt);
      if (t.cool > 0 || Math.hypot(p.x - t.x, p.z - t.z) > 14) continue;
      t.cool = 45;
      const kmh = Math.round(Math.abs(p.speed) * 3.6);
      const prize = Math.max(0, Math.round((kmh - 70) * 6 / 10) * 10);
      if (prize > 0) {
        this.save.money += prize; this.persist(); this.audio.cash();
        this.toast(`📸 Fotoradar ${t.name}: ${kmh} km/h → +${prize} zł`, 3000);
      } else this.toast(`📸 Fotoradar: ${kmh} km/h – za wolno! (min. 80 km/h)`, 2500);
    }
  }

  startRace(def) {
    if (this.traps) for (const t of this.traps) t.group.visible = false;
    this.audio.init(); this.audio.resume();
    this.raceDef = def;
    if (this.race) this.race.dispose();
    this.spawnPlayer();
    this.race = new Race(this, def, this.car);
    const st = this.race.playerStart;
    this.phys.place(st.x, st.z, st.h, st.y !== undefined ? st.y : this.world.groundY(st.x, st.z));
    this.lastSafe = { x: st.x, z: st.z, h: st.h, y: this.phys.y };
    this.snapCamera();
    $('arrow').style.display = 'block';
  }

  onRaceFinish(race) {
    const place = race.playerPlace;
    const mult = [1, 0.5, 0.25, 0][place - 1] ?? 0;
    const reward = Math.round(race.def.reward * mult);
    const prevBest = this.save.best[race.def.id];
    const isBest = !prevBest || race.time < prevBest;
    if (isBest) this.save.best[race.def.id] = race.time;
    this.save.money += reward;
    this.save.races++;
    if (place === 1) this.save.wins++;
    this.persist();
    if (reward) this.audio.cash();
    setTimeout(() => {
      if (this.state !== 'race') return;
      $('resTitle').textContent = place === 1 ? '🏆 Zwycięstwo!' : `Meta – miejsce ${place}`;
      $('resBody').innerHTML = `<div class="big">${place}. / 4</div>
        <div>${race.def.name}</div>
        <div>Czas: <b>${fmtTime(race.time)}</b> ${isBest ? '<span style="color:#7dff8a">(nowy rekord!)</span>' : `(rekord ${fmtTime(prevBest)})`}</div>
        <div>Nagroda: <b style="color:#7dff8a">+${reward.toLocaleString('pl-PL')} zł</b></div>`;
      $('results').classList.add('show');
      this.ui.updateMoney();
    }, 1200);
  }

  resetToRoad(x = this.phys.x, z = this.phys.z) {
    const n = this.world.nearestNode(x, z);
    let h = this.phys ? this.phys.h : 0;
    if (n && n.adj.length) {
      const m = this.world.nodes[n.adj[0][0]];
      h = Math.atan2(m.x - n.x, m.z - n.z);
    }
    this.phys.place(n.x, n.z, h, n.y);
    this.lastSafe = { x: n.x, z: n.z, h, y: n.y };
  }

  toast(msg, t = 2200) {
    const el = $('toast');
    el.textContent = msg; el.classList.add('show');
    clearTimeout(this._toast);
    this._toast = setTimeout(() => el.classList.remove('show'), t);
  }

  // ---------------- sterowanie ----------------
  bindKeys() {
    window.addEventListener('keydown', e => {
      this.keys[e.code] = true;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      const city = this.state === 'drive' || this.state === 'race';
      if ((e.code === 'Escape' || e.code === 'KeyP') && (city || this.state === 'pause')) this.togglePause();
      if (!city) return;
      if (e.code === 'KeyC') this.camMode = (this.camMode + 1) % 3;
      if (e.code === 'KeyN') { this.setNight(!this.night); this.toast(this.night ? '🌙 Noc nad Szczecinem' : '☀️ Dzień', 1800); }
      if (e.code === 'KeyR') { this.resetToRoad(); this.toast('Powrót na drogę'); }
      if (e.code === 'KeyM') this.toast(this.audio.toggleMute() ? 'Dźwięk wyłączony' : 'Dźwięk włączony');
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    // przyciski dotykowe (telefon / tablet)
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
      const t = $('touch'); t.classList.remove('hidden');
      t.querySelectorAll('[data-key]').forEach(b => {
        const k = b.dataset.key;
        b.addEventListener('pointerdown', e => { e.preventDefault(); this.keys[k] = true; this.audio.init(); this.audio.resume(); });
        for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => { this.keys[k] = false; });
      });
      $('tPause').addEventListener('click', () => this.togglePause());
    }
    window.addEventListener('blur', () => { this.keys = {}; });
  }

  togglePause() {
    if (this.state === 'pause') {
      $('pause').classList.remove('show');
      this.state = this.pausedFrom;
      $('hud').classList.remove('hidden');
    } else {
      if ($('results').classList.contains('show')) return;
      this.pausedFrom = this.state;
      this.state = 'pause';
      $('pause').classList.add('show');
      $('pRestart').style.display = this.pausedFrom === 'race' ? '' : 'none';
      this.audio.engine(0, 0, false, 0);
    }
  }

  input() {
    const k = this.keys;
    const pad = navigator.getGamepads ? [...navigator.getGamepads()].find(p => p) : null;
    let throttle = (k.KeyW || k.ArrowUp) ? 1 : 0;
    let brake = (k.KeyS || k.ArrowDown) ? 1 : 0;
    let steer = ((k.KeyD || k.ArrowRight) ? 1 : 0) - ((k.KeyA || k.ArrowLeft) ? 1 : 0);
    let handbrake = !!k.Space;
    let nitro = !!(k.ShiftLeft || k.ShiftRight);
    if (pad) {
      throttle = Math.max(throttle, pad.buttons[7]?.value || 0);
      brake = Math.max(brake, pad.buttons[6]?.value || 0);
      if (Math.abs(pad.axes[0]) > 0.12) steer = pad.axes[0];
      handbrake = handbrake || pad.buttons[0]?.pressed;
      nitro = nitro || pad.buttons[1]?.pressed || pad.buttons[5]?.pressed;
    }
    return { throttle, brake, steer, handbrake, nitro };
  }

  // ---------------- pętla gry ----------------
  loop() {
    requestAnimationFrame(() => this.loop());
    this.clock.update(); const dt = Math.min(0.05, this.clock.getDelta());
    if (this.state === 'drive' || this.state === 'race') { this.updateCity(dt); this.adaptQuality(dt); }
    if (this.state === 'drive' || this.state === 'race' || (this.state === 'pause')) {
      this.renderer.render(this.scene, this.camera);
    } else {
      this.updateShowroom(dt);
      this.renderer.render(this.show, this.showCam);
    }
  }

  // automatyczne obniżanie jakości na słabszych komputerach
  adaptQuality(dt) {
    const q = this._q || (this._q = { t: 0, n: 0, level: 0 });
    q.t += dt; q.n++;
    if (q.t < 3) return;
    const fps = q.n / q.t; q.t = 0; q.n = 0;
    if (fps < 38 && q.level === 0) { q.level = 1; this.renderer.setPixelRatio(1); this.resize(); }
    else if (fps < 30 && q.level === 1) { q.level = 2; this.sun.castShadow = false; this.scene.fog.far = 600; this.camera.far = 900; this.camera.updateProjectionMatrix(); }
    else if (fps < 24 && q.level === 2) { q.level = 3; this.scene.fog.far = 450; this.camera.far = 650; this.camera.updateProjectionMatrix(); } // rozdzielczość zostaje (bez "pikseli")
  }

  updateShowroom(dt) {
    const o = this.orbit;
    if (o.auto) o.a += dt * 0.25;
    else if (o.ta !== undefined) {
      // płynny najazd kamery na oglądaną część
      let d = o.ta - o.a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      const k = Math.min(1, dt * 3);
      o.a += d * k; o.e += (o.te - o.e) * k; o.d += (o.td - o.d) * k;
      if (Math.abs(d) < 0.01 && !o.drag) o.ta = undefined;
    }
    const target = new THREE.Vector3(0, 0.7, 0);
    // na szerokim ekranie przesuń auto w lewo, gdy panel boczny jest otwarty
    const side = ['garage', 'dealer', 'races'].includes(this.state) && window.innerWidth > 700;
    this.showCam.position.set(Math.sin(o.a) * Math.cos(o.e) * o.d, 0.4 + Math.sin(o.e) * o.d, Math.cos(o.a) * Math.cos(o.e) * o.d);
    this.showCam.lookAt(target);
    if (side) {
      this.showCam.setViewOffset(window.innerWidth, window.innerHeight, window.innerWidth * 0.17, 0, window.innerWidth, window.innerHeight);
    } else this.showCam.clearViewOffset();
  }

  updateCity(dt) {
    const p = this.phys;
    let inp = this.input();
    const racing = this.race && this.race.countdown <= 0 && !this.race.finished;
    if (this.race && (this.race.countdown > 0)) inp = { throttle: 0, brake: 1, steer: 0, handbrake: false };
    if (this.race && this.race.finished) inp = { throttle: 0, brake: 0.4, steer: 0, handbrake: false };
    // nitro: łańcuch umiejętności ładuje, Shift spala
    this.skills.update(dt, p, inp);
    if (this.skills.boost) { inp = { ...inp, throttle: 1, brake: 0, boost: 1.7 }; }
    // pod-kroki fizyki
    const steps = Math.ceil(dt / (1 / 120));
    for (let i = 0; i < steps; i++) p.update(dt / steps, inp, this.world);
    if (p.impact > 3) { this.audio.crash(p.impact); this.shake = Math.min(0.6, p.impact * 0.04); }

    // woda
    const surf = this.world.surface(p.x, p.z);
    if (surf === 2 && p.y < 1.5 && this.world.isWater(p.x, p.z)) {
      this.toast('Plusk! Auto w Odrze… holujemy z powrotem');
      p.place(this.lastSafe.x, this.lastSafe.z, this.lastSafe.h, this.lastSafe.y);
    } else if (surf === 1 && Math.abs(p.speed) > 2) {
      this._safeT = (this._safeT || 0) + dt;
      if (this._safeT > 0.5) { this._safeT = 0; this.lastSafe = { x: p.x, z: p.z, h: p.h, y: p.y }; }
    }

    // obiekty i ruch uliczny
    this.props.collide(p, (prop, broke, sp, off, nx, nz) => {
      this.audio.crash(sp * (prop.type === 'tree' ? 1.5 : 0.8));
      const fx = Math.sin(p.h), fz = Math.cos(p.h);
      this.carHit(fx * off - nx * p.wid / 2, fz * off - nz * p.wid / 2, nx, nz, sp, prop.type === 'lamp' ? 0.6 : 1);
      if (broke) { this.fx.debris(prop.x, prop.z, prop.type); this.skills.demolish(prop.type); }
    });
    this.props.update(dt);
    this.world.update(dt);
    this.street.update(dt, p.x, p.z);
    if (this.world.railway) this.world.railway.collide(p, (sp, nx, nz) => {
      this.audio.crash(sp * 2);
      this.carHit(-nx * p.wid / 2, -nz * p.wid / 2, nx, nz, sp * 1.5);
    });
    this.traffic.update(dt, p, (hit, po, nx, nz) => {
      this.audio.crash(hit * 1.5);
      const fx = Math.sin(p.h), fz = Math.cos(p.h);
      this.carHit(fx * po - nx * p.wid / 2, fz * po - nz * p.wid / 2, nx, nz, hit);
    });
    if (this._rebuild && (this._rebuildT = (this._rebuildT || 0) - dt) <= 0) {
      this._rebuild = false; this._rebuildT = 0.25;
      this.scene.remove(this.playerMesh); disposeCar(this.playerMesh);
      this.playerMesh = buildCar(this.car);
      this.playerMesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
      this.scene.add(this.playerMesh);
    }
    if (this._saveT > 0 && (this._saveT -= dt) <= 0) this.persist();
    this.fx.update(dt, p, inp);
    if (!this.race) this.collect.update(dt, p);

    // model gracza
    const m = this.playerMesh;
    // środek modelu = tylna oś + połowa rozstawu osi (fizyka liczy w środku masy)
    const mo = p.L / 2 - p.b;
    m.position.set(p.x + Math.sin(p.h) * mo, p.y, p.z + Math.cos(p.h) * mo);
    m.rotation.set(-p.slopePitch, p.h, p.slopeRoll, 'YXZ');
    this._brk = inp.brake > 0 && p.u > 0.5;
    this.updateHeadlight();
    const ud = m.userData;
    for (const w of ud.wheels) w.rotation.x = p.wheelSpin;
    for (const pv of ud.pivots) pv.rotation.y = -p.steer;
    // przechył nadwozia z modelu zawieszenia
    ud.body.rotation.x = Math.max(-0.08, Math.min(0.08, p.pitch));
    ud.body.rotation.z = Math.max(-0.09, Math.min(0.09, -p.roll));
    // stan auta w HUD
    const tot = p.dmg ? p.dmg.total : 0;
    const dEl = $('dmg');
    if (dEl._v !== Math.round(tot)) { dEl._v = Math.round(tot); dEl.innerHTML = `Stan auta <b style="color:${tot > 60 ? '#ff5a5a' : tot > 25 ? '#ffcc00' : '#7dff8a'}">${100 - Math.round(tot)}%</b>`; }

    if (this.race) this.race.update(dt, p);
    else this.updateTraps(dt);
    // nazwa ulicy
    this._streetT = (this._streetT || 0) - dt;
    if (this._streetT <= 0) {
      this._streetT = 0.6;
      const n = this.world.nearestNode(p.x, p.z);
      const name = n && Math.hypot(n.x - p.x, n.z - p.z) < 40 ? [...n.names][0] || '' : '';
      $('street').textContent = name;
    }
    this.audio.engine(p.rpm, inp.throttle, true, p.slip * Math.min(1, Math.abs(p.speed) / 8));

    this.updateCamera(dt);
    { const d = this.sunDir || _SUN; this.sun.position.set(p.x + d.x * 180, p.y + d.y * 180, p.z + d.z * 180); }
    this.sun.target.position.set(p.x, p.y, p.z);
    this.updateHUD(racing);
  }

  snapCamera() { this._camInit = false; this.updateCamera(1); }

  updateCamera(dt) {
    const p = this.phys, c = this.camera;
    const fx = Math.sin(p.h), fz = Math.cos(p.h);
    const sp = Math.abs(p.speed);
    let pos, look;
    if (this.camMode === 1) {
      pos = new THREE.Vector3(p.x + fx * 0.3, p.y + 1.25, p.z + fz * 0.3);
      look = new THREE.Vector3(p.x + fx * 20, p.y + 1.0 + Math.tan(p.slopePitch) * 20, p.z + fz * 20);
      c.position.copy(pos); c.lookAt(look);
    } else {
      const dist = (this.camMode === 2 ? 13 : 7) + sp * 0.04, hgt = this.camMode === 2 ? 6 : 2.8;
      // kierunek kamery: za autem, wygładzony
      if (!this._camInit) { this.camH = p.h; this._camInit = true; this.camPos = new THREE.Vector3(); }
      let dh = p.h - this.camH; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      this.camH += dh * Math.min(1, dt * 5.5);
      if (p.speed < -3) { /* przy cofaniu nie obracaj kamery */ }
      const gy = Math.max(p.y, this.world.groundY(p.x - Math.sin(this.camH) * dist, p.z - Math.cos(this.camH) * dist, p.y) - 1);
      pos = new THREE.Vector3(p.x - Math.sin(this.camH) * dist, gy + hgt, p.z - Math.cos(this.camH) * dist);
      look = new THREE.Vector3(p.x + fx * 4, p.y + 1.1, p.z + fz * 4);
      this.camPos.lerp(pos, dt >= 1 ? 1 : Math.min(1, dt * 10));
      c.position.copy(this.camPos);
      if (this.shake > 0) {
        c.position.x += (Math.random() - 0.5) * this.shake; c.position.y += (Math.random() - 0.5) * this.shake;
        this.shake = Math.max(0, this.shake - dt * 2);
      }
      c.lookAt(look);
    }
    const fov = 62 + Math.min(14, sp * 0.22) + (this.skills && this.skills.boost ? 10 : 0);
    if (Math.abs(c.fov - fov) > 0.1) { c.fov += (fov - c.fov) * Math.min(1, dt * 3); c.updateProjectionMatrix(); }
  }

  updateHUD(racing) {
    const p = this.phys;
    $('speed').textContent = Math.round(Math.abs(p.speed) * 3.6);
    $('gear').textContent = p.gear < 0 ? 'R' : p.gear;
    const r = this.race;
    if (r) {
      const cd = $('countdown');
      if (r.countdown > 0) {
        const n = Math.ceil(r.countdown - 0.5);
        const txt = n > 0 ? String(n) : 'START!';
        if (cd.textContent !== txt) { cd.textContent = txt; this.audio.beep(n > 0 ? 440 : 880, 0.2); }
      } else if (r.countdown > -1.2) { r.countdown -= 0; cd.textContent = r.time < 1 ? 'START!' : ''; } else cd.textContent = '';
      const cps = r.route.cps.length;
      const lap = Math.min(r.laps, Math.floor(r.cpIndex / cps) + 1);
      $('raceInfo').innerHTML = `<span class="pos">${r.position(p)}/4</span>` +
        (r.laps > 1 ? `<span>Okr. ${lap}/${r.laps}</span>` : '') +
        `<span>CP ${Math.min(r.cpIndex, r.totalCps)}/${r.totalCps}</span><span>${fmtTime(r.time)}</span>`;
      // strzałka do następnego punktu
      if (!r.finished) {
        const cp = r.route.cps[r.cpIndex % cps];
        const ang = Math.atan2(cp.x - p.x, cp.z - p.z);
        let rel = ang - this.camH; while (rel > Math.PI) rel -= 2 * Math.PI; while (rel < -Math.PI) rel += 2 * Math.PI;
        $('arrow').style.transform = `translateX(-50%) rotate(${-rel - Math.PI / 2}rad)`;
        $('arrow').style.display = 'block';
      } else $('arrow').style.display = 'none';
    }
    void racing;
    this.drawMinimap();
  }

  drawMinimap() {
    const cv = $('minimap'), g = cv.getContext('2d');
    const W = cv.width, p = this.phys, img = this.world.minimap;
    const scale = 1.1; // px minimapy na px mapy (1 px mapy = 2 m)
    g.save();
    g.fillStyle = '#c9c3b6'; g.fillRect(0, 0, W, W);
    g.translate(W / 2, W / 2);
    const h = this.camMode === 1 ? p.h : (this.camH ?? p.h);
    g.rotate(-Math.PI / 2 - Math.atan2(Math.cos(h), Math.sin(h)));
    g.scale(scale, scale);
    const px = (p.x - BOUNDS.minX) / 2, pz = (p.z - BOUNDS.minZ) / 2;
    g.drawImage(img, -px, -pz);
    const tx = x => (x - BOUNDS.minX) / 2 - px, tz = z => (z - BOUNDS.minZ) / 2 - pz;
    if (this.race) {
      const r = this.race;
      g.strokeStyle = '#1fa8e0'; g.lineWidth = 3; g.beginPath();
      r.route.line.forEach((q, i) => (i ? g.lineTo(tx(q.x), tz(q.z)) : g.moveTo(tx(q.x), tz(q.z))));
      g.stroke();
      const cp = r.route.cps[r.cpIndex % r.route.cps.length];
      g.fillStyle = '#ffcc00'; g.beginPath(); g.arc(tx(cp.x), tz(cp.z), 5, 0, 7); g.fill();
      g.fillStyle = '#ff3b3b';
      for (const a of r.ai) { g.beginPath(); g.arc(tx(a.mesh.position.x), tz(a.mesh.position.z), 3.5, 0, 7); g.fill(); }
    } else if (this.collect) {
      g.fillStyle = '#ffd700'; g.strokeStyle = '#7a5206'; g.lineWidth = 1.2;
      for (const it of this.collect.remaining()) { g.beginPath(); g.arc(tx(it.x), tz(it.z), 4, 0, 7); g.fill(); g.stroke(); }
    }
    g.restore();
    // gracz
    g.fillStyle = '#ffcc00'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(W / 2, W / 2 - 9); g.lineTo(W / 2 + 6, W / 2 + 6); g.lineTo(W / 2, W / 2 + 2); g.lineTo(W / 2 - 6, W / 2 + 6); g.closePath();
    g.fill(); g.stroke();
  }
}

export function fmtTime(t) {
  if (t == null) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

const game = new Game();
window.game = game;
game.load();
