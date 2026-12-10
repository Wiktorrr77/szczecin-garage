import * as THREE from 'three';
import { Terrain, computeBridges, buildBridgeMeshes, WATER_Y } from './terrain.js';
import { buildRailways } from './railway.js';
import { tex, IMG } from './assets.js';

// Granice świata (metry, x = wschód, z = południe), środek ~ al. Niepodległości / pl. Żołnierza
export const BOUNDS = { minX: -1480, maxX: 1420, minZ: -1830, maxZ: 1870 };
const RASTER = 2; // metry na piksel w masce nawierzchni

const ROAD_W = {
  motorway: 16, trunk: 15, primary: 14, secondary: 12, tertiary: 10, trunk_link: 8, primary_link: 8,
  secondary_link: 8, tertiary_link: 7, motorway_link: 8, residential: 8, unclassified: 7,
  living_street: 6, service: 5, pedestrian: 6,
};
const ROAD_COL = { pedestrian: 0x9b8f80, living_street: 0x6a6a6e, default: 0x4a4b50, major: 0x3f4045 };
const MAJOR = /^(motorway|trunk|primary|secondary)/;
const SIDEWALK = /^(trunk|primary|secondary|tertiary|residential|unclassified|primary_link|secondary_link|tertiary_link)$/;
const SIDEWALK_W = 3;

function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function inBounds(x, z, m = 0) {
  return x > BOUNDS.minX - m && x < BOUNDS.maxX + m && z > BOUNDS.minZ - m && z < BOUNDS.maxZ + m;
}

function polyArea(p) {
  let a = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += (p[j] - p[i]) * (p[j + 1] + p[i + 1]);
  return a / 2;
}

