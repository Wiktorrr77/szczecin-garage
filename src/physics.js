// Model jazdy: dynamiczny model "rowerowy" z oponami (kąty znoszenia, krzywa przyczepności
// w stylu Pacejki), przenoszeniem masy przy hamowaniu/przyspieszaniu, elipsą tarcia,
// napędem FWD/RWD/AWD i ręcznym. Przy małych prędkościach płynne przejście na model kinematyczny.
// Układ: heading h, przód = (sin h, cos h), lewo = (cos h, -sin h). Prędkość kątowa r > 0 = skręt w lewo.
import { stats, CARS } from './cars.js';

const G = 9.81;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class CarPhysics {
  constructor(car) {
    this.setCar(car);
    this.x = 0; this.z = 0; this.h = 0; this.y = 0;
    this.u = 0; this.v = 0; this.r = 0; // prędkość wzdłużna, boczna (w lewo), kątowa
    this.vx = 0; this.vz = 0;
    this.steer = 0; this.rpm = 900; this.gear = 1;
    this.wheelSpin = 0; this.slip = 0; this.offroad = false;
    this.impact = 0; this.ax = 0; this.ay = 0;
    this.pitch = 0; this.pitchV = 0; this.roll = 0; this.rollV = 0;
    this.slopePitch = 0; this.slopeRoll = 0;
    this.onImpact = null; // callback(offset, side, normalX, normalZ, speed)
  }
  setCar(car) {
    this.car = car;
    this.s = stats(car);
    const spec = CARS[car.model];
    this.len = spec.len; this.wid = spec.wid; this.wheelR = spec.wheelR;
    this.L = spec.wb || spec.len * 0.62;
    // rozkład masy: przednionapędowe cięższe z przodu
    const front = spec.drive === 'FWD' ? 0.6 : spec.drive === 'AWD' ? 0.56 : 0.52;
    this.a = this.L * (1 - front); this.b = this.L * front; // odległość środka masy od osi przód/tył
    this.Iz = this.s.mass * this.a * this.b * 1.15;
    this.cgH = 0.5 - (car.tuning ? car.tuning.susp * 0.03 : 0);
  }
  get speed() { return this.u; }

  place(x, z, h, y) {
    if (y !== undefined) this.y = y; else this.snapY = true;
    this.x = x; this.z = z; this.h = h; this.u = this.v = this.r = 0; this.vx = this.vz = 0;
    this.steer = 0; this.ax = this.ay = 0;
  }

  syncWorldVel() {
    const fx = Math.sin(this.h), fz = Math.cos(this.h), lx = Math.cos(this.h), lz = -Math.sin(this.h);
    this.vx = this.u * fx + this.v * lx;
    this.vz = this.u * fz + this.v * lz;
  }
  syncLocalVel() {
    const fx = Math.sin(this.h), fz = Math.cos(this.h), lx = Math.cos(this.h), lz = -Math.sin(this.h);
    this.u = this.vx * fx + this.vz * fz;
    this.v = this.vx * lx + this.vz * lz;
  }

  // impuls w punkcie (px,pz względem środka auta, w świecie), wzdłuż normalnej n; zwraca prędkość uderzenia
  applyImpulse(px, pz, nx, nz, restitution = 0.25, otherInvMass = 0, ovx = 0, ovz = 0) {
    const m = this.s.mass;
    this.lastJ = 0;
    // prędkość punktu (względna): v + r * rot(p) - v_other, rot(x,z) = (z, -x)
    const vpx = this.vx + this.r * pz - ovx, vpz = this.vz - this.r * px - ovz;
    const vn = vpx * nx + vpz * nz;
    if (vn >= 0) return 0;
    const k = pz * nx - px * nz; // rot(p)·n
    const j = -(1 + restitution) * vn / (1 / m + k * k / this.Iz + otherInvMass);
    this.lastJ = j;
    this.vx += j * nx / m; this.vz += j * nz / m;
    this.r += j * k / this.Iz;
    // tarcie styczne
    const tx = -nz, tz = nx;
    const vt = vpx * tx + vpz * tz;
    const jt = clamp(-vt / (1 / m + 1 / this.Iz), -j * 0.5, j * 0.5);
    this.vx += jt * tx / m; this.vz += jt * tz / m;
    this.syncLocalVel();
    return -vn;
  }

  update(dt, input, world) {
    const s = this.s, m = s.mass, dmg = this.dmg || { power: 1, grip: 1, pull: 0 };
    const surf = world ? world.surface(this.x, this.z) : 1;
    this.surf = surf;
    this.offroad = surf === 3 || surf === 0;
    const surfMu = surf === 3 ? 0.7 : surf === 5 ? 0.95 : surf === 0 ? 0.9 : 1;
    const surfDrag = surf === 3 ? 1.6 : 0;
    const mu = s.grip * surfMu * dmg.grip;

    // --- kierownica ---
    const spd = Math.abs(this.u);
    // maks. kąt skrętu: pełny przy małej prędkości, przy dużej taki, by nie przekroczyć przyczepności (~1.2 g)
    const maxSteer = Math.min(0.6, Math.atan(1.25 * mu * G * this.L * (0.9 + 0.1 * s.handling) / Math.max(1, spd * spd)) + 0.02);
    const target = clamp(input.steer, -1, 1) * maxSteer;
    const steerRate = (2.6 + 2.0 * s.handling) * (Math.abs(target) < Math.abs(this.steer) ? 2.2 : 1) * (1.4 - 0.6 * clamp(spd / 30, 0, 1)); // kierownica wolniejsza przy dużej prędkości, szybko wraca
    this.steer += clamp(target - this.steer, -steerRate * dt, steerRate * dt);
    const delta = -this.steer + dmg.pull * 0.04; // + w lewo

    // --- siły wzdłużne ---
    const thr = input.throttle, brk = input.brake;
    let Fdrive = 0, Fbrake = 0;
    if (thr > 0) {
      if (this.u > -0.5) Fdrive = Math.min(m * G * 1.2, s.power * 1000 * dmg.power * thr * (input.boost || 1) / Math.max(spd, 4)) * (input.boost ? 1.25 : 1);
      else Fbrake += m * G * 0.9 * s.brake * thr;
    }
    if (brk > 0) {
      if (this.u > 0.5) Fbrake += m * G * 1.0 * s.brake * brk;
      else if (this.u > -7) Fdrive -= Math.min(m * G * 0.6, s.power * 450 * dmg.power * brk / Math.max(spd, 3));
    }
    const Fdrag = s.drag * this.u * Math.abs(this.u) + Math.sign(this.u) * m * (0.12 + surfDrag) * Math.min(1, spd);

    // obciążenia osi z przenoszeniem masy
    const Fzf = Math.max(0.1, m * G * this.b / this.L - m * this.ax * this.cgH / this.L);
    const Fzr = Math.max(0.1, m * G * this.a / this.L + m * this.ax * this.cgH / this.L);
    const driveF = s.drive === 'FWD' ? 1 : s.drive === 'RWD' ? 0 : 0.4;
    // hamulce 65/35, ręczny tylko tył
    const sgn = Math.sign(this.u) || 1;
    let Fxf = Fdrive * driveF - Fbrake * 0.65 * sgn;
    let Fxr = Fdrive * (1 - driveF) - Fbrake * 0.35 * sgn;
    let muR = mu, muF = mu;
    if (input.handbrake) { Fxr -= sgn * Math.min(Fzr * mu * 0.8, m * G * 0.6); muR *= 0.55; }
    // elipsa tarcia
    const maxF = Fzf * muF, maxR = Fzr * muR;
    const wheelspinR = Math.abs(Fxr) > maxR, wheelspinF = Math.abs(Fxf) > maxF;
    Fxf = clamp(Fxf, -maxF, maxF); Fxr = clamp(Fxr, -maxR, maxR);
    const latF = Math.sqrt(Math.max(0, maxF * maxF - Fxf * Fxf)) * (wheelspinF ? 0.7 : 1);
    const latR = Math.sqrt(Math.max(0, maxR * maxR - Fxr * Fxr)) * (wheelspinR ? 0.6 : 1);

    // --- kąty znoszenia i siły boczne ---
    const B = 9 * (0.8 + 0.2 * s.handling), C = 1.5;
    const uAbs = Math.max(spd, 0.5);
    const af = delta * sgn - Math.atan2(this.v + this.a * this.r, uAbs);
    const ar = -Math.atan2(this.v - this.b * this.r, uAbs);
    const GRIP = input.handbrake ? 1 : 1.35; // docisk/arcade: auto trzyma się drogi
    const Fyf = latF * GRIP * Math.sin(C * Math.atan(B * af));
    const Fyr = latR * GRIP * Math.sin(C * Math.atan(B * ar));

    // --- równania ruchu ---
    const cd = Math.cos(delta), sd = Math.sin(delta);
    let du = (Fxf * cd - Fyf * sd + Fxr - Fdrag) / m + this.v * this.r;
    let dv = (Fyf * cd + Fxf * sd + Fyr) / m - this.u * this.r;
    let dr = (this.a * (Fyf * cd + Fxf * sd) - this.b * Fyr) / this.Iz;

    // model kinematyczny przy małej prędkości (stabilność, parkowanie)
    const blend = this.u < -0.5 ? 0 : clamp((spd - 2) / 3, 0, 1);
    const uPrev = this.u;
    this.u += du * dt;
    if (thr === 0 && brk === 0 && Math.sign(uPrev) !== Math.sign(this.u) && Math.abs(uPrev) < 1) this.u = 0;
    if (brk > 0 && uPrev > 0 && this.u < 0 && thr === 0) this.u = 0; // hamowanie do zera, potem dopiero wsteczny
    const vDyn = this.v + dv * dt, rDyn = this.r + dr * dt;
    const rKin = this.u * Math.tan(delta) / this.L;
    this.r = blend * rDyn + (1 - blend) * rKin;
    // tylna oś toczy się bez poślizgu: prędkość boczna środka masy = b * r (tył jedzie po śladzie, nie wychyla się na zewnątrz)
    this.v = blend * vDyn + (1 - blend) * this.b * this.r;
    // drobne tłumienie + asystent stabilności (bez ręcznego): ogranicza obrót ponad to, co wynika ze skrętu
    this.r *= 1 - 0.6 * dt;
    if (!input.handbrake && blend > 0) {
      // asystent przyczepności: obrót dąży do toru wynikającego ze skrętu (ograniczonego przyczepnością), poślizg boczny gaśnie
      const rCap = mu * G * 1.25 / Math.max(2, spd);
      const rT = clamp(rKin, -rCap, rCap);
      this.r += (rT - this.r) * Math.min(1, dt * 6);
      this.v += (this.b * this.r - this.v) * Math.min(1, dt * 10); // tylne koła trzymają się drogi
    }
    this.ax = du; this.ay = dv + this.u * this.r;

    this.h += this.r * dt;
    this.syncWorldVel();
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    // poślizg (do dźwięku i śladów)
    const slipAng = Math.abs(ar) + Math.abs(af) * 0.5;
    this.slip = spd > 4 ? clamp((slipAng - 0.08) * 4 + (wheelspinR || wheelspinF ? 0.5 : 0) + (input.handbrake ? 0.4 : 0), 0, 1) : 0;

    // --- zawieszenie (sprężyna-tłumik) do przechyłów nadwozia ---
    const k = 60 * (1 + 0.5 * (this.car.tuning ? this.car.tuning.susp : 0)), c = 9;
    this.pitchV += (-this.ax * 0.006 - this.pitch * k - this.pitchV * c) * dt;
    this.pitch += this.pitchV * dt;
    this.rollV += (-this.ay * 0.007 - this.roll * k - this.rollV * c) * dt;
    this.roll += this.rollV * dt;

    // wysokość (krawężnik/chodnik)
    // wysokość: teren / pomost mostu (+ krawężnik/chodnik) i nachylenie
    if (world && world.groundY) {
      if (this.snapY) { this.y = world.groundY(this.x, this.z); this.snapY = false; }
      const fx = Math.sin(this.h), fz = Math.cos(this.h), lx = Math.cos(this.h), lz = -Math.sin(this.h);
      const hl = this.len * 0.4, hw = this.wid * 0.4;
      const g0 = world.groundY(this.x, this.z, this.y);
      const gf = world.groundY(this.x + fx * hl, this.z + fz * hl, this.y), gb = world.groundY(this.x - fx * hl, this.z - fz * hl, this.y);
      const gl = world.groundY(this.x + lx * hw, this.z + lz * hw, this.y), gr = world.groundY(this.x - lx * hw, this.z - lz * hw, this.y);
      const slope = clamp((gf - gb) / (2 * hl), -0.35, 0.35);
      this.slopePitch += (Math.atan(slope) - this.slopePitch) * Math.min(1, dt * 10);
      this.slopeRoll += (Math.atan(clamp((gl - gr) / (2 * hw), -0.3, 0.3)) - this.slopeRoll) * Math.min(1, dt * 10);
      // grawitacja na pochyłości
      if (!(Math.abs(this.u) < 0.4 && !input.throttle)) this.u -= G * Math.sin(Math.atan(slope)) * dt; // postój: hamulec trzyma auto
      this.syncWorldVel();
      const ty = Math.max(g0, (gf + gb) / 2) + (surf === 5 && g0 - world.terrain.at(this.x, this.z) < 0.5 ? 0.13 : 0);
      const k = ty > this.y ? 25 : 12;
      this.y += (ty - this.y) * Math.min(1, dt * k);
    } else {
      const ty = surf === 5 ? 0.13 : 0;
      this.y += (ty - this.y) * Math.min(1, dt * 18);
    }

    // --- kolizje ze ścianami (trzy okręgi) ---
    this.impact = 0;
    if (world) {
      const fx = Math.sin(this.h), fz = Math.cos(this.h);
      const rad = this.wid * 0.5;
      for (const off of [this.len * 0.3, -this.len * 0.3, 0]) {
        const cx = this.x + fx * off, cz = this.z + fz * off;
        const push = world.collideCircle(cx, cz, off === 0 ? rad * 1.05 : rad);
        if (push) {
          this.x += push[0]; this.z += push[1];
          const l = Math.hypot(push[0], push[1]) || 1;
          const nx = push[0] / l, nz = push[1] / l;
          // punkt styku: krawędź okręgu
          const px = fx * off - nx * rad, pz = fz * off - nz * rad;
          const hit = this.applyImpulse(px, pz, nx, nz, 0.2);
          if (hit > 0.5) {
            this.impact = Math.max(this.impact, hit);
            if (this.onImpact) this.onImpact(px, pz, nx, nz, hit);
          }
        }
      }
    }

    // --- obroty silnika (fikcyjna skrzynia 6-biegowa) ---
    const vabs = Math.abs(this.u);
    const top = s.vmax;
    const gears = [0, 0.22, 0.38, 0.54, 0.7, 0.85, 1.02];
    let g = 1;
    while (g < 6 && vabs > gears[g] * top * 0.97) g++;
    this.gear = this.u < -0.5 ? -1 : g;
    const lo = g === 1 ? 0 : gears[g - 1] * top, hi = gears[g] * top;
    const t = clamp((vabs - lo * 0.6) / (hi - lo * 0.6 + 0.01), 0, 1);
    const targetRpm = 900 + t * 6000 + (thr > 0 && (vabs < 2 || wheelspinR || wheelspinF) ? 1800 : 0);
    this.rpm += (targetRpm - this.rpm) * Math.min(1, dt * 8);
    this.wheelSpin += (this.u + (wheelspinR && thr ? 6 : 0)) * dt / this.wheelR;
  }
}
