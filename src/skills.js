// Łańcuch umiejętności (jak w Forza Horizon): drift, mijanki o włos, prędkość, demolka.
// Punkty mnożą się, a po 3 s bez nowej akcji łańcuch jest "bankowany" na złotówki.
// Stłuczka zrywa łańcuch. Akcje ładują też nitro (Shift).
const $ = id => document.getElementById(id);

export class Skills {
  constructor(game) {
    this.g = game;
    this.reset();
    this.nitro = 1; // 0..1
    this.el = $('skill');
  }
  reset() { this.chain = 0; this.mult = 1; this.idle = 0; this.cur = null; this.curPts = 0; this.near = new Set(); this.speedT = 0; this.driftT = 0; this.render(); }

  add(name, pts) {
    if (this.g.race) pts *= 0.5;
    if (this.cur !== name) { this.cur = name; this.curPts = 0; this.mult = Math.min(10, this.mult + 0.5); }
    this.curPts += pts; this.chain += pts * this.mult; this.idle = 0;
    this.nitro = Math.min(1, this.nitro + pts / 2500);
    this.render();
  }
  crash() {
    if (this.chain > 200) this.g.toast(`💥 Łańcuch przerwany! Stracone ${Math.round(this.chain)} pkt`, 1800);
    this.reset();
  }
  bank() {
    if (this.chain >= 100) {
      const zl = Math.round(this.chain / 25);
      this.g.save.money += zl; this.g.audio.cash && this.g.audio.cash(); this.g.ui && this.g.ui.updateMoney && this.g.ui.updateMoney();
      this.g.save.bestChain = Math.max(this.g.save.bestChain || 0, Math.round(this.chain));
      this.g.toast(`✅ Łańcuch ${Math.round(this.chain)} pkt (x${this.mult.toFixed(1)}) → +${zl} zł`, 2200);
      this.g._saveT = 1;
    }
    this.reset();
  }

  update(dt, p, inp) {
    const spd = Math.abs(p.u), kmh = spd * 3.6;
    // drift: duży kąt znoszenia przy prędkości
    const beta = Math.abs(Math.atan2(p.v, Math.max(1, Math.abs(p.u))));
    if (kmh > 30 && beta > 0.2) { this.driftT += dt; if (this.driftT > 0.25) this.add('DRIFT', dt * (60 + beta * 300) * (kmh / 60)); } else this.driftT = 0;
    // prędkość
    if (kmh > 110) { this.speedT += dt; if (this.speedT > 1) this.add('PRĘDKOŚĆ', dt * (kmh - 100) * 1.2); } else this.speedT = 0;
    // mijanki o włos z ruchem ulicznym
    if (kmh > 45) for (const c of this.g.traffic.cars) {
      if (c.state === 'off') continue;
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < 3.2 && d > 1.6 && !this.near.has(c)) { this.near.add(c); this.add('MIJANKA O WŁOS', 150 + kmh * 2); }
      else if (d > 10) this.near.delete(c);
    }
    // nitro
    this.boost = !!(inp.nitro && this.nitro > 0.02 && p.u > 1);
    if (this.boost) this.nitro = Math.max(0, this.nitro - dt * 0.22);
    else this.nitro = Math.min(1, this.nitro + dt * 0.015);
    // bankowanie
    if (this.chain > 0) { this.idle += dt; if (this.idle > 3) this.bank(); }
    this.renderNitro();
  }
  demolish(type) { this.add('DEMOLKA', type === 'tree' ? 220 : 160); }

  render() {
    if (!this.el) return;
    if (this.chain <= 0) { this.el.classList.remove('show'); return; }
    this.el.classList.add('show');
    this.el.innerHTML = `<div class="sk">${this.cur || ''} <b>+${Math.round(this.curPts)}</b></div><div class="ch">${Math.round(this.chain)} <span>x${this.mult.toFixed(1)}</span></div><div class="bar"><i style="width:${Math.max(0, 100 - this.idle / 3 * 100)}%"></i></div>`;
  }
  renderNitro() {
    const n = $('nitro');
    if (!n) return;
    n.firstElementChild.style.width = (this.nitro * 100).toFixed(1) + '%';
    n.classList.toggle('on', !!this.boost);
    if (this.chain > 0) { const b = this.el.querySelector('.bar i'); if (b) b.style.width = Math.max(0, 100 - this.idle / 3 * 100) + '%'; }
  }
}
