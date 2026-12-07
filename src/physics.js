// Zręcznościowy model jazdy (rower/bicycle model z ograniczeniem przyczepności bocznej).
// Kierunek: heading h, przód = (sin h, cos h). Skręt w prawo zmniejsza h.
import { stats } from './cars.js';
import { CARS } from './cars.js';

const G = 9.81;

export class CarPhysics {
  constructor(car) {
    this.setCar(car);
    this.x = 0; this.z = 0; this.h = 0;
    this.vx = 0; this.vz = 0; this.yaw = 0;
    this.steer = 0; this.rpm = 900; this.gear = 1;
    this.wheelSpin = 0; this.slip = 0; this.offroad = false;
    this.impact = 0;
  }
  setCar(car) {
    this.car = car;
    this.s = stats(car);
    const spec = CARS[car.model];
    this.len = spec.len; this.wid = spec.wid; this.wb = spec.len * 0.62; this.wheelR = spec.wheelR;
  }
  get speed() { return this.vx * Math.sin(this.h) + this.vz * Math.cos(this.h); }

  place(x, z, h) {
    this.x = x; this.z = z; this.h = h; this.vx = this.vz = this.yaw = 0;
  }

  update(dt, input, world) {
    const s = this.s;
    const fx = Math.sin(this.h), fz = Math.cos(this.h);
    const rx = -fz, rz = fx; // wektor w bok
    let f = this.vx * fx + this.vz * fz;
    let lat = this.vx * rx + this.vz * rz;

    const surf = world ? world.surface(this.x, this.z) : 1;
    this.offroad = surf === 3 || surf === 0;
    const surfGrip = surf === 3 ? 0.72 : surf === 0 ? 0.9 : 1;
    const surfDrag = surf === 3 ? 1.8 : 0;

    // --- napęd / hamowanie ---
    const m = s.mass;
    let force = 0;
    const thr = input.throttle, brk = input.brake;
    const tractionMax = m * G * s.grip * surfGrip * (s.drive === 'AWD' ? 1.05 : 0.85);
    if (thr > 0) {
      if (f > -0.5) {
        const pw = s.power * 1000 * thr;
        force += Math.min(tractionMax, pw / Math.max(Math.abs(f), 4));
      } else {
        force += m * G * 0.9 * s.brake * thr; // hamowanie z jazdy do tyłu
      }
    }
    if (brk > 0) {
      if (f > 0.5) force -= m * G * 0.95 * s.brake * surfGrip * brk;
      else force -= Math.min(tractionMax * 0.5, s.power * 400 * brk / Math.max(Math.abs(f), 3)) * (f > -9 ? 1 : 0);
    }
    if (input.handbrake) force -= Math.sign(f) * m * G * 0.5;
    // opory
    force -= s.drag * f * Math.abs(f);
    force -= Math.sign(f) * m * (0.15 + surfDrag) * Math.min(1, Math.abs(f));
    const fPrev = f;
    f += force / m * dt;
    if (thr === 0 && (fPrev > 0) !== (f > 0) && Math.abs(fPrev) < 2) f = 0; // zatrzymanie

    // --- skręt ---
    const speedAbs = Math.abs(f);
    const maxSteer = 0.6 / (1 + speedAbs * speedAbs / (520 * s.handling));
    const target = input.steer * maxSteer;
    const steerRate = 3.5 * s.handling;
    this.steer += Math.max(-steerRate * dt, Math.min(steerRate * dt, target - this.steer));

    let yawTarget = -f * Math.tan(this.steer) / this.wb;
    let latMu = s.grip * surfGrip;
    if (input.handbrake && speedAbs > 5) { latMu *= 0.32; yawTarget *= 1.5; }
    // nadsterowność RWD przy gazie
    if (s.drive === 'RWD' && thr > 0.5 && speedAbs > 8 && Math.abs(this.steer) > 0.05) { latMu *= 0.88; yawTarget *= 1.12; }
    if (s.drive === 'FWD') yawTarget *= 0.94;
    const yawResp = 7 * s.handling * Math.min(1, 0.4 + latMu);
    this.yaw += (yawTarget - this.yaw) * Math.min(1, yawResp * dt);
    if (speedAbs < 0.3) this.yaw *= 0.5;

    // --- przyczepność boczna ---
    const maxLat = latMu * G * dt * 1.15;
    const corr = Math.max(-maxLat, Math.min(maxLat, lat));
    this.slip = Math.abs(lat - corr) > 0.01 ? Math.min(1, Math.abs(lat) / 8) : Math.max(0, this.slip - dt * 3);
    lat -= corr;
    lat *= Math.exp(-0.3 * dt);

    this.h += this.yaw * dt;
    const nfx = Math.sin(this.h), nfz = Math.cos(this.h);
    const nrx = -nfz, nrz = nfx;
    this.vx = f * nfx + lat * nrx;
    this.vz = f * nfz + lat * nrz;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // --- kolizje (dwa okręgi: przód i tył) ---
    this.impact = 0;
    if (world) {
      const r = this.wid * 0.5;
      for (const off of [this.len * 0.27, -this.len * 0.27, 0]) {
        const cx = this.x + nfx * off, cz = this.z + nfz * off;
        const push = world.collideCircle(cx, cz, off === 0 ? r * 1.05 : r);
        if (push) {
          this.x += push[0]; this.z += push[1];
          const l = Math.hypot(push[0], push[1]) || 1;
          const nx = push[0] / l, nz = push[1] / l;
          const vn = this.vx * nx + this.vz * nz;
          if (vn < 0) {
            this.impact = Math.max(this.impact, -vn);
            this.vx -= 1.3 * vn * nx; this.vz -= 1.3 * vn * nz;
            this.vx *= 0.9; this.vz *= 0.9;
            // obrót od uderzenia z boku
            this.yaw += (off > 0 ? 1 : off < 0 ? -1 : 0) * (nx * nrx + nz * nrz) * vn * 0.04;
          }
        }
      }
    }

    // --- obroty silnika (fikcyjna skrzynia 6-biegowa) ---
    const v = Math.abs(this.speed);
    const top = s.vmax;
    const gears = [0, 0.22, 0.38, 0.54, 0.7, 0.85, 1.02];
    let g = 1;
    while (g < 6 && v > gears[g] * top * 0.97) g++;
    this.gear = f < -0.5 ? -1 : g;
    const lo = g === 1 ? 0 : gears[g - 1] * top, hi = gears[g] * top;
    const t = Math.max(0, Math.min(1, (v - lo * 0.6) / (hi - lo * 0.6 + 0.01)));
    const targetRpm = 900 + t * 6000 + (thr > 0 && v < 2 ? 1800 : 0);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 8);
    this.wheelSpin += f * dt / this.wheelR;
  }
}
