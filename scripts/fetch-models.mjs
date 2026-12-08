// Pobiera wybrane modele aut z Sketchfab (licencje CC) i zapisuje je zoptymalizowane w models/.
// Wymaga sekretu SKETCHFAB_TOKEN (darmowe konto Sketchfab -> Settings -> Password & API).
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const TOKEN = process.env.SKETCHFAB_TOKEN;
if (!TOKEN) { console.error('Brak SKETCHFAB_TOKEN'); process.exit(1); }
const PICKS = JSON.parse(fs.readFileSync('scripts/model-picks.json', 'utf8'));
fs.mkdirSync('models', { recursive: true });
fs.mkdirSync('/tmp/m', { recursive: true });
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
let credits = fs.existsSync('models/credits.json') ? JSON.parse(fs.readFileSync('models/credits.json', 'utf8')) : [];
for (const [id, uids] of Object.entries(PICKS)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  credits = credits.filter(c => c.id !== id);
  let ok = false;
  for (const uid of uids) {
    try {
      const meta = await (await fetch(`https://api.sketchfab.com/v3/models/${uid}`)).json();
      const r = await fetch(`https://api.sketchfab.com/v3/models/${uid}/download`, { headers: { Authorization: `Token ${TOKEN}` } });
      if (!r.ok) { console.log(id, uid, 'download HTTP', r.status, await r.text()); continue; }
      const d = await r.json();
      console.log(id, uid, 'formats', Object.keys(d).join(','));
      const dir = `/tmp/m/${id}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
      let input;
      if (d.glb && d.glb.url) {
        fs.writeFileSync(`${dir}/in.glb`, Buffer.from(await (await fetch(d.glb.url)).arrayBuffer())); input = `${dir}/in.glb`;
      } else {
        fs.writeFileSync(`${dir}/in.zip`, Buffer.from(await (await fetch(d.gltf.url)).arrayBuffer()));
        execSync(`cd ${dir} && unzip -q -o in.zip`);
        input = `${dir}/scene.gltf`;
      }
      const out = `models/${id}.glb`;
      execSync(`npx --yes @gltf-transform/cli@4 optimize "${input}" ${out} --compress quantize --texture-compress webp --texture-size 1024 --palette false --join false --flatten false --instance false --simplify true --simplify-ratio 0.6 --simplify-error 0.0008`, { stdio: 'inherit' });
      const kb = Math.round(fs.statSync(out).size / 1024);
      console.log(id, 'saved', out, kb, 'KB');
      // spis materiałów i węzłów (do konfiguracji w grze)
      execSync(`npx --yes @gltf-transform/cli@4 inspect ${out} > models/${id}.txt || true`, { stdio: 'inherit', shell: '/bin/bash' });
      credits.push({ id, uid, name: meta.name, author: meta.user && (meta.user.displayName || meta.user.username), profile: meta.user && meta.user.profileUrl, license: meta.license && meta.license.label, licenseUrl: meta.license && meta.license.url, url: meta.viewerUrl, kb });
      ok = true; break;
    } catch (e) { console.log(id, uid, 'error', e.message); }
  }
  if (!ok) console.log(id, 'NIE POBRANO');
}
fs.writeFileSync('models/credits.json', JSON.stringify(credits, null, 1));
