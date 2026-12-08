// Pobiera dane OpenStreetMap dla centrum Szczecina i zapisuje je w kompaktowym formacie
// do data/szczecin.json. Uruchamiane przez GitHub Actions (workflow "Fetch OSM data").
// Dane: © OpenStreetMap contributors, licencja ODbL.
import { writeFileSync, mkdirSync } from 'node:fs';
import { PNG } from 'pngjs';

const S = 53.4135, N = 53.447, W = 14.528, E = 14.572;
const NY = 8, NX = 6;
const LAT0 = 53.4305, LON0 = 14.5505;
const K = 111320, KX = K * Math.cos(LAT0 * Math.PI / 180);
const API = 'https://api.openstreetmap.org/api/0.6';
const UA = { 'User-Agent': 'szczecin-garage-game/1.0 (student project, github.com/Wiktorrr77/szczecin-garage)' };

const nodes = new Map(), ways = new Map(), rels = new Map(), tagged = new Map();
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function getJSON(url) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return await r.json();
      console.warn(url, r.status);
    } catch (e) { console.warn(url, e.message); }
    await sleep(2000 * (i + 1));
  }
  throw new Error('failed ' + url);
}
function add(j) {
  for (const el of j.elements) {
    if (el.type === 'node') { nodes.set(el.id, [el.lat, el.lon]); if (el.tags) tagged.set(el.id, el); }
    else if (el.type === 'way') ways.set(el.id, el);
    else rels.set(el.id, el);
  }
}

for (let iy = 0; iy < NY; iy++) for (let ix = 0; ix < NX; ix++) {
  const s = S + (N - S) * iy / NY, n = S + (N - S) * (iy + 1) / NY;
  const w = W + (E - W) * ix / NX, e = W + (E - W) * (ix + 1) / NX;
  console.log('tile', ix, iy);
  add(await getJSON(`${API}/map.json?bbox=${w},${s},${e},${n}`));
  await sleep(300);
}
// pełna geometria rzek (Odra, Duńczyca, kanały) i innych wód będących relacjami
const waterRels = [...rels.values()].filter(r => r.tags && (r.tags.natural === 'water' || r.tags.waterway === 'riverbank'));
for (const r of waterRels) {
  console.log('water relation', r.id);
  add(await getJSON(`${API}/relation/${r.id}/full.json`));
}

const P = ids => {
  const a = [];
  for (const id of ids) {
    const n = nodes.get(id); if (!n) continue;
    a.push(Math.round((n[1] - LON0) * KX * 2) / 2, Math.round(-(n[0] - LAT0) * K * 2) / 2);
  }
  return a;
};

// łączy fragmenty (listy id węzłów) w zamknięte pierścienie
function rings(parts) {
  parts = parts.filter(p => p && p.length > 1).map(p => p.slice());
  const out = [];
  while (parts.length) {
    let ring = parts.shift();
    let guard = 0;
    while (ring[0] !== ring[ring.length - 1] && guard++ < 10000) {
      const end = ring[ring.length - 1];
      const i = parts.findIndex(p => p[0] === end || p[p.length - 1] === end);
      if (i < 0) break;
      let p = parts.splice(i, 1)[0];
      if (p[0] !== end) p = p.reverse();
      ring = ring.concat(p.slice(1));
    }
    out.push(ring);
  }
  return out;
}

const DRIVE = /^(motorway|trunk|primary|secondary|tertiary|residential|unclassified|living_street|primary_link|secondary_link|tertiary_link|trunk_link|motorway_link|service|pedestrian)$/;
const GREEN = t => t.landuse === 'grass' || t.leisure === 'park' || t.leisure === 'garden' || t.landuse === 'recreation_ground' ||
  t.landuse === 'village_green' || t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub' || t.landuse === 'meadow' || t.landuse === 'cemetery';
const height = t => {
  const h = parseFloat(t.height) || (t['building:levels'] ? parseFloat(t['building:levels']) * 3.2 + 1 : 0);
  return Math.round(h) || 0;
};
const color = t => (t['building:colour'] || '').startsWith('#') ? t['building:colour'] : '';

const out = { attribution: '© OpenStreetMap contributors (ODbL); elevation: Mapzen/AWS Terrain Tiles (SRTM, EU-DEM)', origin: { lat: LAT0, lon: LON0 }, roads: [], buildings: [], water: [], green: [], rails: [], railways: [], platforms: [], canopies: [], station: [] };
const relMember = new Set();
for (const r of rels.values()) for (const m of r.members || []) if (m.type === 'way' && m.role === 'outer' && r.tags && r.tags.type === 'multipolygon') relMember.add(m.ref);

