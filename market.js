// Tidewright market: the fish stall by the dock, the sell / upgrade / price-list panel, and sleeping in the hut.
// createMarket({ scene, world, state, camera, boat }) -> { update(dt, player), open(), close(), isOpen, stall, price(item), todayMult(id) }
import * as THREE from 'three';
import { makeToonMaterial, PALETTE } from './shared.js';
import { SPECIES, weightOf } from './sealife.js';

// ---------------------------------------------------------------------------------------------
// PRICE TABLE (coins). A fish sells for (base + perKg * weight) * freshness * today's swing.
// Fish weights come from sealife (about 13 * length^3 kg for bony fish): sardine ~0.1 kg, snapper ~3 kg, tuna ~120 kg.
//   sardine  ~4    snapper ~30    tuna ~110-200 (the jackpot)    clownfish ~8
// A first trip (a few sardines and snappers) is worth 60-120, enough for the first upgrade or two. Upgrade prices
// (state.js) total about 8,700 coins: roughly 15 good trips, a few hours.
// ---------------------------------------------------------------------------------------------
export const PRICES = {
  sardine:   { base: 2,  perKg: 18 },
  clownfish: { base: 7,  perKg: 60 },
  snapper:   { base: 12, perKg: 6.5 },
  tuna:      { base: 30, perKg: 1.0 },
};
const FALLBACK_PRICE = { base: 5, perKg: 1 };   // any species not listed above
const SWING = 0.15;                              // daily price swing: +/- 15% per species
const SELL_FROM_HOLD_RADIUS = 30;                // m from the dock
const WALK_AWAY = 5;                             // m: the panel closes beyond this

const BONY = SPECIES.filter((s) => s.family === 'bony');
const typicalKg = (sp) => weightOf(sp, sp.length);

// What each upgrade improves, in plain words: [label, stat, kind]
const IMPROVES = {
  rod:   [['Cast range', 'castRange', 'm'], ['Line strength', 'lineStrength', 'pct'], ['Reel speed', 'reelSpeed', 'pct']],
  spear: [['Throw range under water', 'spearRange', 'm'], ['Throw speed', 'spearSpeed', 'pct']],
  fins:  [['Swim speed', 'swimSpeed', 'pct'], ['Breath', 'breathSeconds', 's']],
  sails: [['Sail drive', 'sailDrive', 'pct']],
  hold:  [['Boat hold', 'holdKg', 'kg']],
  bag:   [['Fish bag', 'bagSlots', 'fish']],
};
const fmtStat = (v, kind) => kind === 'pct' ? `${Math.round(v * 100)}%` : kind === 'fish' ? `${v} fish` : `${v} ${kind}`;

