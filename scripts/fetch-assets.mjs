// Pobiera darmowe (CC0) tekstury, modele i niebo HDRI z Poly Haven i ambientCG.
// Uruchamiane w GitHub Action (piaskownica nie ma dostępu do tych serwisów).
// Bez pliku picks: zapisuje tylko katalog dostępnych zasobów do assets/catalog.txt.
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const OUT = 'assets';
fs.mkdirSync(OUT, { recursive: true });
const j = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'szczecin-garage-asset-fetch' } }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const dl = async (u, f) => {
  const r = await fetch(u, { headers: { 'User-Agent': 'szczecin-garage-asset-fetch' } });
  if (!r.ok) throw new Error(u + ' ' + r.status);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  console.log('  ', f, (fs.statSync(f).size / 1024 | 0) + ' KB');
};

// ---- katalog ----
const lines = [];
for (const t of ['textures', 'models', 'hdris']) {
  const all = await j(`https://api.polyhaven.com/assets?t=${t}`);
  for (const [id, a] of Object.entries(all)) lines.push(`ph ${t} ${id} | ${(a.categories || []).join(',')} | ${(a.tags || []).join(',')}`);
}
for (const q of ['facade', 'asphalt', 'paving', 'grass', 'road', 'leaf', 'bark', 'roof', 'cobblestone', 'window', 'tiles']) {
  try {
    const r = await j(`https://ambientcg.com/api/v2/full_json?type=Material,Atlas,Decal&q=${q}&limit=60`);
    for (const a of r.foundAssets || []) lines.push(`acg ${q} ${a.assetId} | ${(a.tags || []).join(',')}`);
  } catch (e) { lines.push('acg err ' + q + ' ' + e.message); }
}
fs.writeFileSync(path.join(OUT, 'catalog.txt'), lines.join('\n'));
console.log('katalog', lines.length);

// ---- wybrane zasoby ----
const picksFile = 'scripts/asset-picks.json';
if (!fs.existsSync(picksFile)) process.exit(0);
const picks = JSON.parse(fs.readFileSync(picksFile, 'utf8'));
const credits = [];
const RES = picks.res || '1k';
for (const [name, id] of Object.entries(picks.phTextures || {})) {
  console.log('tekstura', name, id);
  const f = await j(`https://api.polyhaven.com/files/${id}`);
  const want = { Diffuse: 'diff', nor_gl: 'nor', Rough: 'rough', AO: 'ao', Displacement: null };
  for (const [k, short] of Object.entries(want)) {
    if (!short || !f[k]) continue;
    const res = f[k][RES] || f[k]['1k'];
    const u = (res.jpg || res.png).url;
    await dl(u, `${OUT}/tex/${name}_${short}.jpg`);
  }
  credits.push({ name, id, src: `https://polyhaven.com/a/${id}`, license: 'CC0' });
}
for (const [name, id] of Object.entries(picks.phModels || {})) {
  console.log('model', name, id);
  const f = await j(`https://api.polyhaven.com/files/${id}`);
  const g = f.gltf[picks.modelRes || '1k'].gltf;
  const dir = `${OUT}/models/${name}`;
  await dl(g.url, `${dir}/${name}.gltf`);
  for (const [p, inc] of Object.entries(g.include || {})) await dl(inc.url, `${dir}/${p}`);
  credits.push({ name, id, src: `https://polyhaven.com/a/${id}`, license: 'CC0' });
}
for (const [name, id] of Object.entries(picks.phHdris || {})) {
  console.log('hdri', name, id);
  const f = await j(`https://api.polyhaven.com/files/${id}`);
  await dl(f.hdri[picks.hdriRes || '2k'].hdr.url, `${OUT}/sky/${name}.hdr`);
  if (f.tonemapped) await dl(f.tonemapped.url, `${OUT}/sky/${name}_tonemapped.jpg`);
  credits.push({ name, id, src: `https://polyhaven.com/a/${id}`, license: 'CC0' });
}
for (const [name, id] of Object.entries(picks.acg || {})) {
  console.log('ambientCG', name, id);
  const zip = `/tmp/${id}.zip`;
  await dl(`https://ambientcg.com/get?file=${id}_1K-JPG.zip`, zip);
  const tmp = `/tmp/acg_${id}`;
  execSync(`rm -rf ${tmp} && mkdir -p ${tmp} && unzip -q -o ${zip} -d ${tmp}`);
  for (const f of fs.readdirSync(tmp)) {
    const m = f.match(/_(Color|NormalGL|Roughness|AmbientOcclusion|Opacity)\.(jpg|png)$/);
    if (!m) continue;
    const short = { Color: 'diff', NormalGL: 'nor', Roughness: 'rough', AmbientOcclusion: 'ao', Opacity: 'alpha' }[m[1]];
    fs.copyFileSync(path.join(tmp, f), `${OUT}/tex/${name}_${short}.${m[2]}`);
    console.log('  ', name, short);
  }
  credits.push({ name, id, src: `https://ambientcg.com/a/${id}`, license: 'CC0' });
}
fs.writeFileSync(path.join(OUT, 'credits.json'), JSON.stringify(credits, null, 1));