for (const w of ways.values()) {
  const t = w.tags || {};
  if (t.highway && DRIVE.test(t.highway)) {
    if (t.highway === 'service' && t.service && t.service !== 'alley') continue;
    if (t.area === 'yes') continue;
    out.roads.push([t.highway, t.name || '', t.bridge ? 1 : 0, P(w.nodes)]);
  } else if (t.railway === 'tram') {
    out.rails.push(P(w.nodes));
  } else if ((t.railway === 'rail' || t.railway === 'light_rail') && !t.disused) {
    out.railways.push([t.bridge ? 1 : 0, t.service ? 1 : 0, P(w.nodes)]);
  } else if (t.railway === 'platform' || (t.public_transport === 'platform' && t.train === 'yes')) {
    out.platforms.push([w.nodes[0] === w.nodes[w.nodes.length - 1] ? 1 : 0, P(w.nodes)]);
  } else if (t.building === 'roof' || t.building === 'canopy') {
    out.canopies.push([height(t), P(w.nodes)]);
  } else if (t.building === 'train_station' || (t.building && /dworzec|Szczecin Główny/i.test(t.name || ''))) {
    out.station.push([height(t), P(w.nodes), t.name || '']);
    out.buildings.push([height(t), P(w.nodes), color(t), 'station']);
  } else if (t.building && !t['building:part']) {
    out.buildings.push([height(t), P(w.nodes), color(t)]);
  } else if (t.natural === 'water' || t.waterway === 'riverbank') {
    out.water.push(P(w.nodes));
  } else if (GREEN(t)) {
    out.green.push(P(w.nodes));
  }
}
for (const r of rels.values()) {
  const t = r.tags || {};
  if (t.type !== 'multipolygon') continue;
  const kind = t.building ? 'b' : (t.natural === 'water' || t.waterway === 'riverbank') ? 'w' : GREEN(t) ? 'g' : null;
  if (!kind) continue;
  const parts = (r.members || []).filter(m => m.type === 'way' && m.role === 'outer').map(m => ways.get(m.ref)?.nodes);
  if (parts.some(p => !p)) { if (kind === 'b') continue; }
  for (const ring of rings(parts)) {
    if (ring.length < 4) continue;
    const pts = P(ring);
    if (kind === 'b') out.buildings.push([height(t), pts, color(t)]);
    else if (kind === 'w') out.water.push(pts);
    else out.green.push(pts);
  }
}
// ---------- wysokości terenu: kafelki Terrarium (AWS Open Data) ----------
const Z = 14;
const lon2x = lon => (lon + 180) / 360 * 2 ** Z;
const lat2y = lat => (1 - Math.log(Math.tan(lat * Math.PI / 180) + 1 / Math.cos(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** Z;
const tiles = new Map();
async function tile(tx, ty) {
  const k = tx + '/' + ty;
  if (!tiles.has(k)) {
    const r = await fetch(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${Z}/${tx}/${ty}.png`);
    if (!r.ok) throw new Error('tile ' + k + ' ' + r.status);
    tiles.set(k, PNG.sync.read(Buffer.from(await r.arrayBuffer())));
  }
  return tiles.get(k);
}
async function elevAt(lat, lon) {
  const fx = lon2x(lon), fy = lat2y(lat);
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const png = await tile(tx, ty);
  const px = Math.min(255, Math.floor((fx - tx) * 256)), py = Math.min(255, Math.floor((fy - ty) * 256));
  const i = (py * 256 + px) * 4;
  return png.data[i] * 256 + png.data[i + 1] + png.data[i + 2] / 256 - 32768;
}
const STEP = 15;
const x0 = Math.floor((W - LON0) * KX / STEP) * STEP, x1 = Math.ceil((E - LON0) * KX / STEP) * STEP;
const z0 = Math.floor(-(N - LAT0) * K / STEP) * STEP, z1 = Math.ceil(-(S - LAT0) * K / STEP) * STEP;
const nx = (x1 - x0) / STEP + 1, nz = (z1 - z0) / STEP + 1;
const heights = [];
for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
  const x = x0 + i * STEP, z = z0 + j * STEP;
  const lon = LON0 + x / KX, lat = LAT0 - z / K;
  heights.push(Math.round((await elevAt(lat, lon)) * 10) / 10);
}
out.elevation = { x0, z0, step: STEP, nx, nz, h: heights };
console.log('elevation grid', nx, nz, 'min', Math.min(...heights), 'max', Math.max(...heights));

mkdirSync('data', { recursive: true });
// punkty: przystanki, ławki, znaki, sygnalizacja, przejścia, pojedyncze drzewa
out.points = [];
for (const el of tagged.values()) {
  const t = el.tags;
  const type = t.highway === 'bus_stop' ? 'bus' : (t.railway === 'tram_stop' || (t.public_transport === 'platform' && t.tram === 'yes')) ? 'tram'
    : t.amenity === 'bench' ? 'bench' : t.highway === 'crossing' ? 'crossing' : t.highway === 'traffic_signals' ? 'signals'
    : t.natural === 'tree' ? 'tree' : t.highway === 'stop' ? 'stop' : t.highway === 'give_way' ? 'giveway'
    : t.amenity === 'waste_basket' ? 'bin' : t.amenity === 'fountain' ? 'fountain' : t.highway === 'street_lamp' ? 'lamp' : null;
  if (!type) continue;
  const [x, z] = P([el.id]);
  if (x === undefined) continue;
  out.points.push([type, x, z, t.name || '', t.shelter === 'yes' ? 1 : 0]);
}
console.log('points', out.points.length);
writeFileSync('data/szczecin.json', JSON.stringify(out));
console.log('roads', out.roads.length, 'buildings', out.buildings.length, 'water', out.water.length, 'green', out.green.length);