// ---------------------------------------------------------------------------------------------
export function createMarket({ scene, world, state, camera, boat }) {
  // ---- prices -------------------------------------------------------------------------------
  const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  function todayMult(id, day = state.g.day) {
    let s = (Math.imul(day + 17, 374761393) + Math.imul(hashStr(id), 668265263)) >>> 0;
    s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
    return 1 - SWING + 2 * SWING * (s / 4294967296);
  }
  function bestSpeciesToday() { let best = null, bm = -1; for (const sp of BONY) { const m = todayMult(sp.id); if (m > bm) { bm = m; best = sp.id; } } return best; }
  const priceOf = (item) => {
    const p = PRICES[item.speciesId] ?? FALLBACK_PRICE;
    return Math.max(1, Math.round((p.base + p.perKg * item.weight) * state.freshness(item) * todayMult(item.speciesId)));
  };

  // ---- the stall ----------------------------------------------------------------------------
  const dock = world.dock;
  const stall = placeStall();
  const stallGroup = new THREE.Group(); stallGroup.name = 'market-stall';
  scene.add(stallGroup);
  const anim = buildStall(stallGroup, stall, world.groundAt);

  function localToWorld(lx, lz, out = {}) {
    const c = Math.cos(stall.ry), s = Math.sin(stall.ry);
    out.x = stall.x + lx * c + lz * s; out.z = stall.z - lx * s + lz * c; return out;
  }
  // Footprint into the walking collision data (the player reads these arrays by reference).
  world.boxes.push({ x: stall.x, z: stall.z, hw: 2.0, hd: 1.3, rot: stall.ry, market: true });
  for (const [lx, lz, hw, hd, rot] of [[2.9, 0.3, 0.5, 0.45, 0.2], [2.85, 0.35, 0.4, 0.4, -0.15], [2.6, -0.6, 0.45, 0.4, 0.5]]) {
    const w = localToWorld(lx, lz); world.boxes.push({ x: w.x, z: w.z, hw, hd, rot: stall.ry + rot, market: true });
  }
  for (const [lx, lz, r] of [[-2.9, 0.1, 0.42], [-3.5, 1.5, 0.14], [-2.0, 1.5, 0.14]]) { const w = localToWorld(lx, lz); world.obstacles.push({ x: w.x, z: w.z, r, market: true }); }
  const front = localToWorld(0, 2.3);

  function placeStall() {
    // Search the island side of the dock root for the flattest, dry, free spot; face the dock.
    const rx = dock.x, rz = dock.zroot + 2;
    const clear = (x, z) => {
      for (const o of world.obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + 3.4) return false;
      for (const b of world.boxes) if (Math.hypot(x - b.x, z - b.z) < Math.max(b.hw, b.hd) + 3.4) return false;
      if (world.hut && Math.hypot(x - world.hut.x, z - world.hut.z) < 7) return false;
      if (world.fire && Math.hypot(x - world.fire.x, z - world.fire.z) < 5) return false;
      return true;
    };
    let best = null, bs = Infinity;
    for (let x = rx - 16; x <= rx + 16; x += 1) for (let z = rz; z <= rz + 14; z += 1) {
      const d = Math.hypot(x - rx, z - rz); if (d < 5.5 || d > 17) continue;
      const ry = Math.atan2(rx - x, rz - z), c = Math.cos(ry), s = Math.sin(ry);
      let lo = Infinity, hi = -Infinity;
      for (const [lx, lz] of [[-2.2, -1.4], [2.2, -1.4], [-2.2, 1.4], [2.2, 1.4], [0, 0], [0, 3], [-3.4, 0], [3.4, 0]]) {
        const h = world.groundAt(x + lx * c + lz * s, z - lx * s + lz * c); lo = Math.min(lo, h); hi = Math.max(hi, h);
      }
      if (lo < 1.1 || hi > 3.2 || !clear(x, z)) continue;
      const score = (hi - lo) * 6 + d * 0.25;
      if (score < bs) { bs = score; best = { x, z, ry }; }
    }
    if (!best) best = { x: rx - 8, z: rz + 3, ry: Math.atan2(8, -3) };
    return best;
  }

  // ---- interactables ------------------------------------------------------------------------
  state.addInteractable({ id: 'market', x: front.x, z: front.z, r: 3, label: 'E open the market', use: () => open() });
  const hutPos = world.hut;
  state.addInteractable({
    id: 'hut-bed', x: hutPos.x, z: hutPos.z, r: 4.6, label: 'E sleep until morning',
    enabled: () => { const h = state.hour(); return (h >= 18 || h < 5) && !sleeping; },
    use: () => sleep(),
  });

  // ---- sleeping -----------------------------------------------------------------------------
  let sleeping = false;
  const fade = el('div', 'twm-fade'); const card = el('div', 'twm-card'); fade.appendChild(card);
  function sleep() {
    if (sleeping) return; sleeping = true; close();
    const wasPaused = state.paused; state.paused = true;
    document.body.appendChild(fade); void fade.offsetWidth; fade.style.opacity = '1';
    setTimeout(() => {
      state.sleep();
      card.innerHTML = `<b>Day ${state.g.day}</b><span>You slept until ${state.clockText().split(', ')[1]}. Game saved.</span>`;
      card.style.opacity = '1';
      setTimeout(() => {
        card.style.opacity = '0'; fade.style.opacity = '0';
        setTimeout(() => { fade.remove(); state.paused = wasPaused; sleeping = false; }, 900);
      }, 1800);
    }, 800);
  }

  // ---- panel --------------------------------------------------------------------------------
  injectCss();
  const root = el('div', 'twm-root');
  root.innerHTML = '<div class="twm-panel" role="dialog" aria-label="Fish market"></div>';
  const panel = root.firstChild;
  let isOpen = false, tab = 'sell', note = '', confirmAll = false, unsub = null;

  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev !== 'wheel' ? undefined : true });
  root.addEventListener('keydown', (e) => e.stopPropagation());
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (b) { act(b.dataset.act, b.dataset); return; }
    if (e.target === root) close();
  });
  // While open, swallow game keys (keyup still passes so held keys release). Esc and E close.
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || e.code === 'KeyE') { if (!e.repeat) close(); e.preventDefault(); }
    e.stopImmediatePropagation();
  }, true);

  function open() {
    if (isOpen || sleeping) return;
    isOpen = true; tab = 'sell'; note = ''; confirmAll = false;
    document.body.appendChild(root); render();
    unsub = state.on('change', () => { if (isOpen) render(); });
  }
  function close() {
    if (!isOpen) return; isOpen = false; root.remove(); if (unsub) { unsub(); unsub = null; }
  }

  const boatAtDock = () => {
    if (!boat || !boat.position) return false;
    const z = Math.min(dock.zroot, Math.max(dock.zend, boat.position.z));
    return Math.hypot(boat.position.x - dock.x, boat.position.z - z) <= SELL_FROM_HOLD_RADIUS;
  };

  // sale groups: one row per species per place
  function groups() {
    const out = [], fromHold = boatAtDock();
    for (const where of fromHold ? ['bag', 'hold'] : ['bag']) {
      const m = new Map();
      for (const f of state.g[where]) {
        let g = m.get(f.speciesId); if (!g) { g = { where, id: f.speciesId, name: f.name, items: [], kg: 0, value: 0, fresh: 0 }; m.set(f.speciesId, g); out.push(g); }
        g.items.push(f); g.kg += f.weight; g.value += priceOf(f); g.fresh += state.freshness(f);
      }
    }
    for (const g of out) g.fresh /= g.items.length;
    return out;
  }
  function sell(items) {
    if (!items.length) return;
    let total = 0; for (const f of items) total += priceOf(f);
    const ids = items.map((f) => f.id), n = state.removeFish(ids);
    state.addMoney(total);
    const st = state.g.stats; st.sold = (st.sold ?? 0) + n; st.earned = (st.earned ?? 0) + total;
    note = `Sold ${n} fish for ${total} coins.`; state.save();
  }

  function act(a, d) {
    if (a === 'close') return close();
    if (a === 'tab') { tab = d.tab; note = ''; confirmAll = false; return render(); }
    if (a === 'sell-one') {
      const g = groups().find((x) => x.where === d.where && x.id === d.id);
      if (g) { const f = g.items.slice().sort((p, q) => state.freshness(p) - state.freshness(q))[0]; sell([f]); }
      confirmAll = false; return render();
    }
    if (a === 'sell-group') { const g = groups().find((x) => x.where === d.where && x.id === d.id); if (g) sell(g.items); confirmAll = false; return render(); }
    if (a === 'sell-all') { confirmAll = true; return render(); }
    if (a === 'cancel') { confirmAll = false; return render(); }
    if (a === 'confirm-all') { sell(groups().flatMap((g) => g.items)); confirmAll = false; return render(); }
    if (a === 'buy') { const r = state.buyUpgrade(d.up); const U = state.UPGRADES[d.up]; note = r.ok ? `Bought: ${U.levels[state.upgradeLevel(d.up)]}.` : r.reason; noteBad = !r.ok; return render(); }
  }
  let noteBad = false;

  function render() {
    const focusKey = document.activeElement?.dataset?.key;
    const fromHold = boatAtDock();
    const tabs = [['sell', 'Sell'], ['upgrades', 'Upgrades'], ['prices', 'Price list']];
    let body = '';
    if (tab === 'sell') body = renderSell(fromHold); else if (tab === 'upgrades') body = renderUpgrades(); else body = renderPrices();
    const noteHtml = note ? `<div class="twm-note${noteBad && tab === 'upgrades' ? ' bad' : ''}" role="status">${esc(note)}</div>` : '';
    panel.innerHTML = `<div class="twm-head"><div><b>Fish market</b><span>${esc(state.clockText())}</span></div>
      <div class="twm-money">${state.g.money} coins</div><button class="twm-x" data-act="close" aria-label="Close" data-key="x">Esc</button></div>
      <div class="twm-tabs" role="tablist">${tabs.map(([k, n]) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}" data-key="t-${k}">${n}</button>`).join('')}</div>
      <div class="twm-body">${body}</div>${noteHtml}`;
    if (focusKey) panel.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  }

  function renderSell(fromHold) {
    const gs = groups(), best = bestSpeciesToday();
    let h = '';
    if (!gs.length) h += `<p class="twm-empty">You have no fish to sell. Catch some with the rod or the spear, then come back.</p>`;
    else {
      h += '<div class="twm-rows">';
      for (const g of gs) {
        const k = g.where + g.id, n = g.items.length, mult = todayMult(g.id), pct = Math.round((mult - 1) * 100);
        h += `<div class="twm-row${g.id === best ? ' best' : ''}"><div class="twm-name"><b>${esc(g.name)}</b> <small>x${n} in the ${g.where === 'bag' ? 'bag' : 'boat hold'}</small>
          ${g.id === best ? '<em>Today\'s best price</em>' : ''}<span>${fmtKg(g.kg)} · freshness ${Math.round(g.fresh * 100)}% · today ${pct >= 0 ? '+' : ''}${pct}%</span></div>
          <div class="twm-val">${g.value}<small> coins</small></div>
          <button data-act="sell-one" data-where="${g.where}" data-id="${g.id}" data-key="o-${k}">Sell one</button>
          <button data-act="sell-group" data-where="${g.where}" data-id="${g.id}" data-key="g-${k}"${n < 2 ? ' hidden' : ''}>Sell all ${n}</button></div>`;
      }
      h += '</div>';
      const total = gs.reduce((a, g) => a + g.value, 0), count = gs.reduce((a, g) => a + g.items.length, 0);
      if (confirmAll) h += `<div class="twm-confirm"><span>Sell ${count} fish for <b>${total} coins</b>?</span><button class="go" data-act="confirm-all" data-key="ok">Confirm</button><button data-act="cancel" data-key="no">Cancel</button></div>`;
      else h += `<div class="twm-foot"><span>${count} fish, ${total} coins</span><button class="go" data-act="sell-all" data-key="all">Sell everything</button></div>`;
    }
    if (!fromHold) h += `<p class="twm-hint">${state.g.hold.length ? 'Bring the boat to the dock to sell from the hold.' : 'Bring the boat to the dock to sell from the hold (it is empty now).'}</p>`;
    return h;
  }

  function statAt(k, level, stat) {
    const g = state.g.upgrades, was = g[k]; g[k] = level; const v = state.stat(stat); g[k] = was; return v;
  }
  function renderUpgrades() {
    let h = '<div class="twm-rows">';
    for (const k of Object.keys(state.UPGRADES)) {
      const U = state.UPGRADES[k], lv = state.upgradeLevel(k), nx = state.nextUpgrade(k);
      const lines = IMPROVES[k].map(([label, stat, kind]) => {
        const cur = statAt(k, lv, stat);
        return nx ? `${label} <b>${fmtStat(cur, kind)}</b> &rarr; <b class="up">${fmtStat(statAt(k, nx.level, stat), kind)}</b>` : `${label} <b>${fmtStat(cur, kind)}</b> (best)`;
      }).join('<br>');
      const can = nx && state.g.money >= nx.price;
      h += `<div class="twm-row"><div class="twm-name"><b>${esc(U.name)}</b> <small>level ${lv + 1} of ${U.levels.length}: ${esc(U.levels[lv])}</small>
        <span>${nx ? `Next: ${esc(nx.name)}<br>` : ''}${lines}</span></div>
        ${nx ? `<div class="twm-val${can ? '' : ' dim'}">${nx.price}<small> coins</small></div><button class="${can ? 'go' : ''}" data-act="buy" data-key="b-${k}" data-up="${k}">Buy</button>` : '<div class="twm-val dim">Maxed</div>'}</div>`;
    }
    return h + '</div>';
  }

  function renderPrices() {
    const best = bestSpeciesToday();
    let h = `<p class="twm-hint top">Today is day ${state.g.day}. Prices change a little every day. A fish loses value as it gets old: it is at full price for half a day, then drops to 40% over two days.</p><div class="twm-rows">`;
    for (const sp of BONY) {
      const p = PRICES[sp.id] ?? FALLBACK_PRICE, m = todayMult(sp.id), pct = Math.round((m - 1) * 100), kg = typicalKg(sp);
      const typical = Math.max(1, Math.round((p.base + p.perKg * kg) * m));
      h += `<div class="twm-row${sp.id === best ? ' best' : ''}"><div class="twm-name"><b>${esc(sp.name)}</b> ${sp.id === best ? '<em>Today\'s best price</em>' : ''}
        <span>${p.base} coins + ${p.perKg} per kg · today ${pct >= 0 ? '+' : ''}${pct}%</span></div>
        <div class="twm-val">${typical}<small> coins for a typical ${fmtKg(kg)} fish, fresh</small></div></div>`;
    }
    return h + '</div><p class="twm-hint">Prices shown are what this market pays. They are made up for the game, not real fish prices.</p>';
  }

  // ---- per-frame ----------------------------------------------------------------------------
  let t = 0;
  function update(dt, player) {
    t += dt;
    if (player && player.position) {
      const px = player.position.x, pz = player.position.z;
      if (isOpen && Math.hypot(px - front.x, pz - front.z) > WALK_AWAY) close();
      animate(anim, t, px, pz, stall);
    } else animate(anim, t, null, null, stall);
  }

  return { update, open, close, sleep, get isOpen() { return isOpen; }, get sleeping() { return sleeping; }, stall: { x: stall.x, z: stall.z, ry: stall.ry, front },
    price: priceOf, todayMult, groups };
}

// ---------------------------------------------------------------------------------------------
// helpers
function fmtKg(kg) { return kg >= 10 ? `${Math.round(kg)} kg` : kg >= 1 ? `${kg.toFixed(1)} kg` : `${Math.round(kg * 1000)} g`; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function el(tag, cls) { const e = document.createElement(tag); e.className = cls; return e; }

function injectCss() {
  if (document.getElementById('twm-css')) return;
  const s = document.createElement('style'); s.id = 'twm-css';
  s.textContent = `
