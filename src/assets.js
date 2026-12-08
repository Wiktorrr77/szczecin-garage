// Zdjęciowe tekstury (CC0: Poly Haven, ambientCG) wczytywane przed budową miasta.
import * as THREE from 'three';

export const IMG = {};
const LIST = ['asphalt', 'asphalt_n', 'asphalt_cracks', 'sidewalk', 'sidewalk_n',
  'grass', 'grass_n', 'bark', 'bark_n', 'plaster', 'plaster_n', 'brick', 'brick_n', 'roof', 'leaves0.png', 'sky'];

export async function preloadAssets(onProgress) {
  let done = 0;
  await Promise.all(LIST.map(f => new Promise(res => {
    const name = f.replace(/\.png$/, '');
    const im = new Image();
    im.onload = () => { IMG[name] = im; onProgress && onProgress(++done / LIST.length); res(); };
    im.onerror = () => { console.warn('brak tekstury', f); onProgress && onProgress(++done / LIST.length); res(); };
    im.src = `tex/${f.endsWith('.png') ? f : f + '.jpg'}`;
  })));
}

const cache = new Map();
// tekstura ze zdjęcia; normalne (…_n) bez przestrzeni sRGB
export function tex(name, { repeat = true } = {}) {
  if (!IMG[name]) return null;
  if (cache.has(name)) return cache.get(name);
  const t = new THREE.Texture(IMG[name]);
  t.needsUpdate = true;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.colorSpace = name.endsWith('_n') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  cache.set(name, t);
  return t;
}
