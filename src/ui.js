import { CARS, PAINTS, FINISHES, RIMS, SPOILERS, DECALS, NEONS, TUNING, tuningPrice, ratings, stats, newCar, damageEffects, repairPrice } from './cars.js';
import { RACES } from './race.js';
import { fmtTime } from './main.js';
import { resetSave } from './save.js';

const $ = id => document.getElementById(id);
const zl = n => n.toLocaleString('pl-PL') + ' zł';
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function initUI(game) {
  let tab = 'cars';
  let dealerSel = 'golf';

  document.body.addEventListener('click', e => {
    const b = e.target.closest('[data-go]');
    if (b) { game.audio.init(); game.go(b.dataset.go); }
  });
  $('pResume').onclick = () => game.togglePause();
  $('pQuit').onclick = () => { game.togglePause(); game.go('menu'); };
  $('pRestart').onclick = () => { game.togglePause(); game.go('race', game.raceDef); };
  $('pMute').onclick = () => { const m = game.audio.toggleMute(); $('pMute').textContent = m ? '🔇 Dźwięk: wył.' : '🔊 Dźwięk: wł.'; };
  $('resAgain').onclick = () => { $('results').classList.remove('show'); game.go('race', game.raceDef); };
  $('resMenu').onclick = () => { $('results').classList.remove('show'); game.go('races'); };

  function updateMoney(flash) {
    $('money').textContent = zl(game.save.money);
    if (flash) { $('money').classList.remove('flash'); void $('money').offsetWidth; $('money').classList.add('flash'); }
  }

  function statsHTML(car) {
    const r = ratings(car), s = stats(car), spec = CARS[car.model];
    return Object.entries(r).map(([k, v]) => `<div class="stat"><span>${k}</span><div class="sb"><div style="width:${Math.max(4, v)}%"></div></div></div>`).join('') +
      `<div class="specs">${spec.name} · ${Math.round(s.power * 1.36)} KM · ${Math.round(s.mass)} kg · ${spec.drive} · v-max ~${Math.round(s.vmax * 3.6)} km/h</div>`;
  }

  // zakup lub wybór opcji kosmetycznej
  // podgląd: niekupiona część najpierw pokazuje się na aucie, zakup dopiero po potwierdzeniu
  let pending = null;
  const FOCUS = { rim: [1.55, 0.12, 6], rimColor: [1.55, 0.12, 6], spoiler: [2.6, 0.35, 8], decal: [1.3, 0.2, 8.5], neon: [0.9, 0.08, 9], finish: [0.7, 0.3, 9], tune: [1.2, 0.15, 8] };
  function focus(kind) {
    const f = FOCUS[kind];
    if (!f) return;
    game.orbit.auto = false;
    game.orbit.ta = f[0]; game.orbit.te = f[1]; game.orbit.td = f[2];
  }
  function previewCar(mod) {
    const tmp = JSON.parse(JSON.stringify(game.car));
    mod(tmp);
    game.showCar(tmp);
  }
  function cancelPreview() { if (pending) { pending = null; game.showCar(game.car); } }
  function choose(kind, id, price, apply) {
    const car = game.car;
    const key = kind + ':' + id;
    focus(kind);
    if (!car.unlocked.includes(key) && price > 0) {
      pending = { kind, id, price, apply, name: id };
      previewCar(apply);
      renderGarage();
      return;
    }
    pending = null;
    apply(car);
    changed();
  }
  function buyPending() {
    const p = pending; if (!p) return;
    const car = game.car;
    if (game.save.money < p.price) { flashMsg('Za mało pieniędzy! Wygraj kilka wyścigów.'); return; }
    game.save.money -= p.price;
    car.unlocked.push(p.kind + ':' + p.id);
    game.audio.cash(); updateMoney(true);
    pending = null;
    p.apply(car);
    changed();
  }
  function changed() { game.persist(); game.showCar(game.car); renderGarage(); }
  function flashMsg(m) {
    const el = $('gStats');
    const old = el.innerHTML;
    el.innerHTML = `<div style="color:#ff7a7a;font-weight:700">${m}</div>`;
    setTimeout(() => renderGarageStats(), 1600);
    void old;
  }

  function optList(kind, items, current, apply) {
    const car = game.car;
    return `<div class="opts">` + items.map(it => {
      const owned = car.unlocked.includes(kind + ':' + it.id) || it.price === 0;
      const pv = pending && pending.kind === kind && pending.id === it.id;
      return `<button class="opt ${current === it.id ? 'on' : ''} ${pv ? 'pv' : ''}" data-k="${kind}" data-id="${it.id}" data-p="${it.price}">
        <span>${it.name}</span><span class="price ${owned ? 'owned' : ''}">${pv ? '👁 podgląd – ' + zl(it.price) : owned ? (current === it.id ? 'zamontowane' : 'posiadane') : zl(it.price) + ' · kliknij, by zobaczyć'}</span></button>`;
    }).join('') + `</div>`;
    void apply;
  }
  function swatches(name, current) {
    return `<div class="swatches">` + PAINTS.map(c => `<button class="sw ${current.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-sw="${name}" data-c="${c}"></button>`).join('') + `</div>`;
  }

  const TABS = [
    ['cars', 'Moje auta'], ['paint', 'Lakier'], ['rims', 'Felgi'], ['body', 'Karoseria'], ['decals', 'Naklejki'], ['tune', 'Tuning'],
  ];

  function renderGarageStats() { $('gStats').innerHTML = statsHTML(game.car); }

  function renderGarage() {
    const car = game.car;
    $('gTabs').innerHTML = TABS.map(([id, n]) => `<button class="${tab === id ? 'on' : ''}" data-tab="${id}">${n}</button>`).join('');
    let h = '';
    if (pending) {
      const enough = game.save.money >= pending.price;
      h += `<div class="previewBar"><div>👁 <b>Podgląd</b> – tak będzie wyglądać Twoje auto</div>
        <div class="row"><button class="big" id="pvBuy" ${enough ? '' : 'disabled'}>Kup za ${zl(pending.price)}</button><button id="pvCancel">Anuluj</button></div>
        ${enough ? '' : '<div style="color:#ff7a7a;font-size:13px">Brakuje ' + zl(pending.price - game.save.money) + '</div>'}</div>`;
    }
    if (tab === 'cars') {
      h += `<div class="sect">Twoje auta (${game.save.cars.length})</div><div class="list" style="overflow:visible">`;
      for (const c of game.save.cars) {
        const sel = c.id === car.id;
        h += `<div class="card ${sel ? 'on' : ''}" data-car="${c.id}">
          <h3><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${c.paint};vertical-align:-1px"></span> ${esc(c.name)}</h3>
          <p>${CARS[c.model].name} · tuning: ${Object.values(c.tuning).reduce((a, b) => a + b, 0)}/15 · stan: ${100 - Math.round(damageEffects(c).total)}%</p>
          ${sel ? '<p style="color:#ffcc00">✔ Wybrane do jazdy</p>' : ''}</div>`;
      }
      h += `</div>`;
      const de = damageEffects(car), d = car.damage || {};
      const rp = repairPrice(car);
      h += `<div class="sect">Warsztat</div>`;
      if (rp > 0) {
        const bar = (n, v) => `<div class="stat"><span>${n}</span><div class="sb"><div style="width:${Math.max(2, v)}%;background:${v > 60 ? '#ff5a5a' : v > 25 ? '#ffcc00' : '#7dff8a'}"></div></div></div>`;
        h += bar('Przód / silnik', d.front || 0) + bar('Tył', d.rear || 0) + bar('Lewy bok', d.left || 0) + bar('Prawy bok', d.right || 0);
        h += `<p class="small">${de.wrecked ? 'Auto jest rozbite i ledwo jedzie.' : `Moc: ${Math.round(de.power * 100)}%, przyczepność: ${Math.round(de.grip * 100)}%${Math.abs(de.pull) > 0.1 ? ', auto ściąga na bok' : ''}.`}</p>
          <div class="row"><button class="big" id="repair" ${game.save.money < rp ? 'disabled' : ''}>Napraw auto – ${zl(rp)}</button></div>`;
      } else h += `<p class="small">Auto jest sprawne, bez uszkodzeń.</p>`;
      h += `<div class="sect">Nazwa auta</div><div class="row"><input type="text" id="carName" maxlength="20" value="${esc(car.name)}"></div>`;
      const sell = Math.max(200, Math.round(CARS[car.model].price * 0.5 + 300 - repairPrice(car)));
      h += `<div class="row"><button id="sellCar" ${game.save.cars.length < 2 ? 'disabled' : ''}>Sprzedaj to auto (+${zl(sell)})</button></div>`;
      h += `<div class="sect">Zapis gry</div><div class="row small">Wygrane: ${game.save.wins} / wyścigi: ${game.save.races}</div>
        <div class="row"><button id="resetSave">Zacznij od nowa</button></div>`;
    } else if (tab === 'paint') {
      h += `<div class="sect">Kolor nadwozia</div>${swatches('paint', car.paint)}
        <div class="row"><label>Własny kolor</label><input type="color" id="paintPick" value="${car.paint}"></div>
        <div class="sect">Wykończenie</div>${optList('finish', FINISHES, car.finish)}`;
    } else if (tab === 'rims') {
      h += `<div class="sect">Wzór felg</div>${optList('rim', RIMS, car.rim)}
        <div class="sect">Kolor felg</div>${swatches('rimColor', car.rimColor)}
        <div class="row"><label>Własny kolor</label><input type="color" id="rimPick" value="${car.rimColor}"></div>`;
    } else if (tab === 'body') {
      h += `<div class="sect">Spoiler</div>${optList('spoiler', SPOILERS, car.spoiler)}
        <div class="sect">Przyciemniane szyby</div><div class="row"><label>Tint ${Math.round(car.tint * 100)}%</label><input type="range" id="tint" min="0" max="1" step="0.05" value="${car.tint}"></div>
        <div class="sect">Obniżenie (stance)</div><div class="row"><label>${Math.round(car.drop * 100)} cm</label><input type="range" id="drop" min="0" max="0.08" step="0.01" value="${car.drop}"></div>
        <div class="sect">Neony pod autem</div>${optList('neon', NEONS, car.neon)}`;
    } else if (tab === 'decals') {
      h += `<div class="sect">Naklejki</div>${optList('decal', DECALS, car.decal)}
        <div class="sect">Kolor naklejki</div>${swatches('decalColor', car.decalColor)}
        <div class="row"><label>Numer startowy</label><input type="number" id="num" min="0" max="99" value="${car.number}"></div>
        <div class="row"><label>Własny napis</label><input type="text" id="dtext" maxlength="14" value="${esc(car.decalText)}"></div>`;
    } else if (tab === 'tune') {
      for (const [k, t] of Object.entries(TUNING)) {
        const lvl = car.tuning[k];
        const price = lvl < 3 ? tuningPrice(car.model, k, lvl + 1) : 0;
        h += `<div class="tune"><div class="t1"><span>${t.name}</span><span>${t.levels[lvl]}</span></div>
          <div class="pips">${[1, 2, 3].map(i => `<i class="${i <= lvl ? 'on' : ''}"></i>`).join('')}</div>
          <div class="d">${t.desc}</div>
          ${lvl < 3 ? `<button class="big" style="font-size:14px;padding:7px 12px" data-tune="${k}" ${game.save.money < price ? 'disabled' : ''}>Kup: ${t.levels[lvl + 1]} – ${zl(price)}</button>` : '<span style="color:#7dff8a">Maksymalny poziom</span>'}
          ${lvl > 0 ? `<button style="font-size:13px;padding:7px 10px" data-detune="${k}">Cofnij (zwrot 50%)</button>` : ''}</div>`;
      }
    }
    $('gBody').innerHTML = h;
    renderGarageStats();
    bindGarage();
  }

  function bindGarage() {
    const car = game.car;
    $('gTabs').querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { cancelPreview(); tab = b.dataset.tab; focus({ rims: 'rim', body: 'spoiler', decals: 'decal', paint: 'finish', tune: 'tune' }[tab]); renderGarage(); });
    const pb = $('pvBuy'); if (pb) pb.onclick = buyPending;
    const pc = $('pvCancel'); if (pc) pc.onclick = () => { cancelPreview(); renderGarage(); };
    $('gBody').querySelectorAll('[data-car]').forEach(b => b.onclick = () => { game.save.current = b.dataset.car; changed(); });
    $('gBody').querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const k = b.dataset.k, id = b.dataset.id;
      choose(k, id, +b.dataset.p, c => { c[k] = id; });
    });
    $('gBody').querySelectorAll('[data-sw]').forEach(b => b.onclick = () => { pending = null; car[b.dataset.sw] = b.dataset.c; if (b.dataset.sw === 'rimColor') focus('rim'); changed(); });
    const on = (id, ev, fn) => { const el = $(id); if (el) el.addEventListener(ev, fn); };
    on('paintPick', 'change', e => { car.paint = e.target.value; changed(); });
    on('rimPick', 'change', e => { car.rimColor = e.target.value; changed(); });
    on('tint', 'input', e => { car.tint = +e.target.value; game.persist(); game.showCar(car); e.target.previousElementSibling.textContent = `Tint ${Math.round(car.tint * 100)}%`; });
    on('drop', 'input', e => { car.drop = +e.target.value; game.persist(); game.showCar(car); e.target.previousElementSibling.textContent = `${Math.round(car.drop * 100)} cm`; });
    on('num', 'change', e => { car.number = Math.max(0, Math.min(99, Math.round(+e.target.value || 0))); changed(); });
    on('dtext', 'change', e => { car.decalText = e.target.value.slice(0, 14); changed(); });
    on('carName', 'change', e => { car.name = e.target.value.slice(0, 20) || CARS[car.model].short; changed(); });
    on('sellCar', 'click', () => {
      if (game.save.cars.length < 2) return;
      if (!confirmInline('sellCar', 'Na pewno sprzedać? Kliknij ponownie')) return;
      const sell = Math.max(200, Math.round(CARS[car.model].price * 0.5 + 300 - repairPrice(car)));
      game.save.money += sell;
      game.save.cars = game.save.cars.filter(c => c !== car);
      game.save.current = game.save.cars[0].id;
      updateMoney(true); changed();
    });
    on('repair', 'click', () => {
      const rp = repairPrice(car);
      if (game.save.money < rp) return;
      game.save.money -= rp;
      car.damage = { front: 0, rear: 0, left: 0, right: 0 }; car.dents = [];
      game.audio.cash(); updateMoney(true); changed();
    });
    on('resetSave', 'click', () => {
      if (!confirmInline('resetSave', 'Kliknij ponownie, aby usunąć cały postęp')) return;
      game.save = resetSave(); game.persist(); updateMoney(); changed();
    });
    $('gBody').querySelectorAll('[data-tune]').forEach(b => b.onclick = () => {
      const k = b.dataset.tune, lvl = car.tuning[k];
      const price = tuningPrice(car.model, k, lvl + 1);
      if (game.save.money < price) return;
      game.save.money -= price; car.tuning[k]++;
      game.audio.cash(); updateMoney(true); changed();
    });
    $('gBody').querySelectorAll('[data-detune]').forEach(b => b.onclick = () => {
      const k = b.dataset.detune, lvl = car.tuning[k];
      game.save.money += Math.round(tuningPrice(car.model, k, lvl) * 0.5);
      car.tuning[k]--; updateMoney(true); changed();
    });
  }

  // potwierdzenie bez okienek dialogowych: pierwsze kliknięcie zmienia tekst
  function confirmInline(id, msg) {
    const el = $(id);
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; el.textContent = msg;
    return false;
  }

  function renderDealer() {
    let h = '';
    for (const [id, c] of Object.entries(CARS)) {
      const owned = game.save.cars.filter(x => x.model === id).length;
      h += `<div class="card ${dealerSel === id ? 'on' : ''}" data-model="${id}">
        <h3>${c.name}</h3><p>${c.desc}</p>
        <div class="meta"><span>${c.year}</span><span>${Math.round(c.power * 1.36)} KM</span><span>${c.drive}</span><b>${zl(c.price)}</b>${owned ? `<span>w garażu: ${owned}</span>` : ''}</div>
        ${dealerSel === id ? `<div class="act"><button class="big" id="buyCar" ${game.save.money < c.price ? 'disabled' : ''}>Kup za ${zl(c.price)}</button></div>` : ''}
      </div>`;
    }
    $('dList').innerHTML = h;
    const preview = newCar(dealerSel, 'preview');
    $('dStats').innerHTML = statsHTML(preview);
    game.showCar(preview);
    $('dList').querySelectorAll('[data-model]').forEach(b => b.onclick = e => {
      if (e.target.id === 'buyCar') return;
      dealerSel = b.dataset.model; renderDealer();
    });
    const buy = $('buyCar');
    if (buy) buy.onclick = () => {
      const c = CARS[dealerSel];
      if (game.save.money < c.price) return;
      game.save.money -= c.price;
      const id = 'c' + game.save.nextId++;
      game.save.cars.push(newCar(dealerSel, id));
      game.save.current = id;
      game.persist(); game.audio.cash(); updateMoney(true);
      tab = 'paint';
      game.go('garage');
    };
  }

  function renderRaces() {
    let h = `<p class="small" style="margin:0">Jedziesz autem: <b>${esc(game.car.name)}</b> (${CARS[game.car.model].name}). Nagroda: 1. miejsce 100%, 2. – 50%, 3. – 25%.${damageEffects(game.car).total > 15 ? ' <b style="color:#ff7a7a">Auto jest uszkodzone – napraw je w garażu!</b>' : ''}</p>`;
    RACES.forEach((r, i) => {
      const route = r._route;
      const km = route ? (route.length * (r.laps || 1) / 1000).toFixed(1) : '?';
      const diff = ['★☆☆☆☆', '★★☆☆☆', '★★★☆☆', '★★★★☆', '★★★★★'][i];
      h += `<div class="card" data-race="${r.id}">
        <h3>${r.name}</h3><p>${r.desc}</p>
        <div class="meta"><span>${r.type === 'loop' ? `Pętla × ${r.laps}` : 'Sprint'}</span><span>${km} km</span><span>Trudność ${diff}</span><b>${zl(r.reward)}</b>
        <span>Rekord: ${fmtTime(game.save.best[r.id])}</span></div>
        <div class="act"><button class="big" data-start="${r.id}">Start</button></div></div>`;
    });
    $('rList').innerHTML = h;
    $('rList').querySelectorAll('[data-start]').forEach(b => b.onclick = () => game.go('race', RACES.find(r => r.id === b.dataset.start)));
  }

  function refresh(state) {
    if (state !== 'garage') pending = null;
    if (state === 'garage') renderGarage();
    if (state === 'dealer') renderDealer();
    if (state === 'races') { game.showCar(game.car); renderRaces(); }
    if (state === 'menu') {
      const c = game.car;
      $('menuCar').innerHTML = `Twoje auto: <b>${esc(c.name)}</b> · ${CARS[c.model].name}`;
    }
  }

  updateMoney();
  return { refresh, updateMoney };
}
