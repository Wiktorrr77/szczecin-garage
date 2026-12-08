// Katalog aut, części i obliczanie osiągów.
// Modele 3D aut: Sketchfab (CC BY), autorzy w models/credits.json i w grze (O grze).

export const CARS = {
  polonez: {
    name: 'FSO Polonez Atu', short: 'Polonez', year: 1996, price: 3500,
    body: 'liftback', len: 4.32, wid: 1.72, hgt: 1.38, wheelR: 0.31,
    power: 64, mass: 1150, grip: 0.92, drive: 'RWD', color: '#b8a77a',
    desc: 'Legenda polskich dróg. Tani, ciężki w prowadzeniu, ale z charakterem.',
  },
  golf: {
    name: 'Volkswagen Golf GTI', short: 'Golf GTI', year: 2005, price: 14000,
    body: 'hatch', len: 4.22, wid: 1.76, hgt: 1.46, wheelR: 0.32,
    power: 147, mass: 1330, grip: 1.0, drive: 'FWD', color: '#c8102e',
    desc: 'Hot hatch do miasta. Zwinny i przewidywalny, idealny na ciasne uliczki.',
  },
  e46: {
    name: 'BMW M3 Coupe (E46)', short: 'BMW E46', year: 2003, price: 22000,
    body: 'coupe', len: 4.49, wid: 1.76, hgt: 1.37, wheelR: 0.33,
    power: 170, mass: 1430, grip: 1.02, drive: 'RWD', color: '#1d3f7a',
    desc: 'Tylny napęd i rzędowa szóstka. Lubi wchodzić bokiem w zakręty.',
  },
  impreza: {
    name: 'Subaru Impreza WRX STI', short: 'Impreza STI', year: 2006, price: 34000,
    body: 'sedan', len: 4.42, wid: 1.74, hgt: 1.43, wheelR: 0.33,
    power: 195, mass: 1420, grip: 1.12, drive: 'AWD', color: '#1f4fbf', scoop: true, defaultSpoiler: 'wing',
    desc: 'Rajdowe DNA i napęd na cztery koła. Trzyma się drogi jak przyklejone.',
  },
  mustang: {
    name: 'Ford Mustang GT', short: 'Mustang GT', year: 2005, price: 46000,
    body: 'muscle', len: 4.77, wid: 1.88, hgt: 1.39, wheelR: 0.34,
    power: 224, mass: 1590, grip: 0.98, drive: 'RWD', color: '#f2a20c',
    desc: 'Amerykańskie V8. Brutalna moc na prostych, trzeba uważać w zakrętach.',
  },
};

export const PAINTS = [
  '#c8102e', '#e8e8e8', '#111111', '#1f4fbf', '#1d3f7a', '#f2a20c', '#2e8b3e', '#7a1fa2',
  '#ff6fb5', '#9aa3ad', '#b8a77a', '#00b4c8', '#f5e13a', '#5a3a22', '#ff5a1f', '#0d5c3a',
];
export const FINISHES = [
  { id: 'gloss', name: 'Połysk', price: 0 },
  { id: 'metal', name: 'Metalik', price: 400 },
  { id: 'matte', name: 'Mat', price: 600 },
  { id: 'chrome', name: 'Chrom', price: 2500 },
];
export const RIMS = [
  { id: 'steel', name: 'Fabryczne', price: 0 },
  { id: 'five', name: '5 ramion', price: 600 },
  { id: 'multi', name: 'Wieloramienne', price: 900 },
  { id: 'dish', name: 'Deep dish', price: 1200 },
  { id: 'turbine', name: 'Turbina', price: 1500 },
];
export const SPOILERS = [
  { id: 'none', name: 'Brak', price: 0 },
  { id: 'lip', name: 'Lotka', price: 300 },
  { id: 'wing', name: 'Skrzydło', price: 900 },
  { id: 'gt', name: 'Skrzydło GT', price: 2000 },
];
export const DECALS = [
  { id: 'none', name: 'Brak', price: 0 },
  { id: 'stripes', name: 'Pasy wyścigowe', price: 400 },
  { id: 'number', name: 'Numer startowy', price: 250 },
  { id: 'flames', name: 'Płomienie', price: 700 },
  { id: 'pl', name: 'Biało-czerwone', price: 350 },
  { id: 'checker', name: 'Szachownica', price: 500 },
  { id: 'text', name: 'Własny napis', price: 300 },
];
export const NEONS = [
  { id: 'none', name: 'Brak', price: 0, color: null },
  { id: 'blue', name: 'Niebieski', price: 800, color: '#2f7bff' },
  { id: 'pink', name: 'Różowy', price: 800, color: '#ff2fb4' },
  { id: 'green', name: 'Zielony', price: 800, color: '#2fff7b' },
  { id: 'red', name: 'Czerwony', price: 800, color: '#ff3030' },
];

