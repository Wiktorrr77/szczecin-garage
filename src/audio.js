// Dźwięki generowane w WebAudio (bez plików audio)
export class Audio {
  constructor() { this.ctx = null; this.muted = localStorage.getItem('sg-muted') === '1'; }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    // silnik: dwa oscylatory + filtr
    this.engGain = ctx.createGain(); this.engGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 900; this.filter.Q.value = 3;
    this.o1 = ctx.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = ctx.createOscillator(); this.o2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.35;
    this.o1.connect(this.filter); this.o2.connect(g2); g2.connect(this.filter);
    this.filter.connect(this.engGain); this.engGain.connect(this.master);
    this.o1.start(); this.o2.start();
    // pisk opon: szum przez filtr pasmowy
    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 6;
    this.skidGain = ctx.createGain(); this.skidGain.gain.value = 0;
    n.connect(bp); bp.connect(this.skidGain); this.skidGain.connect(this.master); n.start();
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); }
  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('sg-muted', this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
  engine(rpm, throttle, on, skid) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 28 + rpm / 60 * 0.9;
    this.o1.frequency.setTargetAtTime(f, t, 0.03);
    this.o2.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    this.filter.frequency.setTargetAtTime(500 + throttle * 1400 + rpm / 8, t, 0.05);
    this.engGain.gain.setTargetAtTime(on ? 0.12 + throttle * 0.12 : 0, t, 0.05);
    this.skidGain.gain.setTargetAtTime(on ? skid * 0.12 : 0, t, 0.05);
  }
  beep(freq = 880, dur = 0.12) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = freq; o.type = 'triangle';
    g.gain.setValueAtTime(0.25, this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(this.ctx.currentTime + dur);
  }
  crash(strength) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.min(0.6, strength * 0.05), this.ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.35);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(this.ctx.currentTime + 0.4);
  }
  cash() { this.beep(1046, 0.1); setTimeout(() => this.beep(1568, 0.18), 90); }
}