.twm-root{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.35 system-ui,sans-serif;color:#eaf7ff;
  padding:max(12px,env(safe-area-inset-top)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.twm-panel{width:min(640px,100%);max-height:min(640px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.9);border:1px solid rgba(190,230,255,.18);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden;backdrop-filter:blur(6px)}
.twm-head{display:flex;align-items:center;gap:14px;padding:12px 14px;border-bottom:1px solid rgba(190,230,255,.12)}
.twm-head>div:first-child{flex:1}.twm-head b{font-size:16px}.twm-head span{margin-left:10px;color:#a9cbe0;font-size:12.5px}
.twm-money{color:#ffd27a;font-weight:600;font-size:15px}
.twm-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.2);border-radius:8px;padding:6px 11px;cursor:pointer}
.twm-panel button:hover{background:rgba(190,230,255,.22)}.twm-panel button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}
.twm-panel button.go{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}.twm-panel button.go:hover{background:#ffe19c}
.twm-panel button[hidden]{display:none}
.twm-x{padding:4px 9px!important;font-size:12px;color:#a9cbe0!important}
.twm-tabs{display:flex;gap:6px;padding:10px 14px 0}.twm-tabs button{border-radius:8px 8px 0 0;border-bottom:none;background:transparent}.twm-tabs button.on{background:rgba(255,210,122,.18);color:#ffd27a;border-color:rgba(255,210,122,.4)}
.twm-body{padding:12px 14px;overflow:auto;flex:1;border-top:1px solid rgba(190,230,255,.12)}
.twm-rows{display:flex;flex-direction:column;gap:8px}
.twm-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;background:rgba(190,230,255,.07)}
.twm-row.best{box-shadow:inset 0 0 0 1px rgba(255,210,122,.55);background:rgba(255,210,122,.1)}
.twm-name{flex:1;min-width:0}.twm-name small{color:#a9cbe0;margin-left:4px}.twm-name span{display:block;color:#a9cbe0;font-size:12.5px;margin-top:2px}
.twm-name em{font-style:normal;color:#2a1c00;background:#ffd27a;border-radius:6px;font-size:11.5px;padding:1px 6px;margin-left:6px}
.twm-name .up,.up{color:#9cf0b4}
.twm-val{color:#ffd27a;font-weight:600;font-size:15px;text-align:right;min-width:70px}.twm-val small{display:block;color:#a9cbe0;font-weight:400;font-size:11.5px}.twm-val.dim{color:#a9cbe0}
.twm-foot,.twm-confirm{display:flex;align-items:center;gap:10px;margin-top:12px;justify-content:flex-end}.twm-foot span,.twm-confirm span{flex:1;color:#a9cbe0}.twm-confirm span{color:#eaf7ff}.twm-confirm b{color:#ffd27a}
.twm-hint{color:#a9cbe0;font-size:12.5px;margin:12px 0 0}.twm-hint.top{margin:0 0 10px}.twm-empty{color:#a9cbe0;margin:8px 0}
.twm-note{padding:8px 14px;background:rgba(156,240,180,.12);color:#9cf0b4;border-top:1px solid rgba(190,230,255,.12)}.twm-note.bad{background:rgba(255,140,120,.14);color:#ffb3a3}
.twm-fade{position:fixed;inset:0;z-index:60;background:#000;opacity:0;transition:opacity .8s ease;display:flex;align-items:center;justify-content:center;font:system-ui,sans-serif;color:#eaf7ff}
.twm-card{opacity:0;transition:opacity .6s ease;text-align:center}.twm-card b{display:block;font-size:44px;font-weight:600;letter-spacing:.02em}.twm-card span{display:block;margin-top:8px;color:#a9cbe0;font-size:14px}
@media (max-width:520px){.twm-row{flex-wrap:wrap}.twm-name{flex-basis:100%}}
`;
  document.head.appendChild(s);
}

// ---------------------------------------------------------------------------------------------
// stall model
const matCache = new Map();
function M(color) { let m = matCache.get(color); if (!m) { m = makeToonMaterial({ color, key: 'mkt' }); matCache.set(color, m); } return m; }
const BOXG = new THREE.BoxGeometry(1, 1, 1), CYLG = new THREE.CylinderGeometry(1, 1, 1, 10), SPHG = new THREE.SphereGeometry(1, 12, 9), CONEG = new THREE.ConeGeometry(1, 1, 8);

function buildStall(g, st, groundAt) {
  const WOOD = '#9a6a43', WOOD_L = '#b88458', WOOD_D = '#6f4a2e', CREAM = PALETTE.sail, RED = '#e0634a', TEAL = '#2f9fb0';
  const gnd = (lx, lz) => { const c = Math.cos(st.ry), s = Math.sin(st.ry); return groundAt(st.x + lx * c + lz * s, st.z - lx * s + lz * c); };
  let lo = Infinity, hi = -Infinity;
  for (const [lx, lz] of [[-2.2, -1.4], [2.2, -1.4], [-2.2, 1.4], [2.2, 1.4], [0, 0]]) { const h = gnd(lx, lz); lo = Math.min(lo, h); hi = Math.max(hi, h); }
  const floor = hi + 0.14;
  const root = new THREE.Group(); root.position.set(st.x, 0, st.z); root.rotation.y = st.ry; g.add(root);
  const add = (geo, color, x, y, z, sx, sy, sz, parent = root, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, typeof color === 'string' ? M(color) : color); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const box = (c, x, y, z, w, h, d, p, rx, ry, rz) => add(BOXG, c, x, y, z, w, h, d, p, rx, ry, rz);
  const cyl = (c, x, y, z, r, h, p, rx, ry, rz) => add(CYLG, c, x, y, z, r, h, r, p, rx, ry, rz);

  // plinth (planks on a frame that reaches below the lowest ground)
  box('#7d5836', 0, (lo - 0.35 + floor - 0.07) / 2, 0, 4.1, floor - 0.07 - (lo - 0.35), 2.7);
  for (let i = 0; i < 8; i++) box(i % 2 ? WOOD : WOOD_L, 0, floor - 0.03, -1.2 + i * 0.343, 4.0, 0.06, 0.32);
  // posts, back wall, shelf
  for (const [x, z, h] of [[-1.95, -1.25, 2.9], [1.95, -1.25, 2.9], [-1.95, -0.75, 2.35], [1.95, -0.75, 2.35]]) cyl(WOOD_D, x, floor + h / 2, z, 0.07, h);
  box(WOOD, 0, floor + 0.85, -1.25, 3.9, 1.5, 0.07);
  for (const x of [-1.2, 0, 1.2]) box(WOOD_L, x, floor + 1.55, -1.15, 0.9, 0.05, 0.22);
  for (const x of [-1.2, -0.2, 1.0]) cyl('#c9d6dc', x, floor + 1.64, -1.15, 0.07, 0.12);
  // awning: striped slope, high at the back, low in front, with a scalloped edge
  const yb = floor + 2.9, yf = floor + 2.35, zb = -1.55, zf = -0.75, len = Math.hypot(zf - zb, yb - yf), tilt = Math.atan2(yb - yf, zf - zb);
  const nS = 8, sw = 4.5 / nS;  // canopy over the back half only, so the counter and the fish stay visible from the top-down camera
  for (let i = 0; i < nS; i++) {
    const c = i % 2 ? RED : CREAM, x = -2.25 + sw * (i + 0.5);
    box(c, x, (yb + yf) / 2, (zb + zf) / 2, sw, 0.06, len, root, tilt);
    box(c, x, yf - 0.1, zf + 0.02, sw * 0.96, 0.22, 0.05);
    cyl(c, x, yf - 0.2, zf + 0.02, sw * 0.5, 0.05, root, 0, 0, Math.PI / 2).rotation.set(Math.PI / 2, 0, 0);
  }
  // counter
  box(WOOD_L, 0, floor + 0.5, 0.65, 3.6, 0.95, 0.85); box(WOOD, 0, floor + 1.0, 0.65, 3.8, 0.07, 1.0);
  for (let i = 0; i < 5; i++) box(WOOD_D, -1.4 + i * 0.7, floor + 0.45, 1.09, 0.03, 0.7, 0.02);
  // ice tray with fish
  const ice = box('#d8f1fa', -0.5, floor + 1.07, 0.65, 2.0, 0.07, 0.75); box('#ffffff', -0.5, floor + 1.12, 0.65, 1.9, 0.03, 0.65);
  for (let i = 0; i < 14; i++) box('#eefaff', -1.35 + ((i * 0.37) % 1.7), floor + 1.15, 0.4 + ((i * 0.53) % 0.5), 0.1, 0.06, 0.09, root, i, i * 2, 0);
  const FISH = [['#6a8fb0', '#e6eef2', 0.5, -1.2, 0.5, 0.4], ['#d94f3d', '#f2b8a8', 0.46, -0.55, 0.75, -0.3], ['#d94f3d', '#f2b8a8', 0.42, -0.1, 0.5, 0.25], ['#27415e', '#c8d4de', 0.78, 0.3, 0.7, -0.15], ['#8fb0c8', '#eef4f8', 0.3, -0.85, 0.85, 0.7], ['#8fb0c8', '#eef4f8', 0.28, 0.3, 0.45, -0.5]];
  for (const [dc, bc, L, x, z, ry] of FISH) fishMesh(root, dc, bc, L, x - 0.0, floor + 1.17, z, ry, add);
  // scale
  box(WOOD_D, 1.4, floor + 1.06, 0.55, 0.45, 0.06, 0.3); cyl('#7a838c', 1.4, floor + 1.33, 0.55, 0.035, 0.55);
  const beam = new THREE.Group(); beam.position.set(1.4, floor + 1.6, 0.55); root.add(beam);
  box('#7a838c', 0, 0, 0, 0.9, 0.04, 0.04, beam);
  const pans = [-0.4, 0.4].map((x) => { const p = new THREE.Group(); p.position.set(x, -0.05, 0); beam.add(p); cyl('#a7b0b8', 0, -0.32, 0, 0.005, 0.5, p); cyl('#c9a14a', 0, -0.58, 0, 0.17, 0.03, p); return p; });
  fishMesh(pans[0], '#d94f3d', '#f2b8a8', 0.3, 0, -0.55, 0, 1.2, add);
  // crates and a barrel to the right, tubs to the left
  const cr = (x, y, z, ry, c) => { box(c, x, floor + y, z, 0.9, 0.5, 0.65, root, 0, ry, 0); for (const dz of [-0.16, 0.16]) box(WOOD_D, x, floor + y + 0.27, z + dz, 0.92, 0.03, 0.05, root, 0, ry, 0); };
  cr(2.9, 0.25 - 0.14, 0.3, 0.2, WOOD_L); cr(2.85, 0.75 - 0.14, 0.35, -0.15, WOOD); cr(2.6, 0.25 - 0.14, -0.6, 0.5, WOOD_L);
  fishMesh(root, '#6a8fb0', '#e6eef2', 0.38, 2.9, floor + 1.17 - 0.14, 0.3, 0.4, add);
  fishMesh(root, '#d94f3d', '#f2b8a8', 0.36, 2.55, floor + 0.62 - 0.14, -0.6, 1.5, add);
  cyl('#3f6d86', -2.9, floor - 0.14 + 0.36, 0.1, 0.38, 0.72); cyl('#2a4a5c', -2.9, floor - 0.14 + 0.74, 0.1, 0.4, 0.05); cyl('#2a4a5c', -2.9, floor - 0.14 + 0.38, 0.1, 0.395, 0.06);
  // signboard on two posts, readable from both sides
  const sign = new THREE.Group(); sign.position.set(-2.75, 0, 1.75); sign.rotation.y = 0.18; root.add(sign);
  const sg = gnd(-2.75, 1.75), sy = sg + 1.25;
  for (const x of [-0.75, 0.75]) cyl(WOOD_D, x, (sg - 0.3 + sy) / 2, 0, 0.07, sy - sg + 0.3, sign);
  const tex = signTexture(), sm = makeToonMaterial({ color: 0xffffff, key: 'mkt-sign' }); sm.map = tex;
  box(WOOD, 0, sy, 0, 1.7, 0.6, 0.07, sign);
  for (const side of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), sm); p.position.set(0, sy, side * 0.04); p.rotation.y = side > 0 ? 0 : Math.PI; sign.add(p); }
  // lantern
  cyl('#3b3b40', 1.95, floor + 2.15, 1.25, 0.02, 0.3, root); const lan = box('#ffd27a', 1.95, floor + 1.95, 1.25, 0.16, 0.2, 0.16); lan.material = new THREE.MeshBasicMaterial({ color: 0xffd27a }); lan.castShadow = false;

  // shopkeeper (behind the counter, faces +z)
  const keeper = new THREE.Group(); keeper.position.set(0.7, floor, -0.12); root.add(keeper);
  const body = new THREE.Group(); keeper.add(body);
  add(CYLG, TEAL, 0, 0.62, 0, 0.27, 0.86, 0.2, body);
  add(BOXG, CREAM, 0, 0.55, 0.19, 0.4, 0.68, 0.03, body);
  const head = new THREE.Group(); head.position.set(0, 1.25, 0); body.add(head);
  add(SPHG, '#e0a97c', 0, 0, 0, 0.19, 0.2, 0.19, head);
  add(SPHG, '#1d1d22', 0.07, 0.03, 0.17, 0.025, 0.025, 0.02, head); add(SPHG, '#1d1d22', -0.07, 0.03, 0.17, 0.025, 0.025, 0.02, head);
  add(CYLG, '#e8cf8a', 0, 0.15, 0, 0.36, 0.03, 0.36, head); add(CYLG, '#e8cf8a', 0, 0.22, 0, 0.17, 0.12, 0.17, head); add(CYLG, RED, 0, 0.19, 0, 0.175, 0.04, 0.175, head);
  const armL = new THREE.Group(); armL.position.set(-0.3, 1.0, 0); body.add(armL); cyl(TEAL, 0, -0.3, 0, 0.065, 0.6, armL); add(SPHG, '#e0a97c', 0, -0.62, 0, 0.075, 0.075, 0.075, armL);
  const armR = new THREE.Group(); armR.position.set(0.3, 1.0, 0); body.add(armR); cyl(TEAL, 0, -0.3, 0, 0.065, 0.6, armR); add(SPHG, '#e0a97c', 0, -0.62, 0, 0.075, 0.075, 0.075, armR);

  return { keeper, body, head, armL, armR, beam, yaw: 0, wave: 0, rootRy: st.ry };
}

function fishMesh(parent, dorsal, belly, L, x, y, z, ry, add) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; parent.add(g);
  add(SPHG, dorsal, 0, 0.012, 0, L * 0.5, L * 0.11, L * 0.14, g);
  add(SPHG, belly, 0, -0.012, 0, L * 0.46, L * 0.07, L * 0.12, g);
  add(CONEG, dorsal, -L * 0.62, 0, 0, L * 0.12, L * 0.2, L * 0.12, g, 0, 0, Math.PI / 2);
  add(SPHG, '#111', L * 0.36, 0.03, L * 0.1, L * 0.025, L * 0.025, L * 0.02, g);
  add(SPHG, '#111', L * 0.36, 0.03, -L * 0.1, L * 0.025, L * 0.025, L * 0.02, g);
  return g;
}

function signTexture() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const x = c.getContext('2d');
  x.fillStyle = '#e9d6a8'; x.fillRect(0, 0, 512, 160); x.strokeStyle = '#6f4a2e'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 148);
  x.fillStyle = '#2f9fb0'; x.beginPath(); x.ellipse(70, 80, 40, 22, 0, 0, 6.3); x.fill(); x.beginPath(); x.moveTo(104, 80); x.lineTo(138, 56); x.lineTo(138, 104); x.fill();
  x.fillStyle = '#e9d6a8'; x.beginPath(); x.arc(48, 74, 5, 0, 6.3); x.fill();
  x.fillStyle = '#3a2a1a'; x.font = 'bold 52px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FISH MARKET', 330, 66);
  x.font = '600 26px system-ui, sans-serif'; x.fillStyle = '#6f4a2e'; x.fillText('fresh from the bay', 330, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const _tmp = { x: 0, z: 0 };
function animate(a, t, px, pz, st) {
  a.body.position.y = Math.sin(t * 1.8) * 0.012;
  a.body.rotation.z = Math.sin(t * 0.9) * 0.02;
  let targetYaw = Math.sin(t * 0.37) * 0.35 + Math.sin(t * 0.91) * 0.12, near = false;
  if (px !== null) {
    const dx = px - st.x, dz = pz - st.z, d = Math.hypot(dx, dz);
    if (d < 11) { targetYaw = Math.atan2(dx, dz) - st.ry; targetYaw = Math.atan2(Math.sin(targetYaw), Math.cos(targetYaw)); targetYaw = Math.max(-1.1, Math.min(1.1, targetYaw)); near = d < 8; }
  }
  a.yaw += (targetYaw - a.yaw) * 0.06; a.head.rotation.y = a.yaw * 0.8; a.body.rotation.y = a.yaw * 0.25;
  a.wave += ((near ? 1 : 0) - a.wave) * 0.08;
  a.armR.rotation.z = -0.15 - a.wave * (2.3 + Math.sin(t * 7) * 0.35); a.armR.rotation.x = 0;
  a.armL.rotation.z = 0.15; a.armL.rotation.x = -0.9 + Math.sin(t * 1.3) * 0.05;   // left hand rests on the counter
  a.head.rotation.x = Math.sin(t * 1.1) * 0.03;
  a.beam.rotation.z = Math.sin(t * 1.4) * 0.05;
}
