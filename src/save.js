import { newCar } from './cars.js';

const KEY = 'szczecin-garage-save-v1';

export function defaultSave() {
  return { money: 2500, cars: [newCar('polonez', 'c1')], current: 'c1', nextId: 2, best: {}, wins: 0, races: 0 };
}

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.cars) && s.cars.length) {
      // uzupełnij brakujące pola ze starszych wersji
      for (const c of s.cars) {
        const d = newCar(c.model, c.id);
        for (const k of Object.keys(d)) if (c[k] === undefined) c[k] = d[k];
        for (const k of Object.keys(d.tuning)) if (c.tuning[k] === undefined) c.tuning[k] = 0;
      }
      return s;
    }
  } catch (e) { /* uszkodzony zapis */ }
  return defaultSave();
}

export function writeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* brak miejsca */ }
}

export function resetSave() {
  localStorage.removeItem(KEY);
  return defaultSave();
}