// Tuning: poziomy 0..3. cena = base * mnożnik auta * (poziom)
export const TUNING = {
  engine: { name: 'Silnik', levels: ['Seria', 'Stage 1', 'Stage 2', 'Stage 3 + turbo'], base: 1200, desc: 'Więcej mocy i prędkości maksymalnej.' },
  tires: { name: 'Opony', levels: ['Uliczne', 'Sportowe', 'Semi-slick', 'Slick'], base: 700, desc: 'Lepsza przyczepność w zakrętach.' },
  susp: { name: 'Zawieszenie', levels: ['Seria', 'Sportowe', 'Gwintowane', 'Wyczynowe'], base: 800, desc: 'Szybsza reakcja na skręt, auto niżej.' },
  brakes: { name: 'Hamulce', levels: ['Seria', 'Sportowe', 'Wyczynowe', 'Ceramiczne'], base: 500, desc: 'Krótsza droga hamowania.' },
  weight: { name: 'Odchudzanie', levels: ['Brak', 'Lekkie fotele', 'Karbon', 'Klatka + karbon'], base: 900, desc: 'Mniejsza masa: lepsze przyspieszenie.' },
};

export function tuningPrice(model, key, level) {
  const f = 0.6 + CARS[model].price / 40000;
  return Math.round(TUNING[key].base * f * level / 50) * 50;
}

export function newCar(model, id) {
  const c = CARS[model];
  return {
    id, model, name: c.short,
    paint: c.color, finish: 'gloss', rim: 'steel', rimColor: '#c0c4c8',
    spoiler: c.defaultSpoiler || 'none', tint: 0.25, decal: 'none', decalColor: '#ffffff',
    decalText: 'SZCZECIN', number: Math.floor(Math.random() * 98) + 1,
    neon: 'none', drop: 0,
    tuning: { engine: 0, tires: 0, susp: 0, brakes: 0, weight: 0 },
    damage: { front: 0, rear: 0, left: 0, right: 0 }, dents: [],
    unlocked: ['finish:gloss', 'rim:steel', 'spoiler:none', 'decal:none', 'neon:none', 'spoiler:' + (c.defaultSpoiler || 'none')],
  };
}

// Osiągi wynikowe dla fizyki i paneli statystyk
export function stats(car) {
  const c = CARS[car.model], t = car.tuning;
  const power = c.power * (1 + [0, 0.15, 0.3, 0.5][t.engine]);
  const mass = c.mass * (1 - [0, 0.05, 0.1, 0.15][t.weight]);
  const spoilerGrip = { none: 0, lip: 0.01, wing: 0.03, gt: 0.05 }[car.spoiler] || 0;
  const grip = c.grip * (1 + [0, 0.07, 0.14, 0.2][t.tires]) + spoilerGrip;
  const handling = 1 + [0, 0.12, 0.24, 0.35][t.susp];
  const brake = 1 + [0, 0.15, 0.3, 0.45][t.brakes];
  const drag = 0.62 + ({ none: 0, lip: 0.01, wing: 0.03, gt: 0.06 }[car.spoiler] || 0);
  const vmax = Math.pow(power * 1000 / drag, 1 / 3); // m/s
  return { power, mass, grip, handling, brake, drag, vmax, drive: c.drive, pw: power / mass };
}

// wskaźniki 0..100 do pasków w garażu
export function ratings(car) {
  const s = stats(car);
  return {
    'Prędkość': Math.min(100, (s.vmax * 3.6 - 120) / 1.6),
    'Przyspieszenie': Math.min(100, s.pw * 1000 / 2.2),
    'Prowadzenie': Math.min(100, (s.grip * s.handling - 0.8) * 110),
    'Hamowanie': Math.min(100, s.brake * 55 * s.grip),
  };
}

// Wpływ uszkodzeń na jazdę
export function damageEffects(car) {
  const d = car.damage || { front: 0, rear: 0, left: 0, right: 0 };
  const wrecked = d.front >= 100 || d.rear >= 100 || d.left >= 100 || d.right >= 100;
  let power = 1 - 0.55 * d.front / 100 - 0.15 * d.rear / 100;
  if (wrecked) power = Math.min(power, 0.3);
  return {
    power: Math.max(0.2, power),
    grip: 1 - 0.14 * (d.left + d.right) / 200,
    pull: (d.left - d.right) / 100, // auto ściąga na stronę uszkodzonego zawieszenia
    // dym dopiero gdy zostało 25% żywotności auta (stan w HUD = 100 - total)
    smoke: (d.front + d.rear + d.left + d.right) / 4 >= 75 ? 0.15 + 0.85 * Math.min(1, ((d.front + d.rear + d.left + d.right) / 4 - 75) / 25) : 0,
    wrecked,
    total: (d.front + d.rear + d.left + d.right) / 4,
  };
}

export function repairPrice(car) {
  const d = car.damage || {};
  const sum = (d.front || 0) + (d.rear || 0) + (d.left || 0) + (d.right || 0);
  return Math.round(sum * (3 + CARS[car.model].price / 8000) / 10) * 10;
}