// ---------- fasady: tekstury w wysokiej rozdzielczości (1 przęsło 3.2 m x 1 kondygnacja 3.2 m) ----------
function facadeTex(draw, w = 256, h = 256) {
  const K = 2; // rysowanie w 256 jednostkach, płótno 2x gęstsze
  const cv = document.createElement('canvas'); cv.width = w * K; cv.height = h * K;
  const g = cv.getContext('2d');
  g.scale(K, K);
  draw(g, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
function plaster(g, w, h, base = 235) {
  if (IMG.plaster) { // zdjęcie tynku, rozjaśnione (kolor nadaje barwienie wierzchołków)
    g.drawImage(IMG.plaster, 0, 0, w, h);
    g.fillStyle = `rgba(255,255,255,${(base - 200) / 160})`; g.fillRect(0, 0, w, h);
    return;
  }
  const d = g.createImageData(w, h);
  for (let i = 0; i < w * h; i++) { const v = base + (hash(i * 1.37) - 0.5) * 14; d.data.set([v, v, v * 0.985, 255], i * 4); }
  g.putImageData(d, 0, 0);
}
function windowPane(g, x, y, w, h, arch) {
  // rama, szyba z odbiciem nieba, szprosy, parapet
  g.fillStyle = '#f2efe8'; g.fillRect(x - 5, y - 5, w + 10, h + 10);
  if (arch) { g.beginPath(); g.arc(x + w / 2, y, w / 2 + 5, Math.PI, 0); g.fill(); }
  const gr = g.createLinearGradient(0, y - (arch ? w / 2 : 0), 0, y + h);
  gr.addColorStop(0, '#8fa6bd'); gr.addColorStop(0.45, '#3e5268'); gr.addColorStop(1, '#26313d');
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  if (arch) { g.beginPath(); g.arc(x + w / 2, y, w / 2, Math.PI, 0); g.fill(); }
  if (IMG.sky) { // odbicie prawdziwego nieba w szybie
    g.save(); g.beginPath(); g.rect(x, y, w, h); if (arch) g.arc(x + w / 2, y, w / 2, Math.PI, 0); g.clip();
    const sw = IMG.sky.width, sh = IMG.sky.height, sx = ((x * 37 + y * 11) % 7) / 7 * sw * 0.8;
    g.globalAlpha = 0.55; g.drawImage(IMG.sky, sx, sh * 0.22, sw * 0.12, sh * 0.3, x - 4, y - (arch ? w / 2 : 0), w + 8, h + (arch ? w / 2 : 0));
    const dk = g.createLinearGradient(0, y, 0, y + h); dk.addColorStop(0, 'rgba(20,28,38,0.15)'); dk.addColorStop(1, 'rgba(20,28,38,0.75)');
    g.globalAlpha = 1; g.fillStyle = dk; g.fillRect(x, y - (arch ? w / 2 : 0), w, h + (arch ? w / 2 : 0));
    g.restore();
  }
  g.fillStyle = '#ece8df';
  g.fillRect(x + w / 2 - 2, y - (arch ? w / 2 : 0), 4, h + (arch ? w / 2 : 0));
  g.fillRect(x, y + h * 0.32, w, 4);
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 3, y + 3, w / 2 - 6, h * 0.28);
  g.fillStyle = '#cfc8b8'; g.fillRect(x - 9, y + h + 4, w + 18, 8);
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x - 9, y + h + 12, w + 18, 3);
}
const FACADE_STYLES = [
  // 0: kamienica z naczółkami i gzymsem kondygnacyjnym
  () => facadeTex((g, w, h) => {
    plaster(g, w, h);
    g.fillStyle = 'rgba(0,0,0,0.07)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1.5);
    windowPane(g, 88, 70, 80, 130, false);
    g.fillStyle = '#e9e2d3'; g.beginPath(); g.moveTo(74, 58); g.lineTo(128, 30); g.lineTo(182, 58); g.closePath(); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(74, 58, 108, 4);
    g.fillStyle = '#ddd6c6'; g.fillRect(0, h - 14, w, 14); g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(0, h - 14, w, 3);
  }),
  // 1: kamienica z łukowymi oknami i boniowaniem
  () => facadeTex((g, w, h) => {
    plaster(g, w, h, 228);
    g.fillStyle = 'rgba(0,0,0,0.08)'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2);
    windowPane(g, 90, 92, 76, 118, true);
    g.fillStyle = '#e4dccb'; g.fillRect(0, 0, 18, h); g.fillRect(w - 18, 0, 18, h);
    g.fillStyle = '#d8cfbd'; g.fillRect(0, h - 10, w, 10);
  }),
  // 2: blok z wielkiej płyty
  () => facadeTex((g, w, h) => {
    plaster(g, w, h, 225);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
    windowPane(g, 40, 70, 176, 110, false);
    g.fillStyle = '#bdb8ae'; g.fillRect(30, 196, 196, 50);
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(30, 196, 196, 3);
  }),
  // 3: cegła (bez barwienia wierzchołkami)
  () => facadeTex((g, w, h) => {
    g.fillStyle = '#7a3a2a'; g.fillRect(0, 0, w, h);
    if (IMG.brick) { g.drawImage(IMG.brick, 0, 0, w, h / 2); g.drawImage(IMG.brick, 0, h / 2, w, h / 2); }
    else for (let y = 0; y < h; y += 8) for (let x = -((y / 8) % 2) * 12; x < w; x += 24) {
      const r = hash(x * 3 + y * 17); g.fillStyle = `rgb(${150 + r * 40},${66 + r * 22},${48 + r * 14})`; g.fillRect(x + 1, y + 1, 22, 6);
    }
    windowPane(g, 92, 74, 72, 124, true);
  }),
];
// noc: mapy świecących okien (te same prostokąty co windowPane w stylach fasad)
const NIGHT_WINS = [[88, 70, 80, 130, 0], [90, 92, 76, 118, 1], [40, 70, 176, 110, 0], [92, 74, 72, 124, 1]];
function nightWindowTex(k) {
  const [x, y, w, h, arch] = NIGHT_WINS[k];
  return facadeTex((g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    const gr = g.createLinearGradient(0, y - (arch ? w / 2 : 0), 0, y + h); gr.addColorStop(0, '#ffc477'); gr.addColorStop(1, '#ffe2b0');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (arch) { g.beginPath(); g.arc(x + w / 2, y, w / 2, Math.PI, 0); g.fill(); }
    g.fillStyle = '#000'; g.fillRect(x + w / 2 - 2, y - (arch ? w / 2 : 0), 4, h + (arch ? w / 2 : 0)); g.fillRect(x, y + h * 0.32, w, 4);
    // zasłona w części okien
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, y, w * 0.22, h);
  });
}
function nightShopTex(src, n) {
  return facadeTex((g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const K = src.width / w;
    for (let k = 0; k < n; k++) {
      const x0 = k * 256;
      g.drawImage(src, (x0 + 12) * K, 18 * K, 232 * K, 40 * K, x0 + 12, 18, 232, 40);
      g.globalAlpha = 0.9; g.drawImage(src, (x0 + 12) * K, 66 * K, 232 * K, 180 * K, x0 + 12, 66, 232, 180);
      g.fillStyle = 'rgba(255,214,150,0.35)'; g.fillRect(x0 + 12, 66, 232, 180); g.globalAlpha = 1;
    }
  }, 256 * n, 256);
}
// parter: witryny sklepowe z szyldem (2 przęsła = 6.4 m x 4 m)
const SHOPS = [
  ['PIEKARNIA', '#7a4a1f', 'bread'], ['KWIACIARNIA', '#2f6b3a', 'flowers'], ['APTEKA', '#1d7a46', 'cross'], ['KAWIARNIA', '#3b2a22', 'cups'],
  ['KEBAB', '#b3261e', 'awning'], ['FRYZJER', '#24324a', 'chair'], ['OPTYK', '#1f4f8f', 'glasses'], ['KSIĘGARNIA', '#5a2a5a', 'books'],
  ['MIĘSNY', '#8f1f2a', 'awning'], ['KANTOR', '#c79a1a', 'board'], ['PIZZERIA', '#1f6b2a', 'awning'], ['WARZYWA', '#3d7a1f', 'fruit'],
];
function shopTexture() {
  const N = SHOPS.length;
  return facadeTex((g, w, h) => {
    plaster(g, w, h, 220);
    SHOPS.forEach(([name, col, deco], k) => {
      const x0 = k * 256, r = (s) => hash(k * 13.7 + s);
      // szyld
      g.fillStyle = col; g.fillRect(x0 + 12, 18, 232, 40);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x0 + 12, 18, 232, 4);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x0 + 12, 54, 232, 4);
      g.fillStyle = col === '#c79a1a' ? '#1a1a1a' : '#ffffff';
      g.font = `bold ${name.length > 9 ? 22 : 26}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, x0 + 128, 39);
      // witryna i drzwi
      g.fillStyle = '#2a2d30'; g.fillRect(x0 + 12, 66, 232, 180);
      const glass = (x, y, ww, hh) => {
        const gr = g.createLinearGradient(0, y, 0, y + hh); gr.addColorStop(0, '#8ea4b8'); gr.addColorStop(0.5, '#3b4c5c'); gr.addColorStop(1, '#1e262e');
        g.fillStyle = gr; g.fillRect(x, y, ww, hh);
        if (IMG.sky) { g.globalAlpha = 0.35; g.drawImage(IMG.sky, (k * 331) % (IMG.sky.width * 0.8), IMG.sky.height * 0.3, IMG.sky.width * 0.1, IMG.sky.height * 0.2, x, y, ww, hh * 0.6); g.globalAlpha = 1; }
      };
      const doorLeft = r(1) < 0.5, dx = doorLeft ? x0 + 20 : x0 + 180, wx = doorLeft ? x0 + 86 : x0 + 20;
      glass(wx, 72, 150, 168); glass(dx + 4, 78, 50, 162);
      g.fillStyle = '#1a1c1e'; g.fillRect(dx, 72, 58, 6); g.fillStyle = '#c9a25a'; g.fillRect(doorLeft ? dx + 48 : dx + 8, 150, 4, 18);
      // towary w witrynie (ciepłe światło wnętrza)
      g.fillStyle = 'rgba(255,236,190,0.22)'; g.fillRect(wx + 6, 150, 138, 84);
      const items = (c1, c2, n, fn) => { for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? c1 : c2; fn(wx + 14 + (i % 6) * 22, 176 + Math.floor(i / 6) * 26, i); } };
      if (deco === 'bread') items('#c58a3e', '#a9682a', 12, (x, y) => { g.beginPath(); g.ellipse(x + 8, y + 8, 10, 6, 0, 0, 7); g.fill(); });
      if (deco === 'flowers') items('#e0457b', '#f2c94c', 12, (x, y) => { g.fillStyle = '#2f6b3a'; g.fillRect(x + 7, y + 6, 3, 18); g.fillStyle = (x % 3) ? '#e0457b' : '#f2c94c'; g.beginPath(); g.arc(x + 8, y + 4, 7, 0, 7); g.fill(); });
      if (deco === 'cross') { g.fillStyle = '#29b35a'; g.fillRect(wx + 60, 100, 30, 80); g.fillRect(wx + 35, 125, 80, 30); }
      if (deco === 'cups') items('#f4efe6', '#d9cbb3', 6, (x, y) => { g.fillRect(x + 2, y, 14, 14); });
      if (deco === 'chair') { g.fillStyle = '#111'; g.fillRect(wx + 40, 160, 50, 12); g.fillRect(wx + 58, 172, 14, 50); g.fillStyle = '#ddd'; g.fillRect(wx + 30, 90, 70, 60); }
      if (deco === 'glasses') { g.strokeStyle = '#111'; g.lineWidth = 4; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(wx + 40 + i * 35, 120 + i * 30, 9, 0, 7); g.arc(wx + 62 + i * 35, 120 + i * 30, 9, 0, 7); g.stroke(); } }
      if (deco === 'books') items('#8a2a2a', '#2a4a8a', 12, (x, y, i) => { g.fillStyle = ['#8a2a2a', '#2a4a8a', '#d9b44a', '#2f6b3a'][i % 4]; g.fillRect(x, y - 6, 14, 22); });
      if (deco === 'fruit') items('#d94a2a', '#e8c23a', 12, (x, y) => { g.beginPath(); g.arc(x + 8, y + 8, 7, 0, 7); g.fill(); });
      if (deco === 'board') { g.fillStyle = '#111'; g.fillRect(wx + 20, 90, 110, 70); g.fillStyle = '#f2c94c'; g.font = 'bold 13px monospace'; g.textAlign = 'left'; ['EUR 4.27', 'USD 3.98', 'GBP 5.02'].forEach((t, i) => g.fillText(t, wx + 28, 105 + i * 20)); }
      if (deco === 'awning') { // markiza w paski
        for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#ffffff' : col; g.beginPath(); g.moveTo(x0 + 12 + i * 19.3, 60); g.lineTo(x0 + 12 + (i + 1) * 19.3, 60); g.lineTo(x0 + 12 + (i + 1) * 19.3, 84); g.lineTo(x0 + 12 + i * 19.3, 84); g.fill(); }
        g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0 + 12, 84, 232, 6);
      }
    });
  }, N * 256, 256);
}

const FACADES = ['#e8d9b8', '#d9b99b', '#c9a27e', '#efe6d2', '#bfc6c9', '#e3c7a1', '#c98f76', '#d8d0bd', '#a9b4a0', '#e6dccb', '#b7a48c', '#cfae8a'];


// ---------- płynąca woda: mapa normalnych z falami + dwa przesuwane próbkowania ----------
function waterNormals() {
  const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N);
  const waves = [];
  for (let i = 0; i < 14; i++) waves.push([1 + Math.floor(hash(i * 3) * 6), Math.floor(hash(i * 3 + 1) * 7) - 3, hash(i * 3 + 2) * 6.28, 1 / (1 + i * 0.35)]);
  const H = (x, y) => { let h = 0; for (const [kx, ky, ph, a] of waves) h += a * Math.sin((kx * x + ky * y) * 2 * Math.PI / N + ph); return h; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * 3, dy = (H(x, y + 1) - H(x, y - 1)) * 3;
    const l = Math.hypot(dx, dy, 1);
    img.data.set([(-dx / l * 0.5 + 0.5) * 255, (-dy / l * 0.5 + 0.5) * 255, (1 / l * 0.5 + 0.5) * 255, 255], (y * N + x) * 4);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 24, 1 / 24);
  return t;
}
function makeWaterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x2a5f8a, roughness: 0.08, metalness: 0.35, normalMap: waterNormals(), normalScale: new THREE.Vector2(0.45, 0.45), transparent: true, opacity: 0.93 });
  m.userData.time = { value: 0 };
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = m.userData.time;
    sh.fragmentShader = 'uniform float uTime;\n' + sh.fragmentShader.replace(
      'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
      // nurt Odry płynie na północ (-z → +v w uv kształtu); dwie warstwy w różnych kierunkach/tempie
      `vec3 mapN = texture2D( normalMap, vNormalMapUv + vec2( 0.004, -0.022 ) * uTime ).xyz * 2.0 - 1.0;
       vec3 mapN2 = texture2D( normalMap, vNormalMapUv * 1.83 + vec2( -0.011, -0.027 ) * uTime ).xyz * 2.0 - 1.0;
       mapN = normalize( mapN + mapN2 );`);
  };
  return m;
}

// ---------- tekstury gruntu (wysoka rozdzielczość, kafelkowane w metrach) ----------
function canvasTexture(n, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = cv.height = n;
  draw(cv.getContext('2d'), n);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function grassTexture() { // 512 px = 3.1 m: źdźbła w kilku odcieniach
  return canvasTexture(512, (g, n) => {
    g.fillStyle = '#4f7a35'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 26000; i++) {
      const x = hash(i * 1.17) * n, y = hash(i * 2.31) * n, l = 4 + hash(i * 3.7) * 9, a = (hash(i * 5.1) - 0.5) * 1.2;
      const h = 85 + hash(i * 7.3) * 30, L = 22 + hash(i * 9.9) * 26;
      g.strokeStyle = `hsl(${h},${45 + hash(i) * 20}%,${L}%)`; g.lineWidth = 1 + hash(i * 4.4);
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a) * l, y - Math.cos(a) * l); g.stroke();
      g.beginPath(); g.moveTo(x - n, y); g.lineTo(x - n + Math.sin(a) * l, y - Math.cos(a) * l); g.stroke();
      g.beginPath(); g.moveTo(x, y + n); g.lineTo(x + Math.sin(a) * l, y + n - Math.cos(a) * l); g.stroke();
    }
  });
}
function paveTexture() { // 512 px = 4 m: płyty chodnikowe 50x50 cm z fugami i przebarwieniami
  return canvasTexture(512, (g, n) => {
    const s = n / 8;
    const im = g.createImageData(n, n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const ti = Math.floor(x / s), tj = Math.floor(y / s);
      const base = 168 + (hash(ti * 31 + tj * 7) - 0.5) * 26;
      const fx = x % s, fy = y % s;
      const joint = fx < 2 || fy < 2 ? -55 : fx < 3 || fy < 3 ? -20 : 0;
      const grain = (hash(x * 13.1 + y * 7.7) - 0.5) * 22 + (hash(Math.floor(x / 3) * 5 + Math.floor(y / 3) * 11) - 0.5) * 10;
      const v = base + joint + grain;
      im.data.set([v, v * 0.975, v * 0.94, 255], (y * n + x) * 4);
    }
    g.putImageData(im, 0, 0);
    // plamy i zabrudzenia
    for (let k = 0; k < 40; k++) {
      const x = hash(k * 3.3) * n, y = hash(k * 5.7) * n, r = 6 + hash(k * 9.1) * 22;
      const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(60,55,45,0.16)'); gr.addColorStop(1, 'rgba(60,55,45,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
  });
}
function noiseTexture() { // gładki szum wartości w 3 kanałach (warianty kolorów na dużą skalę)
  return canvasTexture(256, (g, n) => {
    const im = g.createImageData(n, n);
    const oct = (x, y, c) => {
      let v = 0, a = 0.5, f = 8;
      for (let o = 0; o < 4; o++) {
        const X = x * f / n, Y = y * f / n, xi = Math.floor(X), yi = Math.floor(Y), tx = X - xi, ty = Y - yi;
        const h = (i, j) => hash(((i % f + f) % f) * 57 + ((j % f + f) % f) * 131 + c * 977 + o * 31);
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        v += a * ((h(xi, yi) * (1 - sx) + h(xi + 1, yi) * sx) * (1 - sy) + (h(xi, yi + 1) * (1 - sx) + h(xi + 1, yi + 1) * sx) * sy);
        a *= 0.5; f *= 2;
      }
      return v / 0.9375;
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) im.data.set([oct(x, y, 0) * 255, oct(x, y, 1) * 255, oct(x, y, 2) * 255, 255], (y * n + x) * 4);
    g.putImageData(im, 0, 0);
  }, false);
}

export class World {
  constructor(data, scene) {
    this.data = data;
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.bounds = BOUNDS;
    this.buildMask();
    this.terrain = new Terrain(this);
    this.prepareBridges();
    this.buildGround();
    this.buildRoads();
    this.buildBuildings();
    buildBridgeMeshes(this, this.bridgeWays, this.group);
    this.addBridgeRails();
    this.railway = buildRailways(this, this.group);
    this.buildGraph();
    this.buildCrossings();
  }

  setNight(on) {
    for (const m of this.nightMats || []) { m.emissive.set(on ? 0xffffff : 0x000000); m.emissiveIntensity = on ? 1.1 : 0; }
  }
  update(dt) {
    if (this.waterMat) this.waterMat.userData.time.value += dt;
    if (this.railway && this.railway.update) this.railway.update(dt);
  }

  isWater(x, z) {
    const i = Math.floor((x - BOUNDS.minX) / RASTER), j = Math.floor((z - BOUNDS.minZ) / RASTER);
    if (i < 0 || j < 0 || i >= this.mw || j >= this.mh) return false;
    return this.wmask[j * this.mw + i] === 1;
  }

  // wysokość nawierzchni: pomost mostu (jeśli jesteśmy na jego poziomie) albo teren
  groundY(x, z, refY) {
    const t = this.terrain.at(x, z);
    const i = Math.floor((x - BOUNDS.minX) / RASTER), j = Math.floor((z - BOUNDS.minZ) / RASTER);
    if (i >= 0 && j >= 0 && i < this.mw && j < this.mh) {
      const d = this.deck[j * this.mw + i];
      if (d > -1e3 && (refY === undefined || refY > d - 2.5 || d - t < 2.5)) return d + 0.06;
    }
    return t;
  }

  prepareBridges() {
    const ways = [];
    this.roadDeck = new Map();
    this.data.roads.forEach(([t, , bridge, p], ri) => {
      if (!bridge || p.length < 4) return;
      const w = ROAD_W[t] || 6;
      ways.push({ p, w, full: w + (SIDEWALK.test(t) ? 2 * SIDEWALK_W : 1), ri, kind: 'road' });
    });
    (this.data.railways || []).forEach(([bridge, , p], ri) => {
      if (!bridge || p.length < 4) return;
      ways.push({ p, w: 4, full: 5, rail: ri, kind: 'rail' });
    });
    this.deck = computeBridges(this, ways);
    for (const b of ways) if (b.kind === 'road') this.roadDeck.set(b.ri, b.deck);
    this.railDeck = new Map();
    for (const b of ways) if (b.kind === 'rail') this.railDeck.set(b.rail, b.deck);
    this.bridgeWays = ways;
  }

  // barierki mostów nad wodą jako ściany kolizyjne
  addBridgeRails() {
    for (const b of this.bridgeWays) {
      const hw = b.full / 2 - 0.1;
      for (let i = 0; i < b.p.length / 2 - 1; i++) {
        const x0 = b.p[i * 2], z0 = b.p[i * 2 + 1], x1 = b.p[i * 2 + 2], z1 = b.p[i * 2 + 3];
        const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.1) continue;
        if (!this.isWater((x0 + x1) / 2, (z0 + z1) / 2)) continue;
        const nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
        for (const s of [1, -1]) this.addEdge(x0 + nx * hw * s, z0 + nz * hw * s, x1 + nx * hw * s, z1 + nz * hw * s);
      }
    }
  }

  // ---------- maska nawierzchni (droga / woda / zieleń) ----------
  buildMask() {
    const w = Math.ceil((BOUNDS.maxX - BOUNDS.minX) / RASTER), h = Math.ceil((BOUNDS.maxZ - BOUNDS.minZ) / RASTER);
    this.mw = w; this.mh = h;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    const tx = x => (x - BOUNDS.minX) / RASTER, tz = z => (z - BOUNDS.minZ) / RASTER;
    const path = p => { g.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, tx(p[i]), tz(p[i + 1])); };
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#00ff00';
    for (const p of this.data.green) { path(p); g.fill(); }
    g.fillStyle = '#0000ff';
    for (const p of this.data.water) { path(p); g.fill('evenodd'); }
    {
      const wi = g.getImageData(0, 0, w, h).data;
      this.wmask = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) this.wmask[i] = wi[i * 4 + 2] > 128 && wi[i * 4] < 128 ? 1 : 0;
    }
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#00ffff';
    for (const [t, , , p] of this.data.roads) {
      if (!SIDEWALK.test(t)) continue;
      g.lineWidth = ((ROAD_W[t] || 6) + 2 * SIDEWALK_W) / RASTER;
      path(p); g.stroke();
    }
    g.fillStyle = '#ff00ff';
    for (const [, p] of this.data.buildings) { path(p); g.fill(); }
    g.strokeStyle = '#ff0000';
    for (const [t, , , p] of this.data.roads) {
      g.lineWidth = (ROAD_W[t] || 6) / RASTER;
      path(p); g.stroke();
    }
    const img = g.getImageData(0, 0, w, h).data;
    this.mask = new Uint8Array(w * h); // 1 droga, 2 woda, 3 zieleń, 4 budynek, 5 chodnik
    for (let i = 0; i < w * h; i++) {
      const r = img[i * 4] > 128, gg = img[i * 4 + 1] > 128, b = img[i * 4 + 2] > 128;
      this.mask[i] = r && b ? 4 : gg && b ? 5 : r ? 1 : b ? 2 : gg ? 3 : 0;
    }
    // ładna minimapa
    const mm = document.createElement('canvas');
    mm.width = w; mm.height = h;
    const m = mm.getContext('2d');
    m.fillStyle = '#d7d2c6'; m.fillRect(0, 0, w, h);
    const p2 = p => { m.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? m.lineTo : m.moveTo).call(m, tx(p[i]), tz(p[i + 1])); };
    m.fillStyle = '#a8cc8c'; for (const p of this.data.green) { p2(p); m.fill(); }
    m.fillStyle = '#7fb2e5'; for (const p of this.data.water) { p2(p); m.fill('evenodd'); }
    m.fillStyle = '#b3a99b'; for (const [, p] of this.data.buildings) { p2(p); m.fill(); }
    m.lineCap = 'round'; m.lineJoin = 'round';
    for (const [t, , , p] of this.data.roads) {
      m.strokeStyle = MAJOR.test(t) ? '#ffd27a' : '#ffffff';
      m.lineWidth = (ROAD_W[t] || 6) / RASTER;
      p2(p); m.stroke();
    }
    this.minimap = mm;
  }

  surface(x, z) {
    const i = Math.floor((x - BOUNDS.minX) / RASTER), j = Math.floor((z - BOUNDS.minZ) / RASTER);
    if (i < 0 || j < 0 || i >= this.mw || j >= this.mh) return 0;
    return this.mask[j * this.mw + i];
  }

  // ---------- grunt i woda ----------
  buildGround() {
    // tekstura gruntu rysowana wektorowo (1 px = 1 m): chodniki, trawniki, woda
    const W0 = BOUNDS.maxX - BOUNDS.minX, H0 = BOUNDS.maxZ - BOUNDS.minZ;
    const cv = document.createElement('canvas');
    cv.width = W0; cv.height = H0;
    const g = cv.getContext('2d');
    // maska klas nawierzchni (R = trawa, B = woda); detal rysuje shader z tekstur w skali metrów
    g.fillStyle = '#000'; g.fillRect(0, 0, W0, H0);
    const tp = p => { g.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, p[i] - BOUNDS.minX, p[i + 1] - BOUNDS.minZ); };
    g.fillStyle = '#f00'; for (const p of this.data.green) { tp(p); g.fill(); }
    g.fillStyle = '#00f'; for (const p of this.data.water) { tp(p); g.fill('evenodd'); }
    const mtex = new THREE.CanvasTexture(cv);
    mtex.flipY = false; mtex.colorSpace = THREE.NoColorSpace;
    mtex.minFilter = THREE.LinearFilter; mtex.generateMipmaps = false;
    const W = W0, H = H0;
    // siatka terenu z wysokościami (co ~10 m)
    const sx = Math.ceil(W / 10), sz = Math.ceil(H / 10);
    const gg = new THREE.PlaneGeometry(W, H, sx, sz);
    gg.rotateX(-Math.PI / 2);
    const gp = gg.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i) + BOUNDS.minX + W / 2, z = gp.getZ(i) + BOUNDS.minZ + H / 2;
      gp.setXYZ(i, x, this.terrain.at(x, z) - 0.02, z);
    }
    gg.computeVertexNormals();
    const gmat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
    const photo = !!IMG.grass, grassT = tex('grass') || grassTexture(), paveT = tex('sidewalk') || paveTexture(), noiseT = noiseTexture();
    gmat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, {
        maskMap: { value: mtex }, grassMap: { value: grassT }, paveMap: { value: paveT }, noiseMap: { value: noiseT },
        gOrigin: { value: new THREE.Vector2(BOUNDS.minX, BOUNDS.minZ) }, gSize: { value: new THREE.Vector2(W, H) }, gScale: { value: new THREE.Vector2(photo ? 2.6 : 3.1, photo ? 2.0 : 4.0) },
      });
      sh.vertexShader = 'varying vec3 vWPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `varying vec3 vWPos; uniform sampler2D maskMap, grassMap, paveMap, noiseMap; uniform vec2 gOrigin, gSize, gScale;\n` + sh.fragmentShader.replace('#include <map_fragment>', `
        vec2 wp = vWPos.xz;
        vec3 mk = texture2D(maskMap, (wp - gOrigin) / gSize).rgb;
        float n1 = texture2D(noiseMap, wp / 23.0).r, n2 = texture2D(noiseMap, wp / 97.0).g, n3 = texture2D(noiseMap, wp / 5.3).b;
        float gw = smoothstep(0.42, 0.58, mk.r + (n3 - 0.5) * 0.22);
        vec3 grass = mix(texture2D(grassMap, wp / gScale.x).rgb, texture2D(grassMap, wp.yx / (gScale.x * 3.7)).rgb, 0.35) * mix(0.82, 1.1, n1) * mix(vec3(1.0), vec3(1.08, 1.02, 0.8), n2);
        vec3 pave = texture2D(paveMap, wp / gScale.y).rgb; pave *= 1.0; pave *= mix(0.88, 1.06, n1) * mix(1.0, 0.92, n2);
        vec3 col = mix(pave, grass, gw);
        col = mix(col, vec3(0.28, 0.26, 0.22), smoothstep(0.3, 0.7, mk.b) * 0.8);
        diffuseColor.rgb *= col;`);
    };
    const ground = new THREE.Mesh(gg, gmat);
    ground.receiveShadow = true;
    this.group.add(ground);
    // zewnętrzny teren
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.MeshStandardMaterial({ color: 0x7f9a6a, roughness: 1 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.3;
    this.group.add(outer);
    // woda - lekko błyszcząca powierzchnia
    const shapes = [];
    for (const p of this.data.water) {
      if (p.length < 8) continue;
      const pts = [];
      for (let i = 0; i < p.length - 2; i += 2) pts.push(new THREE.Vector2(p[i], -p[i + 1]));
      shapes.push(new THREE.Shape(pts));
    }
    const wg = new THREE.ShapeGeometry(shapes);
    wg.rotateX(-Math.PI / 2);
    this.waterMat = makeWaterMaterial();
    const water = new THREE.Mesh(wg, this.waterMat);
    water.position.y = WATER_Y;
    water.receiveShadow = true;
    this.group.add(water);
    // nabrzeża / mury graniczne mapy (niewidzialne, kolizja przez bounds)
  }

  // ---------- drogi ----------
  buildRoads() {
    // tekstury: asfalt i płyty chodnikowe
    const mkTex = (size, draw, rep = true) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      draw(cv.getContext('2d'), size);
      const t = new THREE.CanvasTexture(cv);
      if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    };
    const photo = !!IMG.asphalt;
    const asphalt = tex('asphalt') || mkTex(1024, (g, n) => { // 1024 px = 8 m: kruszywo, łaty, pęknięcia
      const im = g.createImageData(n, n);
      for (let i = 0; i < n * n; i++) {
        const x = i % n, y = (i / n) | 0;
        const v = 128 + (hash(i * 0.917) - 0.5) * 46 + (hash(Math.floor(x / 4) * 7 + Math.floor(y / 4) * 131) - 0.5) * 18 + (hash(i * 7 + 3) > 0.992 ? 55 : 0);
        im.data.set([v, v, v * 1.02, 255], i * 4);
      }
      g.putImageData(im, 0, 0);
      g.strokeStyle = 'rgba(25,25,25,0.45)';
      for (let k = 0; k < 10; k++) { g.lineWidth = 1 + hash(k * 3) * 1.5; g.beginPath(); let x = hash(k) * n, y = hash(k + 9) * n; g.moveTo(x, y); for (let j = 0; j < 9; j++) { x += (hash(k * 13 + j) - 0.5) * 90; y += (hash(k * 17 + j) - 0.5) * 90; g.lineTo(x, y); } g.stroke(); }
      for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(${hash(k) > 0.5 ? '45,45,48' : '95,95,98'},0.28)`; g.fillRect(hash(k + 30) * n, hash(k + 40) * n, 90 + hash(k + 50) * 160, 60 + hash(k + 60) * 120); }
    });
    const tiles = mkTex(128, (g, n) => {
      g.fillStyle = '#a9a49a'; g.fillRect(0, 0, n, n);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const v = 175 + (hash(i * 4 + j) - 0.5) * 30;
        g.fillStyle = `rgb(${v},${v * 0.97},${v * 0.92})`;
        g.fillRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29);
      }
    });

    const pos = [], col = [], uv = [], idx = [];
    const c = new THREE.Color();
    const markPos = [], markIdx = [];
    const swPos = [], swCol = [], swUv = [], swIdx = [];
    const US = photo ? 3.2 : 8;
    const addVert = (x, y, z, color) => { pos.push(x, y, z); col.push(color.r, color.g, color.b); uv.push(x / US, z / US); return pos.length / 3 - 1; };
    const addMark = (ax, az, bx, bz, wdt, y, y2 = y) => {
      const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
      const mx = -dz / l * wdt / 2, mz = dx / l * wdt / 2;
      const k = markPos.length / 3;
      markPos.push(ax + mx, y, az + mz, ax - mx, y, az - mz, bx + mx, y2, bz + mz, bx - mx, y2, bz - mz);
      markIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    };
    const swQuad = (pts, color) => { // 4 punkty [x,y,z]
      const k = swPos.length / 3;
      const SU = IMG.sidewalk ? 2 : 4;
      for (const [x, y, z] of pts) { swPos.push(x, y, z); swCol.push(color.r, color.g, color.b); swUv.push(x / SU, (z + y * 4) / SU); }
      swIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    };
    const curbC = new THREE.Color(0xd2cfc8), walkC = new THREE.Color(0xffffff), curbSide = new THREE.Color(0xbcb8b0);
    const SWY = 0.13;
    const T = this.terrain;
    for (let ri = 0; ri < this.data.roads.length; ri++) {
      const [t, , , p] = this.data.roads[ri];
      const w = (ROAD_W[t] || 6) / 2;
      c.setHex(t === 'pedestrian' ? ROAD_COL.pedestrian : t === 'living_street' ? ROAD_COL.living_street : MAJOR.test(t) ? ROAD_COL.major : ROAD_COL.default);
      const y = MAJOR.test(t) ? 0.07 : t === 'pedestrian' || t === 'service' ? 0.05 : 0.06;
      const n = p.length / 2;
      const hasSW = SIDEWALK.test(t);
      const deck = this.roadDeck.get(ri);
      const hAt = (i, f, x, z) => deck ? deck[i] + (deck[i + 1] - deck[i]) * f : T.at(x, z);
      for (let i = 0; i < n - 1; i++) {
        const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3];
        if (!inBounds(x0, z0, 50) && !inBounds(x1, z1, 50)) continue;
        const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1;
        const ux = dx / l, uz = dz / l;
        const nx = -uz * w, nz = ux * w;
        // jezdnia dzielona na kawałki, żeby szła po terenie
        const np = Math.max(1, Math.ceil(l / 5));
        let prevA = -1, prevB = -1;
        for (let k = 0; k <= np; k++) {
          const f = k / np, cx = x0 + dx * f, cz = z0 + dz * f;
          const ya = hAt(i, f, cx + nx, cz + nz) + y, yb = hAt(i, f, cx - nx, cz - nz) + y;
          const a = addVert(cx + nx, ya, cz + nz, c), b = addVert(cx - nx, yb, cz - nz, c);
          if (k) idx.push(prevA, prevB, a, prevB, b, a);
          prevA = a; prevB = b;
        }
        // linia środkowa (przerywana) na większych drogach
        if (w >= 5 && t !== 'pedestrian') {
          for (let s = 2; s + 3 < l; s += 8) {
            const ax = x0 + ux * s, az = z0 + uz * s, bx = x0 + ux * (s + 3), bz = z0 + uz * (s + 3);
            addMark(ax, az, bx, bz, 0.15, hAt(i, s / l, ax, az) + y + 0.01, hAt(i, (s + 3) / l, bx, bz) + y + 0.01);
          }
        }
        // chodniki z krawężnikiem (kawałkami, z pominięciem miejsc, gdzie wchodzą na inną jezdnię)
        if (!hasSW && !MAJOR.test(t)) continue;
        const pieces = Math.max(1, Math.ceil(l / 3));
        for (const side of [1, -1]) {
          const sx = -uz * side, sz = ux * side;
          for (let k = 0; k < pieces; k++) {
            const s0 = l * k / pieces, s1 = l * (k + 1) / pieces, sm = (s0 + s1) / 2;
            const mx = x0 + ux * sm, mz = z0 + uz * sm;
            const innerFree = this.surface(mx + sx * (w + 0.7), mz + sz * (w + 0.7)) !== 1;
            const outerFree = this.surface(mx + sx * (w + SIDEWALK_W - 0.5), mz + sz * (w + SIDEWALK_W - 0.5)) !== 1;
            const e0x = x0 + ux * s0 + sx * (w - 0.45), e0z = z0 + uz * s0 + sz * (w - 0.45), e1x = x0 + ux * s1 + sx * (w - 0.45), e1z = z0 + uz * s1 + sz * (w - 0.45);
            if (MAJOR.test(t) && innerFree) addMark(e0x, e0z, e1x, e1z, 0.15, hAt(i, s0 / l, e0x, e0z) + y + 0.01, hAt(i, s1 / l, e1x, e1z) + y + 0.01);
            if (!hasSW || !innerFree || !outerFree) continue;
            const ax = x0 + ux * s0, az = z0 + uz * s0, bx = x0 + ux * s1, bz = z0 + uz * s1;
            const P = (bxp, bzp, off, yy, s) => { const px = bxp + sx * off, pz = bzp + sz * off; return [px, yy + hAt(i, s / l, px, pz), pz]; };
            swQuad([P(ax, az, w, 0.03, s0), P(bx, bz, w, 0.03, s1), P(ax, az, w, SWY, s0), P(bx, bz, w, SWY, s1)], curbSide);
            swQuad([P(ax, az, w, SWY, s0), P(bx, bz, w, SWY, s1), P(ax, az, w + 0.3, SWY, s0), P(bx, bz, w + 0.3, SWY, s1)], curbC);
            swQuad([P(ax, az, w + 0.3, SWY, s0), P(bx, bz, w + 0.3, SWY, s1), P(ax, az, w + SIDEWALK_W, SWY, s0), P(bx, bz, w + SIDEWALK_W, SWY, s1)], walkC);
          }
        }
      }
      // okrągłe łączenia na wierzchołkach (skrzyżowania)
      for (let i = 0; i < n; i++) {
        const x = p[i * 2], z = p[i * 2 + 1];
        if (!inBounds(x, z, 50)) continue;
        const di = Math.min(i, n - 2), df = i > n - 2 ? 1 : 0;
        const ci = addVert(x, hAt(di, df, x, z) + y - 0.002, z, c);
        const seg = 10;
        for (let k = 0; k < seg; k++) {
          const a0 = (k / seg) * Math.PI * 2, rx = x + Math.cos(a0) * w, rz = z + Math.sin(a0) * w;
          addVert(rx, hAt(di, df, rx, rz) + y - 0.002, rz, c);
        }
        for (let k = 0; k < seg; k++) idx.push(ci, ci + 1 + ((k + 1) % seg), ci + 1 + k);
      }
    }
    // przejścia dla pieszych (zebry) na wlotach skrzyżowań; gdy OSM ma węzły przejść, rysuje je furniture.js
    if (!(this.data.points || []).some(q => q[0] === 'crossing')) {
      const key = (x, z) => Math.round(x * 2) + ',' + Math.round(z * 2);
      const cnt = new Map(), maxW = new Map();
      for (const [t, , , p] of this.data.roads) {
        const w = ROAD_W[t] || 6;
        for (let i = 0; i < p.length; i += 2) { const k = key(p[i], p[i + 1]); cnt.set(k, (cnt.get(k) || 0) + 1); maxW.set(k, Math.max(maxW.get(k) || 0, w)); }
      }
      for (let ri = 0; ri < this.data.roads.length; ri++) {
        const [t, , , p] = this.data.roads[ri];
        if (!SIDEWALK.test(t) || this.roadDeck.get(ri)) continue;
        const w = (ROAD_W[t] || 6) / 2, n = p.length / 2;
        for (let i = 0; i < n; i++) {
          const k = key(p[i * 2], p[i * 2 + 1]);
          const deg = (cnt.get(k) || 0) + (i > 0 && i < n - 1 ? 1 : 0);
          if (deg < 3 || !inBounds(p[i * 2], p[i * 2 + 1])) continue;
          const d = maxW.get(k) / 2 + 2.2;
          for (const j of [i - 1, i + 1]) {
            if (j < 0 || j >= n) continue;
            const dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz);
            if (l < d + 3) continue;
            const ux = dx / l, uz = dz / l, nx = -uz, nz = ux;
            const cx = p[i * 2] + ux * d, cz = p[i * 2 + 1] + uz * d;
            for (let o = -w + 0.6; o <= w - 0.5; o += 1.0) {
              const mx = cx + nx * o, mz = cz + nz * o, yy = T.at(mx, mz) + 0.075;
              addMark(mx - ux * 1.5, mz - uz * 1.5, mx + ux * 1.5, mz + uz * 1.5, 0.5, yy);
            }
          }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // kolory dróg są ciemne, tekstura asfaltu ~0.6 jasności -> rozjaśnij bazę
    for (let i = 0; i < col.length; i++) g.attributes.color.array[i] = Math.min(1, photo ? 0.62 + col[i] * 4 : col[i] * 1.6);
    const rmat = new THREE.MeshStandardMaterial({ map: asphalt, normalMap: tex('asphalt_n'), vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    if (photo && IMG.asphalt_cracks) {
      // łaty spękanego asfaltu i ciemniejsze pasy kół (mniej powtarzalności)
      const cr = tex('asphalt_cracks'), nz = noiseTexture();
      rmat.onBeforeCompile = sh => {
        sh.uniforms.crackMap = { value: cr }; sh.uniforms.rNoise = { value: nz };
        sh.fragmentShader = 'uniform sampler2D crackMap, rNoise;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
          vec4 a1 = texture2D(map, vMapUv);
          vec4 a2 = texture2D(crackMap, vMapUv * 0.31 + 0.17);
          float nn = texture2D(rNoise, vMapUv * 0.021).r, n2 = texture2D(rNoise, vMapUv * 0.09).g;
          vec4 sampledDiffuseColor = mix(a1, a2 * vec4(0.82, 0.82, 0.84, 1.0), smoothstep(0.5, 0.66, nn) * 0.85);
          sampledDiffuseColor.rgb *= mix(0.86, 1.08, n2);
          diffuseColor *= sampledDiffuseColor;`);
      };
    }
    const mesh = new THREE.Mesh(g, rmat);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(swPos, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(swCol, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(swUv, 2));
    sg.setIndex(swIdx);
    sg.computeVertexNormals();
    const sw = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ map: tex('sidewalk') || paveTexture(), normalMap: tex('sidewalk_n'), vertexColors: true, color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide }));
    sw.receiveShadow = true;
    this.group.add(sw);

    this._addMark = addMark;
    this._marks = { markPos, markIdx };
    // tory tramwajowe: dwie stalowe szyny (rozstaw 1435 mm) na pasie z betonu/kostki
    {
      const railP = [], railC = [];
      const rib = (ax, az, bx, bz, off, wdt, dy, col) => {
        const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1;
        const nx = -dz / l, nz = dx / l;
        const o1 = off - wdt / 2, o2 = off + wdt / 2;
        const P = (x, z, o) => [x + nx * o, this.terrain.at(x + nx * o, z + nz * o) + dy, z + nz * o];
        const v = [P(ax, az, o1), P(ax, az, o2), P(bx, bz, o1), P(ax, az, o2), P(bx, bz, o2), P(bx, bz, o1)];
        for (const q of v) { railP.push(...q); railC.push(col[0], col[1], col[2]); }
      };
      for (const p of this.data.rails || []) for (let i = 0; i < p.length - 2; i += 2) {
        const ax = p[i], az = p[i + 1], bx = p[i + 2], bz = p[i + 3];
        if (!inBounds(ax, az)) continue;
        const l = Math.hypot(bx - ax, bz - az), np = Math.max(1, Math.ceil(l / 4));
        for (let k = 0; k < np; k++) {
          const x0 = ax + (bx - ax) * k / np, z0 = az + (bz - az) * k / np, x1 = ax + (bx - ax) * (k + 1) / np, z1 = az + (bz - az) * (k + 1) / np;
          rib(x0, z0, x1, z1, 0, 2.3, 0.082, [0.42, 0.41, 0.39]);
          for (const sd of [-0.7175, 0.7175]) {
            rib(x0, z0, x1, z1, sd, 0.12, 0.088, [0.1, 0.1, 0.1]);
            rib(x0, z0, x1, z1, sd + 0.02, 0.06, 0.093, [0.78, 0.78, 0.8]);
          }
        }
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.Float32BufferAttribute(railP, 3));
      rg.setAttribute('color', new THREE.Float32BufferAttribute(railC, 3));
      rg.computeVertexNormals();
      const rm = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      rm.receiveShadow = true;
      this.group.add(rm);
    }
  }

  // przejścia dla pieszych przy skrzyżowaniach + zamknięcie siatki oznakowania
  buildCrossings() {
    const { markPos, markIdx } = this._marks;
    const addMark = this._addMark;
    let count = 0;
    for (const n of this.mainComp) {
      if (n.adj.length < 3) continue;
      for (const [vid, l, wRoad] of n.adj) {
        if (l < 16 || wRoad < 7) continue;
        const m = this.nodes[vid];
        const ux = (m.x - n.x) / l, uz = (m.z - n.z) / l;
        const d = 9, cx = n.x + ux * d, cz = n.z + uz * d;
        const px = -uz, pz = ux;
        const y = 0.085;
        for (let o = -wRoad / 2 + 0.6; o <= wRoad / 2 - 0.4; o += 1.0) {
          const sx = cx + px * o, sz = cz + pz * o;
          const yy = this.terrain.at(sx, sz) + y;
          addMark(sx - ux * 1.5, sz - uz * 1.5, sx + ux * 1.5, sz + uz * 1.5, 0.5, yy);
        }
        // linia zatrzymania
        addMark(n.x + ux * 11, n.z + uz * 11, n.x + ux * 11 - px * (wRoad / 2 - 0.4), n.z + uz * 11 - pz * (wRoad / 2 - 0.4), 0.35, this.terrain.at(n.x + ux * 11, n.z + uz * 11) + y);
        count++;
      }
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(markPos, 3));
    mg.setIndex(markIdx);
    mg.computeVertexNormals();
    const marks = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ color: 0xe8e8e0, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    marks.receiveShadow = true;
    this.group.add(marks);
    return count;
  }

  // ---------- budynki ----------
  buildBuildings() {
    const styles = FACADE_STYLES.map(() => ({ pos: [], uv: [], col: [] }));
    const shop = { pos: [], uv: [], col: [] }, trim = { pos: [], col: [] };
    const roofPos = [], roofCol = [];
    const tiles = { pos: [], uv: [], col: [] };
    const quad = (o, a, b, cc, d, col, uv) => {
      o.pos.push(...a, ...b, ...cc, ...a, ...cc, ...d);
      if (uv) o.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[1], uv[2], uv[3], uv[0], uv[3]);
      for (let k = 0; k < 6; k++) o.col.push(col.r, col.g, col.b);
    };
    const pin = (p, x, z) => { let ins = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) ins = !ins; } return ins; };
    const tc = new THREE.Color(), wc = new THREE.Color();
    const c = new THREE.Color();
    // siatka krawędzi do kolizji
    this.cell = 16;
    this.grid = new Map();
    const addEdge = this.addEdge = (x0, z0, x1, z1) => {
      const e = [x0, z0, x1, z1];
      const minI = Math.floor(Math.min(x0, x1) / this.cell), maxI = Math.floor(Math.max(x0, x1) / this.cell);
      const minJ = Math.floor(Math.min(z0, z1) / this.cell), maxJ = Math.floor(Math.max(z0, z1) / this.cell);
      for (let i = minI; i <= maxI; i++) for (let j = minJ; j <= maxJ; j++) {
        const k = i * 100000 + j;
        let a = this.grid.get(k); if (!a) this.grid.set(k, a = []);
        a.push(e);
      }
    };
    let bi = 0;
    for (const [hTag, p0, colTag, kind] of this.data.buildings) {
      bi++;
      if (p0.length < 8) continue;
      let p = p0;
      // usuń zdublowany ostatni punkt
      if (p[0] === p[p.length - 2] && p[1] === p[p.length - 1]) p = p.slice(0, -2);
      const n = p.length / 2;
      let cx = 0, cz = 0;
      for (let i = 0; i < n; i++) { cx += p[i * 2]; cz += p[i * 2 + 1]; }
      cx /= n; cz /= n;
      if (!inBounds(cx, cz)) continue;
      // pomijaj budynki stojące na jezdni (np. wiaty) - zbyt mało miejsca
      const area = Math.abs(polyArea(p));
      if (area < 12) continue;
      const rnd = hash(bi);
      let h = hTag || (area < 50 ? 3 + rnd * 1.5 : area < 150 ? 7 + rnd * 5 : 13 + rnd * 9);
      h = Math.min(h, 90);
      if (kind === 'station') { this.stationFoot = p; continue; } // dworzec budowany osobno (railway.js)
      // podstawa budynku: najniższy punkt terenu pod obrysem, dach: średnia + wysokość
      let tMin = 1e9, tSum = 0;
      for (let i = 0; i < n; i++) { const t = this.terrain.at(p[i * 2], p[i * 2 + 1]); tMin = Math.min(tMin, t); tSum += t; }
      const y0 = tMin - 0.5, yT = tSum / n + h;
      c.set(colTag || FACADES[Math.floor(rnd * FACADES.length)]);
      const roofC = new THREE.Color().copy(c).multiplyScalar(0.55).lerp(new THREE.Color(0x6b4a3a), 0.4);
      // orientacja: CCW w płaszczyźnie (x,z)
      const ccw = polyArea(p) > 0;
      // styl fasady: cegła rzadziej, bloki dla wysokich i dużych
      const big = area > 900 || h > 24;
      const style = colTag ? (rnd < 0.5 ? 0 : 1) : big ? (rnd < 0.6 ? 2 : 0) : rnd < 0.12 ? 3 : rnd < 0.56 ? 0 : 1;
      const S = styles[style];
      const hasShop = h >= 9 && style !== 3 && hash(bi * 7.1) < 0.75;
      const yG = hasShop ? tSum / n + 4 : y0;
      wc.copy(style === 3 ? new THREE.Color(0xffffff) : c);
      tc.copy(c).lerp(new THREE.Color(0xffffff), 0.45);
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        let x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[j * 2], z1 = p[j * 2 + 1];
        if (!ccw) { [x0, x1] = [x1, x0]; [z0, z1] = [z1, z0]; }
        const len = Math.hypot(x1 - x0, z1 - z0);
        // całe przęsła okienne na ścianie
        const bays = Math.max(1, Math.round(len / 3.2));
        const u0 = -acc, u1 = -(acc + bays); acc += bays; // u rośnie w prawo patrząc z zewnątrz
        const shade = 0.85 + 0.15 * Math.abs(Math.sin(Math.atan2(z1 - z0, x1 - x0)));
        const sc = wc.clone().multiplyScalar(shade);
        quad(S, [x0, yG, z0], [x1, yG, z1], [x1, yT, z1], [x0, yT, z0], sc, [u0, 0, u1, (yT - yG) / 3.2]);
        if (hasShop) quad(shop, [x0, y0, z0], [x1, y0, z1], [x1, yG, z1], [x0, yG, z0], c.clone().multiplyScalar(shade), [u0 / SHOPS.length + (bi % SHOPS.length) / SHOPS.length, (y0 - yG) / 4 + 1, u1 / SHOPS.length + (bi % SHOPS.length) / SHOPS.length, 1]);
        // gzyms i attyka: listwa wysunięta na zewnątrz
        let nx = (z1 - z0) / (len || 1), nz = -(x1 - x0) / (len || 1);
        if (len > 0.5 && pin(p, (x0 + x1) / 2 + nx * 0.2, (z0 + z1) / 2 + nz * 0.2)) { nx = -nx; nz = -nz; }
        if (len > 0.5 && h > 5) {
          const o = 0.35, ct = tc.clone().multiplyScalar(shade);
          quad(trim, [x0 + nx * o, yT - 0.7, z0 + nz * o], [x1 + nx * o, yT - 0.7, z1 + nz * o], [x1 + nx * o, yT + 0.25, z1 + nz * o], [x0 + nx * o, yT + 0.25, z0 + nz * o], ct);
          quad(trim, [x0, yT - 0.7, z0], [x1, yT - 0.7, z1], [x1 + nx * o, yT - 0.7, z1 + nz * o], [x0 + nx * o, yT - 0.7, z0 + nz * o], ct.clone().multiplyScalar(0.7));
          quad(trim, [x0 + nx * o, yT + 0.25, z0 + nz * o], [x1 + nx * o, yT + 0.25, z1 + nz * o], [x1, yT + 0.25, z1], [x0, yT + 0.25, z0], ct);
          if (hasShop) {
            const o2 = 0.15;
            quad(trim, [x0 + nx * o2, yG - 0.15, z0 + nz * o2], [x1 + nx * o2, yG - 0.15, z1 + nz * o2], [x1 + nx * o2, yG + 0.2, z1 + nz * o2], [x0 + nx * o2, yG + 0.2, z0 + nz * o2], ct);
          }
        }
        addEdge(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]);
      }
      // dach mansardowy kryty dachówką (kamienice): pas skośny wokół obrysu + płaski środek
      let roofY = yT, roofPoly = p;
      const mans = h > 8 && h < 32 && area > 90 && style !== 2 && n <= 40;
      if (mans) {
        const d = Math.min(2.6, Math.sqrt(area) * 0.16), rise = d * 1.25, y1 = yT + 0.25;
        const inn = [];
        for (let i = 0; i < n; i++) {
          const ip = (i - 1 + n) % n, inx = (i + 1) % n;
          const en = (ax, az, bx, bz) => { const l = Math.hypot(bx - ax, bz - az) || 1; let ex = (bz - az) / l, ez = -(bx - ax) / l; if (!pin(p, (ax + bx) / 2 + ex * 0.3, (az + bz) / 2 + ez * 0.3)) { ex = -ex; ez = -ez; } return [ex, ez]; };
          const [ax, az] = en(p[ip * 2], p[ip * 2 + 1], p[i * 2], p[i * 2 + 1]), [bx, bz] = en(p[i * 2], p[i * 2 + 1], p[inx * 2], p[inx * 2 + 1]);
          let mx = ax + bx, mz = az + bz; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
          const cosH = Math.max(0.5, mx * ax + mz * az);
          inn.push(p[i * 2] + mx * d / cosH, p[i * 2 + 1] + mz * d / cosH);
        }
        const tcol = hash(bi * 2.7) < 0.7 ? new THREE.Color(0xffffff) : new THREE.Color(0x6a6260);
        let accR = 0;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1];
          const len = Math.hypot(bx - ax, bz - az), sl = Math.hypot(d, rise);
          const sh = 0.8 + 0.2 * Math.abs(Math.sin(Math.atan2(bz - az, bx - ax)));
          quad(tiles, [ax, y1, az], [bx, y1, bz], [inn[j * 2], y1 + rise, inn[j * 2 + 1]], [inn[i * 2], y1 + rise, inn[i * 2 + 1]], tcol.clone().multiplyScalar(sh), [accR / 2.5, 0, (accR + len) / 2.5, sl / 2.5]);
          accR += len;
        }
        roofY = y1 + rise; roofPoly = inn;
      }
      // kominy na dachach kamienic
      if (h > 8 && h < 30 && area > 60) {
        let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
        for (let i = 0; i < n; i++) { mnx = Math.min(mnx, p[i * 2]); mxx = Math.max(mxx, p[i * 2]); mnz = Math.min(mnz, p[i * 2 + 1]); mxz = Math.max(mxz, p[i * 2 + 1]); }
        for (let k = 0; k < 3; k++) {
          const kx = (mnx + mxx) / 2 + (hash(bi * 3 + k) - 0.5) * 0.8 * (mxx - mnx), kz = (mnz + mxz) / 2 + (hash(bi * 5 + k) - 0.5) * 0.8 * (mxz - mnz);
          if (!pin(p, kx, kz)) continue;
          const cw = 0.35, ch = 1.6 + (roofY - yT), kc = new THREE.Color(0x8a4f3c);
          for (const [ax, az, bx2, bz2] of [[-cw, -cw, cw, -cw], [cw, -cw, cw, cw], [cw, cw, -cw, cw], [-cw, cw, -cw, -cw]])
            quad(trim, [kx + ax, yT, kz + az], [kx + bx2, yT, kz + bz2], [kx + bx2, yT + ch, kz + bz2], [kx + ax, yT + ch, kz + az], kc);
          quad(trim, [kx - cw, yT + ch, kz - cw], [kx + cw, yT + ch, kz - cw], [kx + cw, yT + ch, kz + cw], [kx - cw, yT + ch, kz + cw], new THREE.Color(0x3a3a3a));
        }
      }
      // dach
      const contour = [];
      for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(roofPoly[i * 2], roofPoly[i * 2 + 1]));
      const tris = THREE.ShapeUtils.triangulateShape(contour, []);
      for (const t of tris) {
        // kolejność tak, by normalna była w górę
        const [a, b, d] = THREE.ShapeUtils.isClockWise(contour) ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]];
        for (const k of [a, b, d]) { roofPos.push(contour[k].x, roofY, contour[k].y); roofCol.push(roofC.r, roofC.g, roofC.b); }
      }
    }
    this.nightMats = [];
    const mkMesh = (o, map, nightMap, perBay) => {
      if (!o.pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
      if (o.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
      g.computeVertexNormals();
      const mat = new THREE.MeshStandardMaterial({ map: map || null, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide });
      if (nightMap) {
        mat.emissiveMap = nightMap; mat.emissive.set(0x000000);
        // co które okno świeci: losowo dla każdego przęsła i kondygnacji
        if (perBay) mat.onBeforeCompile = sh => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= step(0.45, fract(sin(dot(floor(vEmissiveMapUv), vec2(12.9898, 78.233))) * 43758.5453));');
        };
        this.nightMats.push(mat);
      }
      const m = new THREE.Mesh(g, mat);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
    };
    styles.forEach((o, k) => mkMesh(o, FACADE_STYLES[k](), nightWindowTex(k), true));
    const st = shopTexture(); st.wrapT = THREE.ClampToEdgeWrapping;
    const nst = nightShopTex(st.image, SHOPS.length); nst.wrapT = THREE.ClampToEdgeWrapping;
    mkMesh(shop, st, nst, false);
    mkMesh(trim, null);
    const rt = tex('roof');
    if (rt) mkMesh(tiles, rt); else { tiles.uv = null; mkMesh(tiles, null); }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(roofPos, 3));
    rg.setAttribute('color', new THREE.Float32BufferAttribute(roofCol, 3));
    rg.computeVertexNormals();
    const roofs = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    roofs.castShadow = true;
    this.group.add(roofs);
  }

  // ---------- kolizje: okrąg vs krawędzie budynków ----------
  collideCircle(x, z, r) {
    let px = 0, pz = 0, hit = false;
    const i0 = Math.floor((x - r) / this.cell), i1 = Math.floor((x + r) / this.cell);
    const j0 = Math.floor((z - r) / this.cell), j1 = Math.floor((z + r) / this.cell);
    const seen = new Set();
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * 100000 + j;
      const edges = this.grid.get(k);
      if (edges) for (const e of edges) {
        if (seen.has(e)) continue; seen.add(e);
        const [ax, az, bx, bz] = e;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
        const cx = ax + dx * t, cz = az + dz * t;
        let ox = x - cx, oz = z - cz; const d = Math.hypot(ox, oz);
        if (d < r && d > 1e-6) { px += ox / d * (r - d); pz += oz / d * (r - d); hit = true; }
      }
    }
    // granice mapy
    if (x - r < BOUNDS.minX) { px += BOUNDS.minX - (x - r); hit = true; }
    if (x + r > BOUNDS.maxX) { px -= x + r - BOUNDS.maxX; hit = true; }
    if (z - r < BOUNDS.minZ) { pz += BOUNDS.minZ - (z - r); hit = true; }
    if (z + r > BOUNDS.maxZ) { pz -= z + r - BOUNDS.maxZ; hit = true; }
    return hit ? [px, pz] : null;
  }

  // ---------- graf dróg (dla wyścigów i AI) ----------
  buildGraph() {
    const nodes = new Map(); // key -> {id,x,z,adj:[[id,len]],names:Set}
    const list = [];
    const key = (x, z) => x + ',' + z;
    const get = (x, z) => {
      const k = key(x, z);
      let n = nodes.get(k);
      if (!n) { n = { id: list.length, x, z, adj: [], names: new Set() }; nodes.set(k, n); list.push(n); }
      return n;
    };
    this.data.roads.forEach(([t, name, , p], ri) => {
      if (t === 'pedestrian' || t === 'service') return;
      const deck = this.roadDeck.get(ri);
      for (let i = 0; i < p.length - 2; i += 2) {
        if (!inBounds(p[i], p[i + 1], -30) || !inBounds(p[i + 2], p[i + 3], -30)) continue;
        const a = get(p[i], p[i + 1]), b = get(p[i + 2], p[i + 3]);
        if (a.y === undefined) a.y = deck ? deck[i / 2] + 0.06 : this.terrain.at(a.x, a.z);
        if (b.y === undefined) b.y = deck ? deck[i / 2 + 1] + 0.06 : this.terrain.at(b.x, b.z);
        const l = Math.hypot(a.x - b.x, a.z - b.z);
        if (l < 0.01) continue;
        const rw = ROAD_W[t] || 6;
        a.adj.push([b.id, l, rw]); b.adj.push([a.id, l, rw]);
        if (name) { a.names.add(name); b.names.add(name); }
      }
    });
    // tylko największa spójna składowa
    const comp = new Int32Array(list.length).fill(-1);
    let best = -1, bestSize = 0;
    for (const n of list) {
      if (comp[n.id] >= 0) continue;
      const stack = [n.id]; comp[n.id] = n.id; let size = 0;
      while (stack.length) { const u = stack.pop(); size++; for (const [v] of list[u].adj) if (comp[v] < 0) { comp[v] = n.id; stack.push(v); } }
      if (size > bestSize) { bestSize = size; best = n.id; }
    }
    this.nodes = list;
    this.mainComp = list.filter(n => comp[n.id] === best);
    this.comp = comp; this.bestComp = best;
  }

  nearestNode(x, z, name) {
    let best = null, bd = Infinity;
    for (const n of this.mainComp) {
      if (name && !n.names.has(name)) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // centroid ulicy o danej nazwie
  streetCenter(name) {
    let sx = 0, sz = 0, c = 0;
    for (const n of this.mainComp) if (n.names.has(name)) { sx += n.x; sz += n.z; c++; }
    return c ? [sx / c, sz / c] : null;
  }

  shortestPath(a, b) {
    const N = this.nodes.length;
    const dist = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1);
    const heap = [[0, a.id]];
    dist[a.id] = 0;
    const push = (it) => { heap.push(it); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, u] = pop();
      if (u === b.id) break;
      if (d > dist[u]) continue;
      for (const [v, l] of this.nodes[u].adj) {
        // lekka kara za bardzo krótkie zakręty: preferuj główne drogi
        const nd = d + l;
        if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); }
      }
    }
    if (prev[b.id] < 0 && a.id !== b.id) return null;
    const path = [];
    for (let u = b.id; u >= 0; u = prev[u]) { path.push(this.nodes[u]); if (u === a.id) break; }
    return path.reverse();
  }
}
