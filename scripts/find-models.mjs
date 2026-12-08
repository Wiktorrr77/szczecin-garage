// Szuka darmowych modeli aut (licencja CC) na Sketchfab - tylko wyszukiwanie, bez pobierania.
const queries = ['fso polonez', 'polonez caro', 'golf gti mk4', 'golf gti mk5', 'golf gti', 'bmw e46', 'bmw e46 coupe', 'subaru impreza wrx sti', 'impreza sti', 'ford mustang gt', 'mustang gt 2015', 'mustang 2005'];
const out = [];
for (const q of queries) {
  for (const lic of ['by', 'cc0']) {
    const url = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&license=${lic}&q=${encodeURIComponent(q)}&count=12&sort_by=-likeCount`;
    const r = await fetch(url);
    if (!r.ok) { console.log('ERR', q, r.status); continue; }
    const j = await r.json();
    for (const m of j.results || []) out.push({ q, uid: m.uid, name: m.name, user: m.user && m.user.username, lic: m.license && m.license.label, faces: m.faceCount, likes: m.likeCount, anim: m.animationCount, url: m.viewerUrl });
  }
}
const seen = new Set();
for (const m of out) { if (seen.has(m.uid)) continue; seen.add(m.uid); console.log(JSON.stringify(m)); }
