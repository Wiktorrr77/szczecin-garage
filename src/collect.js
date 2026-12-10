// Znajdźki: 30 złotych Gryfów (herb Szczecina) ukrytych przy ulicach całego centrum.
// Każdy: +500 zł, zebrane zapisują się w save.gryfy. Widoczne z daleka dzięki świetlnej kolumnie.
import * as THREE from 'three';

function gryfTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(110, 100, 10, 128, 128, 128); gr.addColorStop(0, '#fff3a8'); gr.addColorStop(0.6, '#e0b02a'); gr.addColorStop(1, '#9a6a08');
  g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
  g.strokeStyle = '#7a5206'; g.lineWidth = 8; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke();
  // uproszczony gryf: czerwona sylwetka z dziobem, skrzydłem i ogonem
  g.fillStyle = '#c8102e';
  g.beginPath();
  g.moveTo(92, 200); g.lineTo(104, 150); g.lineTo(86, 120); g.lineTo(98, 78); g.lineTo(122, 58); g.lineTo(150, 62); g.lineTo(166, 52); g.lineTo(158, 74);
  g.lineTo(140, 80); g.lineTo(150, 104); g.lineTo(186, 86); g.lineTo(176, 120); g.lineTo(150, 132); g.lineTo(160, 170); g.lineTo(178, 200);
  g.lineTo(150, 200); g.lineTo(134, 168); g.lineTo(120, 200); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(130, 72, 4, 0, 7); g.fill();
  g.fillStyle = '#7a5206'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.fillText('SZCZECIN', 128, 236);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export class Collectibles {
  constructor(game) {
    this.g = game;
    const W = game.world;
    // rozmieszczenie: deterministycznie po węzłach drogowych, min. 160 m od siebie
    const nodes = W.nodes.filter(n => n.adj.length >= 1 && W.surface(n.x, n.z) === 1);
    const pts = [];
    let s = 12345; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let tries = 0; tries < 6000 && pts.length < 30; tries++) {
      const n = nodes[Math.floor(rnd() * nodes.length)];
      if (!n || pts.some(q => Math.hypot(q.x - n.x, q.z - n.z) < 160)) continue;
      pts.push({ id: pts.length, x: n.x, z: n.z, y: W.groundY ? W.groundY(n.x, n.z, 99) : W.terrain.at(n.x, n.z) });
    }
    this.items = pts;
    const tex = gryfTexture();
    const coinG = new THREE.CylinderGeometry(1.1, 1.1, 0.18, 40); coinG.rotateX(Math.PI / 2);
    const faceM = new THREE.MeshStandardMaterial({ map: tex, metalness: 0.85, roughness: 0.25, emissive: 0x553300, emissiveIntensity: 0.6 });
    const rimM = new THREE.MeshStandardMaterial({ color: 0xd9a520, metalness: 1, roughness: 0.2, emissive: 0x442200 });
    const beamM = new THREE.MeshBasicMaterial({ color: 0xffd34a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    const beamG = new THREE.CylinderGeometry(0.9, 1.6, 60, 16, 1, true); beamG.translate(0, 30, 0);
    this.group = new THREE.Group();
    for (const it of pts) {
      const g = new THREE.Group();
      const coin = new THREE.Mesh(coinG, [rimM, faceM, faceM]);
      coin.position.y = 2.2; coin.castShadow = true;
      g.add(coin, new THREE.Mesh(beamG, beamM));
      g.position.set(it.x, it.y, it.z);
      it.mesh = g; it.coin = coin;
      this.group.add(g);
    }
    game.scene.add(this.group);
    this.refresh();
  }
  get got() { return this.g.save.gryfy || (this.g.save.gryfy = []); }
  refresh() { for (const it of this.items) it.mesh.visible = !this.got.includes(it.id); }
  update(dt, p) {
    this.t = (this.t || 0) + dt;
    for (const it of this.items) {
      if (!it.mesh.visible) continue;
      const d = Math.hypot(it.x - p.x, it.z - p.z);
      if (d > 400) continue;
      it.coin.rotation.y = this.t * 2.2 + it.id; it.coin.position.y = 2.2 + Math.sin(this.t * 2 + it.id) * 0.25;
      if (d < 4 && Math.abs(p.y - it.y) < 4) {
        this.got.push(it.id); it.mesh.visible = false;
        this.g.save.money += 500; this.g.audio.cash && this.g.audio.cash();
        const n = this.got.length;
        this.g.toast(n >= this.items.length ? `🏆 Wszystkie Gryfy zebrane! +500 zł` : `🦅 Złoty Gryf ${n}/${this.items.length}  +500 zł`, 2600);
        if (this.g.skills) this.g.skills.add('GRYF', 500);
        this.g.persist();
      }
    }
  }
  // najbliższy niezebrany (do minimapy)
  remaining() { return this.items.filter(it => it.mesh.visible); }
}
