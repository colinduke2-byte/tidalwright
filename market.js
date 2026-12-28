// Tidewright market: the fish stall by the dock, the sell / upgrade / price-list panel, and sleeping in the hut.
// createMarket({ scene, world, state, camera, boat }) -> { update(dt, player), open(), close(), isOpen, stall, price(item), todayMult(id) }
import { pauseHold, pauseRelease } from './pause.js';   // the counted pause: take a hold, give it back
import * as THREE from 'three';
import { makeToonMaterial, PALETTE } from './shared.js';
import { cask, crate, goodsGeometry } from './key-hut.js';
import { lin } from './town-kit.js';
import { ALL_SPECIES, weightOf } from './sealife.js';
import { ZONE_PRICES, LOOT_PRICES } from './catch.js';
import { canBag } from './fight.js';   // what can be kept at all (release-only and aquarium fish never reach the bag)
import { LIVE_BONUS } from './galley.js';
import { visibleTabs, noteVisit, unlockAllTabs, grouped, groupOf } from './market-tabs-rules.js';   // which tabs a new player sees, and their groups
import { fishPic, toolPic, slotPic } from './shop-pics.js';   // a small picture of each fish
import { priceCell, buyButton, createConfirm, sellRow, leastFreshFirst, keepScroll, tabStep, stepId, walkButtons, focusFirst, decorateBuys, ensureShopCss, fmtCoins, createPurse, WALK_AWAY } from './shop-ui.js';   // Phase 14: the shared shop pieces
import { MARKET_TEXT as MT } from './shop-text.js';
import { POSTER_BY, supplyMult } from './cooking.js';   // Phase 14 (SH-05, SH-24): the posters' orders, and how much the market has of a fish
import { DAY_SECONDS } from './state.js';
import { isAction } from './controls-settings.js';   // the player's chosen keys
import { UI_SCALE_CSS, scalePx } from './ui-style.js';   // the panels' shared size rule
import { FIND_PRICES as CORAL_FINDS } from './regions/coral/trade.js';   // Phase 12 (2.4): what the far coral chain's stall sells (data only)
import { FIND_PRICES as NORTH_FINDS } from './regions/north/trade.js';   // Phase 13 (2.5): what Ravenhithe's stall sells (data only)
import { buildCharacterSteps, createAnimator } from './character.js';   // the fishmonger behind the counter
import { folkActs } from './folk-acts.js';
import { frameBudget } from './lod.js';
import { PADS as KEY_PADS } from './keyplan.js';   // the house's terrace: the stall keeps clear of its door (S-10, Phase 14)

// ---------------------------------------------------------------------------------------------
// PRICE TABLE (coins). A fish sells for (base + perKg * weight) * freshness * today's swing.
// Fish weights come from sealife (about 13 * length^3 kg for bony fish): sardine ~0.1 kg, snapper ~3 kg, tuna ~120 kg.
//   sardine  ~4    snapper ~30    tuna ~160-270 (the jackpot)    clownfish ~8
// A first trip (a few sardines and snappers) is worth 60-120, enough for the first upgrade or two. Upgrade prices
// (state.js) total about 8,700 coins: roughly 15 good trips, a few hours.
// ---------------------------------------------------------------------------------------------
export const PRICES = {
  sardine:   { base: 2,  perKg: 18 },
  clownfish: { base: 7,  perKg: 60 },
  snapper:   { base: 12, perKg: 6.5 },
  tuna:      { base: 35, perKg: 1.5 },
  ...ZONE_PRICES,   // Phase 3 zone species (catch.js)
  ...LOOT_PRICES,   // treasure found while diving (discoveries.js)
  ...CORAL_FINDS,   // Phase 12 (2.4): pandanus mats and pearl shell bought at Brightwater sell here (new ids only; nothing else changes)
  ...NORTH_FINDS,   // Phase 13 (2.5): stockfish, wool and tar bought at Ravenhithe sell here (new ids only; nothing else changes)
};
const FALLBACK_PRICE = { base: 5, perKg: 1 };   // any species not listed above
const SWING = 0.15;                              // daily price swing: +/- 15% per species
const SELL_FROM_HOLD_RADIUS = 30;                // m from the dock

/** Phase 14 (B-01): the species on the Price list are the ones this market buys: any that can be kept in the bag (fight.js canBag:
 *  not protected, release-only or aquarium) and that the stall does not refuse (cooking.js state.unsellable). Crabs, lobsters and
 *  squid from the pots are on it; clownfish, morays and sharks, which are measured and let go, are not. */
export const priceListSpecies = (unsellable = null) => ALL_SPECIES.filter((s) => !s.protect && canBag(s) && !(unsellable && unsellable({ speciesId: s.id })));
const typicalKg = (sp) => weightOf(sp, sp.length);
/** A find or treasure (bought at a stall or found diving), not a fish: sold on its own rows, never with "Sell all the fish". */
export const isFind = (f) => !!f && (!!f.loot || f.method === 'found');
/** Phase 14 (SH-05): the words for an order or a job that is waiting for this fish or find, or '' when none is. Reads the
 *  Gullhaven posters taken (state.g.cook.orders.act) and the job boards' jobs (state.g.town.m.act). Pure. */
export function wantedFor(item, g) {
  if (!item || !g) return '';
  const day = g.day | 0, c = g.cook, m = g.town && g.town.m;
  if (c && c.orders && Array.isArray(c.orders.act)) for (const o of c.orders.act) {
    const P = o && POSTER_BY[o.id]; if (!P || (o.due != null && o.due < day)) continue;
    if ((P.want.fish && P.want.fish === item.speciesId) || (P.want.loot && P.want.loot === item.speciesId)) return MT.wantedOrder(P.who);
  }
  if (m && Array.isArray(m.act)) for (const j of m.act) {
    if (!j || (j.due != null && j.due < day)) continue;
    if ((j.sp && j.sp === item.speciesId) || (j.loot && 'loot-' + j.loot === item.speciesId)) return MT.wantedJob(String(j.title || '').replace(/\.$/, ''));
  }
  return '';
}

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
// The daily swing of species (or line) id on a day: 1 +/- SWING, the same for every player. Pure: a region's stall (Phase 12,
// regions/coral/trade.js daySwing) swings by this same rule, and tests/region/coral-trade.mjs checks the two agree.
const hashStr = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export function todayMultOf(id, day) {
  let s = (Math.imul(day + 17, 374761393) + Math.imul(hashStr(id), 668265263)) >>> 0;
  s = Math.imul(s ^ (s >>> 13), 1274126177) >>> 0; s = (s ^ (s >>> 16)) >>> 0;
  return 1 - SWING + 2 * SWING * (s / 4294967296);
}

export function createMarket({ scene, world, state, camera, boat }) {
  // ---- prices -------------------------------------------------------------------------------
  const todayMult = (id, day = state.g.day) => todayMultOf(id, day);
  let listed = null; const BOUGHT = () => (listed ||= priceListSpecies(state.unsellable));   // after cooking.js has set state.unsellable
  function bestSpeciesToday() { let best = null, bm = -1; for (const sp of BOUGHT()) { const m = todayMult(sp.id); if (m > bm) { bm = m; best = sp.id; } } return best; }
  const priceOf = (item) => {
    const p = PRICES[item.speciesId] ?? FALLBACK_PRICE;
    // a fish alive in the boat's livewell sells for a fifth more (galley.js LIVE_BONUS)
    return Math.max(1, Math.round((p.base + p.perKg * item.weight) * state.freshness(item) * todayMult(item.speciesId) * (state.isLive && state.isLive(item) ? LIVE_BONUS : 1) * (state.valueMult ? state.valueMult(item, 'home') : 1)));   // cooking.js: supply, reputation, preserving
  };

  // ---- the stall ----------------------------------------------------------------------------
  const dock = world.dock;
  const stall = placeStall();
  const stallGroup = new THREE.Group(); stallGroup.name = 'market-stall';
  scene.add(stallGroup);
  const anim = buildStall(stallGroup, stall, world.groundAt);
  // Performance: the stall is ~160 small meshes; merge them into one vertex-coloured mesh per moving part (the static
  // stall, the shopkeeper's body, head and arms, the scale beam and pans): ~10 draw calls instead of ~160, same look.
  const keeper = createKeeper(scene, stallGroup, stall, anim.floor); let soldHere = false;
  mergeStall(stallGroup, [anim.beam, ...anim.beam.children.filter((o) => o.isGroup)]);
  const STALL_HIDE = 300;   // m from the camera: the stall is a few metres across, nothing to see beyond this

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
    // The constraints relax in passes (free space around it, then height band, then reach) so the stall always lands on
    // fairly flat ground near the dock instead of falling back to a fixed spot on the hillside.
    const rx = dock.x, rz = dock.zroot + 2;
    const hp = KEY_PADS.find((q) => q.id === 'house'), houseDoor = hp ? { x: hp.x + Math.sin(hp.ry) * (hp.d / 2 + 0.5), z: hp.z + Math.cos(hp.ry) * (hp.d / 2 + 0.5) } : { x: 1e9, z: 1e9 };
    const clear = (x, z, pad) => {
      for (const o of world.obstacles) if (Math.hypot(x - o.x, z - o.z) < o.r + (o.r > 0.25 ? pad : pad * 0.5)) return false;
      for (const b of world.boxes) if (!b.market && Math.hypot(x - b.x, z - b.z) < Math.max(b.hw, b.hd) + pad) return false;
      if (world.hut && Math.hypot(x - world.hut.x, z - world.hut.z) < 7) return false;
      if (world.fire && Math.hypot(x - world.fire.x, z - world.fire.z) < 5) return false;
      if (Math.hypot(x - houseDoor.x, z - houseDoor.z) < 7) return false;   // room in front of the house's door and porch (S-10)
      return true;
    };
    let overall = null, os = Infinity;
    const FOOT = [[-2, -1.2], [2, -1.2], [-2, 1.2], [2, 1.2], [0, 2.6], [-1.5, 4], [1.5, 4], [0, 5]];
    const PASSES = [[3.4, 1.1, 3.2, 17, 14], [2.4, 0.9, 3.6, 22, 18], [1.6, 0.8, 4.2, 28, 22], [0.9, 0.7, 5.0, 34, 26]];
    for (const [pad, minH, maxH, maxD, depth] of PASSES) {
      let best = null, bs = Infinity;
      for (let x = rx - maxD; x <= rx + maxD; x += 1) for (let z = rz - 10; z <= rz + depth; z += 1) {
        const d = Math.hypot(x - rx, z - rz); if (d < 5.5 || d > maxD) continue;
        const ry = Math.atan2(rx - x, rz - z), c = Math.cos(ry), s = Math.sin(ry);
        let lo = Infinity, hi = -Infinity;
        for (const [lx, lz] of [[-2.2, -1.4], [2.2, -1.4], [-2.2, 1.4], [2.2, 1.4], [0, 0], [0, 3], [-3.4, 0], [3.4, 0]]) {
          const h = world.groundAt(x + lx * c + lz * s, z - lx * s + lz * c); lo = Math.min(lo, h); hi = Math.max(hi, h);
        }
        if (lo < minH || hi > maxH) continue;
        let free = true;   // the whole footprint and the space in front of the counter, not just the centre
        for (const [lx, lz] of FOOT) if (!clear(x + lx * c + lz * s, z - lx * s + lz * c, pad * 0.6)) { free = false; break; }
        if (!free || !clear(x, z, pad)) continue;
        const score = (hi - lo) * 6 + d * 0.25;
        if (score < bs) { bs = score; best = { x, z, ry }; }
      }
      if (best && bs < 9) return best;
      if (best && bs < os) { os = bs; overall = best; }
    }
    return overall || { x: rx - 8, z: rz + 3, ry: Math.atan2(8, -3) };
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
    if (sleeping) return;
    if (window.__tw && window.__tw.coophome && window.__tw.coophome.sleepGate('bed', sleep)) { close(); return; }   // co-op: everyone turns in first (coophome.js)
    sleeping = true; close();
    pauseHold(state, 'market-sleep', () => sleeping);
    document.body.appendChild(fade); void fade.offsetWidth; fade.style.opacity = '1';
    setTimeout(() => {
      state.sleep();
      card.innerHTML = `<b>Day ${state.g.day}</b><span>You slept until ${state.clockText().split(', ')[1]}. Game saved.</span>`;
      card.style.opacity = '1';
      setTimeout(() => {
        card.style.opacity = '0'; fade.style.opacity = '0';
        setTimeout(() => { fade.remove(); pauseRelease(state, 'market-sleep'); sleeping = false; }, 900);
      }, 1800);
    }, 800);
  }

  // ---- panel --------------------------------------------------------------------------------
  injectCss(); ensureShopCss();
  const root = el('div', 'twm-root');
  root.innerHTML = '<div class="twm-panel" role="dialog" aria-label="Fish market"></div>';
  const panel = root.firstChild;
  let isOpen = false, tab = 'sell', note = '', noteBad = false, unsub = null, pricesAll = false, drawnTab = '';
  const lastInGroup = {};   // the tab last looked at in each group (SH-03): a group button goes back to it
  const confirm = createConfirm();   // shop-ui.js: purchases of 500 coins or more take a second press (SH-04)
  let undo = null;   // the last sale, for a short while: { items: [[item, where]], coins, cook, stats, until } (SH-05)
  const UNDO_MS = 10000, purse = createPurse();
  // Extra tabs other modules add with market.addTab({ id, label, render() -> html, act(a, data) -> { note, bad } | undefined })
  // (fishing.js adds the tackle shop). Their buttons use data-act values of their own.
  const extraTabs = [];

  for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev !== 'wheel' ? undefined : true });
  root.addEventListener('keydown', (e) => e.stopPropagation());
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      if (b.disabled) return;
      // another module's tab: a Buy of 500 coins or more waits for a second press (decorateBuys marked it with data-price)
      if (b.dataset.price && extraTabs.some((x) => x.id === tab)) { if (!confirm.ask(b.dataset.key, +b.dataset.price)) { note = ''; return render(); } }
      else if (b.dataset.act !== 'buy') confirm.clear();
      act(b.dataset.act, b.dataset); return;
    }
    if (e.target === root) close();
  });
  // While open, swallow game keys (keyup still passes so held keys release). Esc and E close. [ and ] (or Page Up and Page Down)
  // change tab, the arrow keys walk the buttons (SH-12).
  window.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.target && e.target.tagName === 'INPUT') { if (e.code === 'Escape' && !e.repeat) { close(); e.preventDefault(); } return; }   // typing in a text field (the pet's name): the field gets its keys, the game never does (root stops them)
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
    if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
    else if (tabStep(e)) { e.preventDefault(); const ids = flatTabs(); const next = stepId(ids, tab, tabStep(e)); if (next !== tab) { act('tab', { tab: next }); panel.querySelector('.twm-tabs button.on')?.focus({ preventScroll: true }); } }
    else if (/^Arrow(Up|Down|Left|Right)$/.test(e.code)) { e.preventDefault(); walkButtons(panel, e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1); }
    e.stopImmediatePropagation();
  }, true);

  function open() {
    if (isOpen || sleeping) return;
    isOpen = true; pauseHold(state, 'market', () => isOpen); tab = 'sell'; note = ''; noteBad = false; undo = null; confirm.clear(); purse.set(state.g.money);
    noteVisit(state.g);   // market-tabs-rules.js: visits help unlock the later tabs
    document.body.appendChild(root); render(); state.save();
    focusFirst(panel, '[data-act="sell-all"]') || focusFirst(panel, '.twm-tabs button.on');   // SH-12: the keyboard starts on what you came for, or on the current tab
    unsub = state.on('change', () => { if (isOpen) render(); });
  }
  function close() {
    if (!isOpen) return; isOpen = false; if (soldHere) { soldHere = false; keeper.bye(); } root.remove(); pauseRelease(state, 'market'); if (unsub) { unsub(); unsub = null; } undo = null; confirm.clear();
  }

  const boatAtDock = () => {
    if (!boat || !boat.position) return false;
    const z = Math.min(dock.zroot, Math.max(dock.zend, boat.position.z));
    return Math.hypot(boat.position.x - dock.x, boat.position.z - z) <= SELL_FROM_HOLD_RADIUS;
  };

  // sale groups: one row per species per place. A find or treasure (not a fish) is marked `find`; a species an order or a job is
  // waiting for carries `wanted` (the words), and neither goes in "Sell all the fish" (SH-05).
  function groups() {
    const out = [], fromHold = boatAtDock();
    for (const where of fromHold ? ['bag', 'hold'] : ['bag']) {
      const m = new Map();
      for (const f of state.g[where]) {
        if (state.unsellable && state.unsellable(f)) continue;   // cooking.js: release-only fish (the catch register pays for them)
        let g = m.get(f.speciesId);
        if (!g) { g = { where, id: f.speciesId, name: f.name, items: [], kg: 0, value: 0, fresh: 0, live: 0, find: isFind(f), wanted: wantedFor(f, state.g) }; m.set(f.speciesId, g); out.push(g); }
        if (state.isLive && state.isLive(f)) g.live++;
        g.items.push(f); g.kg += f.weight; g.value += priceOf(f); g.fresh += state.freshness(f);
      }
    }
    for (const g of out) g.fresh /= g.items.length;
    return out;
  }
  function sell(items) {
    if (!items.length) return;
    let total = 0; for (const f of items) total += priceOf(f);
    const c = state.g.cook, before = {
      items: items.map((f) => [f, state.g.bag.includes(f) ? 'bag' : 'hold']), coins: total,
      cook: c && c.mk ? JSON.stringify({ mk: c.mk.home ?? null, sold: c.sold ? c.sold.home ?? null : null, rep: c.rep ? c.rep.home ?? null : null }) : null,
      stats: [state.g.stats.sold ?? 0, state.g.stats.earned ?? 0],
    };
    state.emit('sold', items, 'home', total);   // cooking.js: moving prices and reputation
    soldHere = true; const ids = items.map((f) => f.id), n = state.removeFish(ids);
    state.addMoney(total);
    const st = state.g.stats; st.sold = (st.sold ?? 0) + n; st.earned = (st.earned ?? 0) + total;
    const finds = items.filter(isFind).length;
    note = MT.sold(n, finds === n ? (n === 1 ? 'find' : 'finds') : finds ? 'things' : 'fish', total); noteBad = false;
    undo = { ...before, until: performance.now() + UNDO_MS };
    setTimeout(() => { if (undo && performance.now() >= undo.until) { undo = null; if (isOpen) render(); } }, UNDO_MS + 50);
    state.save();
  }
  /** Put the last sale back: the catch where it was, the coins out, and the market's supply and reputation as they were. */
  function undoSale() {
    const u = undo; undo = null; if (!u || performance.now() > u.until) return;
    if (state.g.money < u.coins) { note = MT.cannotUndo; noteBad = true; return; }
    state.addMoney(-u.coins);
    for (const [f, where] of u.items) if (!state.g.bag.includes(f) && !state.g.hold.includes(f)) state.g[where].push(f);
    const c = state.g.cook;
    if (u.cook && c) { const s = JSON.parse(u.cook); for (const k of ['mk', 'sold', 'rep']) { if (!c[k]) continue; if (s[k] == null) delete c[k].home; else c[k].home = s[k]; } }
    [state.g.stats.sold, state.g.stats.earned] = u.stats;
    note = MT.undone(u.coins); noteBad = false; state.emit('change'); state.save();
  }

  function act(a, d) {
    if (a !== 'undo' && a !== 'tab' && a !== 'group') undo = null;
    if (a === 'close') return close();
    if (a === 'tab') { tab = d.tab; lastInGroup[groupOf(tab)] = tab; note = ''; confirm.clear(); return render(); }
    if (a === 'group') { const ids = flatTabs(); const want = lastInGroup[d.group]; tab = want && ids.includes(want) ? want : ids.find((id) => groupOf(id) === d.group) || tab; note = ''; confirm.clear(); return render(); }
    if (a === 'undo') { undoSale(); return render(); }
    if (a === 'prices-all') { pricesAll = !pricesAll; return render(); }
    if (a === 'sell-one') {
      const g = groups().find((x) => x.where === d.where && x.id === d.id);
      if (g) sell([leastFreshFirst(g.items, state.freshness)[0]]);
      return render();
    }
    if (a === 'sell-group') { const g = groups().find((x) => x.where === d.where && x.id === d.id); if (g) sell(g.items); return render(); }
    if (a === 'sell-all') { sell(bulk(groups()).items); return render(); }   // one press: Undo puts it all back
    if (a === 'buy' && d.up) {
      const nx = state.nextUpgrade(d.up);
      if (nx && state.g.money >= nx.price && !confirm.ask(d.key, nx.price)) { note = ''; return render(); }   // SH-04: a big one waits for the second press
      const r = state.buyUpgrade(d.up); const U = state.UPGRADES[d.up]; note = r.ok ? `Bought: ${U.levels[state.upgradeLevel(d.up)]}.` : r.reason; noteBad = !r.ok; return render();
    }
    const xt = extraTabs.find((x) => x.id === tab);
    if (xt && xt.act) { const r = xt.act(a, d); if (r) { note = r.note ?? ''; noteBad = !!r.bad; } return render(); }
  }
  /** What "Sell all the fish" sells: every fish row's fish except those an order or job is waiting for; finds never. */
  function bulk(gs) {
    const items = [], kept = []; let coins = 0;
    for (const g of gs) {
      if (g.find) continue;
      for (const f of g.items) { if (g.wanted) kept.push(f); else { items.push(f); coins += priceOf(f); } }
    }
    return { items, kept, coins };
  }

  // The tabs showing now, in group order (market-tabs-rules.js), and their labels.
  function tabList() { return [['sell', 'Sell'], ['upgrades', MT.tabs.upgrades], ['prices', 'Price list'], ['sailhold', MT.tabs.sailhold], ...extraTabs.map((x) => [x.id, MT.tabs[x.id] || x.label])]; }
  function shownIds() { return visibleTabs(tabList().map((t) => t[0]), state.g, tab).ids; }
  function flatTabs() { return grouped(shownIds()).flatMap(([, ids]) => ids); }

  function render() {
    if (!isOpen) return;
    const focusKey = document.activeElement?.dataset?.key;
    const fromHold = boatAtDock();
    const labels = new Map(tabList());
    // A new player sees the essentials only; the rest appear as they are earned and then stay (market-tabs-rules.js). They sit in
    // five groups: a row of groups, and under it the tabs of the group in use (SH-03).
    const gr = grouped(shownIds()), cur = groupOf(tab), inGroup = (gr.find(([g]) => g === cur) || [cur, [tab]])[1];
    lastInGroup[cur] = tab;
    const xt = extraTabs.find((x) => x.id === tab);
    let body = '';
    if (tab === 'sell') body = renderSell(fromHold); else if (tab === 'upgrades') body = renderUpgrades(['rod', 'bag']); else if (tab === 'sailhold') body = renderUpgrades(['sails', 'hold']); else if (xt) body = xt.render(); else body = renderPrices();
    const noteHtml = note ? `<div class="twm-note${noteBad ? ' bad' : ''}" role="status">${esc(note)}${undo && tab === 'sell' ? ` <button data-act="undo" data-key="undo">${esc(MT.undo)}</button>` : ''}</div>` : '';
    keepScroll(panel, '.twm-body', () => {
      panel.innerHTML = `<div class="twm-head"><div><b>${esc(MT.titles[cur] || MT.titles.sell)}</b><span>${esc(state.clockText())}</span></div>
      <div class="twm-money">${fmtCoins(state.g.money)} coins</div><button class="twm-x" data-act="close" aria-label="Close" data-key="x">Esc</button></div>
      <div class="twm-groups" role="tablist" aria-label="Groups">${gr.map(([g]) => `<button role="tab" aria-selected="${g === cur}" class="${g === cur ? 'on' : ''}" data-act="group" data-group="${g}" data-key="gr-${g}">${esc(MT.groups[g] || g)}</button>`).join('')}<span class="twm-keys">${esc(MT.keysHint)}</span></div>
      <div class="twm-tabs" role="tablist">${inGroup.map((k) => `<button role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}" data-act="tab" data-tab="${k}" data-key="t-${k}">${esc(labels.get(k) || k)}</button>`).join('')}</div>
      <div class="twm-body">${body}</div>${noteHtml}`;
      if (xt) decorateBuys(panel.querySelector('.twm-body'), state.g.money, { confirm });   // SH-06 and SH-04 for the tabs other modules write
    }, drawnTab === tab);   // SH-08: a click keeps the list where it was; a new tab starts at the top
    drawnTab = tab;
    purse.show(panel.querySelector('.twm-money'), state.g.money);
    if (focusKey) (panel.querySelector(`[data-key="${CSS.escape(focusKey)}"]`) || panel.querySelector('.twm-tabs button.on'))?.focus({ preventScroll: true });   // (a button that is gone, as after a sale: the tab, so the keys go on from there)
  }

  function renderSell(fromHold) {
    const gs = groups(), best = bestSpeciesToday(), fish = gs.filter((g) => !g.find), finds = gs.filter((g) => g.find);
    const mk = state.g.cook && state.g.cook.mk && state.g.cook.mk.home, now = (state.g.day | 0) + (state.g.time || 0) / DAY_SECONDS;
    const row = (g) => {
      const n = g.items.length, mult = todayMult(g.id), pct = Math.round((mult - 1) * 100), sm = g.find || !mk ? 1 : supplyMult(mk, g.id, now);
      const sub = g.find ? `${fmtKg(g.kg)}` : `${fmtKg(g.kg)} · freshness ${Math.round(g.fresh * 100)}% · today ${pct >= 0 ? '+' : ''}${pct}%${sm < 0.99 ? ` · ${esc(MT.plenty(Math.round((1 - sm) * 100)))}` : ''}${g.live ? ` · ${g.live === n ? 'all' : g.live} alive, +20%` : ''}`;
      return sellRow({ pic: g.find ? '' : fishPic(g.id), key: g.where + g.id, name: g.name, n, where: `in the ${g.where === 'bag' ? 'bag' : 'boat hold'}`, sub, tag: g.wanted, value: g.value, best: g.id === best,
        badge: g.id === best ? 'Today\'s best price' : '', data: { where: g.where, id: g.id } });
    };
    let h = '';
    if (!gs.length) h += `<p class="twm-empty">You have no fish to sell. Catch some with the rod or the spear, then come back.</p>`;
    if (fish.length) {
      h += `<div class="twm-rows">${fish.map(row).join('')}</div>`;
      const B = bulk(fish);
      if (!B.items.length) h += `<p class="twm-hint">${esc(MT.noFishToSell)}</p>`;
      else h += `<div class="twm-foot"><span>${esc(MT.footer(B.items.length, fmtCoins(B.coins)))}${B.kept.length ? ` · ${esc(MT.keptBack(B.kept.length))}` : ''}${finds.length ? ` ${esc(MT.findsKept)}` : ''}</span><button class="go" data-act="sell-all" data-key="all">${esc(MT.sellAllFish)}</button></div>`;
    }
    if (finds.length) h += `<h4 class="twm-sub">${esc(MT.findsHead)}</h4><div class="twm-rows">${finds.map(row).join('')}</div>${fish.length ? '' : `<p class="twm-hint">${esc(MT.findsHint)}</p>`}`;
    if (!fromHold) h += `<p class="twm-hint">${state.g.hold.length ? 'Bring the boat to the dock to sell from the hold.' : 'Bring the boat to the dock to sell from the hold (it is empty now).'}</p>`;
    return h;
  }

  function statAt(k, level, stat) {
    const g = state.g.upgrades, was = g[k]; g[k] = level; const v = state.stat(stat); g[k] = was; return v;
  }
  function renderUpgrades(keys) {
    let h = '<div class="twm-rows">';
    for (const k of keys) {
      const U = state.UPGRADES[k], lv = state.upgradeLevel(k), nx = state.nextUpgrade(k);
      const lines = IMPROVES[k].map(([label, stat, kind]) => {
        const cur = statAt(k, lv, stat);
        return nx ? `${label} <b>${fmtStat(cur, kind)}</b> &rarr; <b class="up">${fmtStat(statAt(k, nx.level, stat), kind)}</b>` : `${label} <b>${fmtStat(cur, kind)}</b> (best)`;
      }).join('<br>');
      h += `<div class="twm-row">${UPGRADE_PIC[k]?.() || ''}<div class="twm-name"><b>${esc(U.name)}</b> <small>level ${lv + 1} of ${U.levels.length}: ${esc(U.levels[lv])}</small>
        <span>${nx ? `Next: ${esc(nx.name)}<br>` : ''}${lines}</span></div>
        ${nx ? priceCell(nx.price, state.g.money) + buyButton({ price: nx.price, money: state.g.money, key: `b-${k}`, data: { act: 'buy', up: k }, confirm }) : '<div class="twm-val dim">Maxed</div>'}</div>`;
    }
    return h + '</div>';
  }

  function renderPrices() {
    const best = bestSpeciesToday(), all = BOUGHT(), caught = state.g.stats && state.g.stats.best ? state.g.stats.best : {};
    const mine = all.filter((sp) => caught[sp.id] != null), showAll = pricesAll || !mine.length;
    const rows = (showAll ? all : mine).map((sp) => {
      const p = PRICES[sp.id] ?? FALLBACK_PRICE, m = todayMult(sp.id), kg = typicalKg(sp);
      return { sp, p, pct: Math.round((m - 1) * 100), kg, typical: Math.max(1, Math.round((p.base + p.perKg * kg) * m)) };
    }).sort((a, b) => b.typical - a.typical);   // SH-18: the best paid first
    let h = `<p class="twm-hint top">Today is day ${state.g.day}. Prices change a little every day. A fish loses value as it gets old: it is at full price for half a day, then drops to 40% over two days.</p>`;
    if (mine.length) h += `<div class="twm-foot top"><span>${esc(showAll ? MT.pricesAllHead(all.length) : MT.pricesCaught(mine.length))}</span><button data-act="prices-all" data-key="pa">${esc(showAll ? MT.pricesMine : MT.pricesAll(all.length))}</button></div>`;
    h += '<div class="twm-rows">';
    for (const r of rows) {
      h += `<div class="twm-row${r.sp.id === best ? ' best' : ''}" title="${esc(MT.formula(r.p.base, r.p.perKg))}">${fishPic(r.sp.id)}<div class="twm-name"><b>${esc(r.sp.name)}</b> ${r.sp.id === best ? '<em>Today\'s best price</em>' : ''}
        <span>${esc(MT.today(r.pct))}</span></div>
        <div class="twm-val">${fmtCoins(r.typical)}<small> coins for a typical ${fmtKg(r.kg)} fish, fresh</small></div></div>`;
    }
    return h + '</div><p class="twm-hint">Prices shown are what this market pays. They are made up for the game, not real fish prices.</p>';
  }

  // ---- per-frame ----------------------------------------------------------------------------
  let t = 0;
  function update(dt, player) {
    t += dt;
    let far = false, d = 0;
    if (camera) {
      d = Math.hypot(camera.position.x - stall.x, camera.position.z - stall.z); far = d > STALL_HIDE;
      if (stallGroup.visible === far) stallGroup.visible = !far;
    }
    const p = player && player.position; if (p && isOpen && Math.hypot(p.x - front.x, p.z - front.z) > WALK_AWAY) close();
    if (far) return;
    anim.beam.rotation.z = Math.sin(t * 1.4) * 0.05; keeper.update(dt, t, d, p ? p.x : null, p ? p.z : null);
  }

  return { update, open, close, sleep, get isOpen() { return isOpen; }, get sleeping() { return sleeping; }, stall: { x: stall.x, z: stall.z, ry: stall.ry, front },
    price: priceOf, todayMult, groups, groupOf, get keeper() { return keeper.rig; },
    /** The ids of the tabs showing now (the rest are still to be earned), in group order. */
    tabIds() { return flatTabs(); },
    /** The tab and group in use (tests). */
    get tab() { return tab; },
    /** Show every tab from now on (tests, and anyone who wants them all). */
    unlockAll() { unlockAllTabs(state.g, ['sailhold', ...extraTabs.map((x) => x.id)]); if (isOpen) render(); },
    addTab(x) { if (x && x.id && !extraTabs.some((e) => e.id === x.id)) { extraTabs.push(x); if (isOpen) render(); } } };
}

// ---------------------------------------------------------------------------------------------
// helpers
const UPGRADE_PIC = { rod: () => toolPic('rod'), bag: () => toolPic('bag'), sails: () => slotPic('rig'), hold: () => slotPic('deck') };
function fmtKg(kg) { return kg >= 10 ? `${Math.round(kg)} kg` : kg >= 1 ? `${kg.toFixed(1)} kg` : `${Math.round(kg * 1000)} g`; }
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function el(tag, cls) { const e = document.createElement(tag); e.className = cls; return e; }

function injectCss() {
  if (document.getElementById('twm-css')) return;
  const s = document.createElement('style'); s.id = 'twm-css';
  s.textContent = UI_SCALE_CSS + scalePx(`
.twm-root{position:fixed;inset:0;z-index:50;display:flex;align-items:flex-start;justify-content:center;background:rgba(3,14,22,.35);font:13.5px/1.35 system-ui,sans-serif;color:#eaf7ff;
  padding:max(12px,env(safe-area-inset-top),calc(50vh - 320px)) max(12px,env(safe-area-inset-right)) max(12px,env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.twm-panel{box-sizing:border-box;width:min(640px,100%);max-height:min(640px,100%);display:flex;flex-direction:column;background:rgba(8,30,46,.9);border:1px solid rgba(190,230,255,.18);border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden;backdrop-filter:blur(6px)}
.twm-head{display:flex;align-items:center;gap:14px;padding:12px 14px;border-bottom:1px solid rgba(190,230,255,.12)}
.twm-head>div:first-child{flex:1}.twm-head b{font-size:16px}.twm-head span{margin-left:10px;color:#a9cbe0;font-size:12.5px}
.twm-money{color:#ffd27a;font-weight:600;font-size:15px}
.twm-panel button{font:inherit;color:#eaf7ff;background:rgba(190,230,255,.12);border:1px solid rgba(190,230,255,.2);border-radius:8px;padding:6px 11px;cursor:pointer}
.twm-panel button:hover{background:rgba(190,230,255,.22)}.twm-panel button:focus-visible{outline:2px solid #ffd27a;outline-offset:1px}
.twm-panel button.go{background:#ffd27a;border-color:#ffd27a;color:#2a1c00;font-weight:600}.twm-panel button.go:hover{background:#ffe19c}
.twm-panel button[hidden]{display:none}
.twm-x{padding:4px 9px!important;font-size:12px;color:#a9cbe0!important}
.twm-groups{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:10px 14px 0}.twm-groups button{border-radius:16px;padding:5px 14px;font-weight:600}.twm-groups button.on{background:#ffd27a;border-color:#ffd27a;color:#2a1c00}
@media (pointer:coarse){.twm-panel .twm-keys{display:none}}.twm-keys{margin-left:auto;color:#7f9fb4;font-size:11.5px}
.twm-tabs{display:flex;flex-wrap:wrap;gap:6px;padding:8px 14px 0}.twm-tabs button{border-radius:8px 8px 0 0;border-bottom:none;background:transparent}.twm-tabs button.on{background:rgba(255,210,122,.18);color:#ffd27a;border-color:rgba(255,210,122,.4)}
.twm-body{padding:12px 14px;overflow-y:auto;overflow-x:hidden;flex:1 1 auto;min-height:0;overscroll-behavior:contain;border-top:1px solid rgba(190,230,255,.12)}
.twm-rows{display:flex;flex-direction:column;gap:8px}
.twm-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:8px;background:rgba(190,230,255,.07)}
.twm-row.best{box-shadow:inset 0 0 0 1px rgba(255,210,122,.55);background:rgba(255,210,122,.1)}
.twm-name{flex:1;min-width:0}.twm-name small{color:#a9cbe0;margin-left:4px}.twm-name span{display:block;color:#a9cbe0;font-size:12.5px;margin-top:2px}
.twm-name em{font-style:normal;color:#2a1c00;background:#ffd27a;border-radius:6px;font-size:11.5px;padding:1px 6px;margin-left:6px}
.twm-name .up,.up{color:#9cf0b4}
.twm-val{color:#ffd27a;font-weight:600;font-size:15px;text-align:right;min-width:70px}.twm-val small{display:block;color:#a9cbe0;font-weight:400;font-size:11.5px}.twm-val.dim{color:#a9cbe0}
.twm-foot{position:sticky;bottom:-12px;padding:8px 0 10px;background:linear-gradient(rgba(9,33,50,0),rgba(9,33,50,.97) 10px)}
.twm-foot,.twm-confirm{display:flex;align-items:center;gap:10px;margin-top:12px;justify-content:flex-end}.twm-foot span,.twm-confirm span{flex:1;color:#a9cbe0}.twm-confirm span{color:#eaf7ff}.twm-confirm b{color:#ffd27a}
.twm-sub{margin:14px 0 6px;font-size:13px;font-weight:600;color:#a9cbe0}.twm-foot.top{position:static;margin:0 0 10px;padding:0;background:none}
.twm-note button{margin-left:10px;padding:2px 10px}
.twm-hint{color:#a9cbe0;font-size:12.5px;margin:12px 0 0}.twm-hint.top{margin:0 0 10px}.twm-empty{color:#a9cbe0;margin:8px 0}
.twm-note{padding:8px 14px;background:rgba(156,240,180,.12);color:#9cf0b4;border-top:1px solid rgba(190,230,255,.12)}.twm-note.bad{background:rgba(255,140,120,.14);color:#ffb3a3}
.twm-fade{position:fixed;inset:0;z-index:60;background:#000;opacity:0;transition:opacity .8s ease;display:flex;align-items:center;justify-content:center;font:system-ui,sans-serif;color:#eaf7ff}
.twm-card{opacity:0;transition:opacity .6s ease;text-align:center}.twm-card b{display:block;font-size:44px;font-weight:600;letter-spacing:.02em}.twm-card span{display:block;margin-top:8px;color:#a9cbe0;font-size:14px}
@media (max-width:520px){.twm-row{flex-wrap:wrap}.twm-name{flex-basis:100%}}
.twm-head,.twm-groups,.twm-tabs,.twm-note{flex:none}
@media (max-width:520px){.twm-keys{display:none}}
`);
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
  // on sloping ground the floor is a deck on posts (with steps down at the front), not a solid block
  const deckTop = floor - 0.07;
  box('#7d5836', 0, deckTop - 0.12, 0, 4.1, 0.24, 2.7);
  for (const [px, pz] of [[-1.9, -1.2], [1.9, -1.2], [-1.9, 1.2], [1.9, 1.2], [0, -1.2], [0, 1.2]]) {
    const g0 = gnd(px, pz) - 0.3, hgt = deckTop - 0.2 - g0; if (hgt > 0.05) cyl(WOOD_D, px, g0 + hgt / 2, pz, 0.09, hgt);
  }
  { const gf = gnd(0, 2.2), rise = deckTop - gf; const n = Math.max(0, Math.min(6, Math.round(rise / 0.22)));
    for (let i = 0; i < n; i++) { const y = deckTop - (i + 1) * rise / (n + 1); box(i % 2 ? WOOD : WOOD_L, 0, y, 1.5 + i * 0.28, 1.4, 0.06, 0.3); }
    if (n > 0) for (const sx of [-0.72, 0.72]) box(WOOD_D, sx, (deckTop + gf) / 2 - 0.1, 1.35 + n * 0.14, 0.06, Math.max(0.1, rise), 0.06 + n * 0.28); }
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
  add(goodsGeometry((P) => { const y = floor - 0.14, a = lin('#b88a56'), b = lin('#95693f'); crate(P, 2.9, y, 0.3, 0.9, 0.5, 0.65, 0.2, a, 2); crate(P, 2.85, y + 0.5, 0.35, 0.9, 0.5, 0.65, -0.15, b, 4); crate(P, 2.6, y, -0.6, 0.9, 0.5, 0.65, 0.5, a, 6); cask(P, -2.9, y, 0.1, 0.4, 0.76, lin('#4a7d98'), lin('#2a4a5c'), 7, 14); }), '#ffffff', 0, 0, 0, 1, 1, 1);   // (key-hut.js; their colours are their own)
  fishMesh(root, '#6a8fb0', '#e6eef2', 0.38, 2.9, floor + 1.17 - 0.14, 0.3, 0.4, add);
  fishMesh(root, '#d94f3d', '#f2b8a8', 0.36, 2.55, floor + 0.62 - 0.14, -0.6, 1.5, add);
  // signboard on two posts, readable from both sides
  const sign = new THREE.Group(); sign.position.set(-2.75, 0, 1.75); sign.rotation.y = 0.18; root.add(sign);
  const sg = gnd(-2.75, 1.75), sy = sg + 1.25;
  for (const x of [-0.91, 0.91]) { cyl(WOOD_D, x, (sg + sy) / 2, 0, 0.065, sy - sg + 0.76, sign); cyl(WOOD, x, sy + 0.4, 0, 0.085, 0.05, sign); }   // the board hangs between them: neither stands before it on one side
  for (const y of [-0.33, 0.33]) box(WOOD_D, 0, sy + y, 0, 1.76, 0.07, 0.1, sign);
  const tex = signTexture(), sm = makeToonMaterial({ color: 0xffffff, key: 'mkt-sign' }); sm.map = tex;
  box(WOOD, 0, sy, 0, 1.7, 0.6, 0.07, sign);
  for (const side of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), sm); p.position.set(0, sy, side * 0.04); p.rotation.y = side > 0 ? 0 : Math.PI; sign.add(p); }
  // lantern
  cyl('#3b3b40', 1.95, floor + 2.15, 1.25, 0.02, 0.3, root); const lan = box('#ffd27a', 1.95, floor + 1.95, 1.25, 0.16, 0.2, 0.16); lan.material = new THREE.MeshBasicMaterial({ color: 0xffd27a }); lan.castShadow = false;

  return { beam, floor };
}

// Merge every plain toon mesh under `group` into one vertex-coloured mesh per "pivot" (the stall root or one of the
// animated groups), in that pivot's local space. Textured and unlit meshes (sign face, lantern glass) stay as they are.
const mergedMat = makeToonMaterial({ vertexColors: true, key: 'mkt-merged' });
const _mm = new THREE.Matrix4(), _nm = new THREE.Matrix3(), _v = new THREE.Vector3();
function mergeStall(group, pivots) {
  const pivotSet = new Set(pivots), buckets = new Map(), drop = [];
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh || o.material.map || !o.material.color || o.material.isMeshBasicMaterial) return;
    let p = o.parent; while (p !== group && !pivotSet.has(p) && p.parent !== group) p = p.parent;   // stall root = child of group
    let b = buckets.get(p); if (!b) buckets.set(p, b = []);
    b.push(o); drop.push(o);
  });
  for (const [pivot, meshes] of buckets) {
    _mm.copy(pivot.matrixWorld).invert();
    let nv = 0, ni = 0;
    for (const m of meshes) { nv += m.geometry.attributes.position.count; ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let v0 = 0, i0 = 0;
    for (const m of meshes) {
      const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, c = m.material.color, V = g.attributes.color;
      const rel = new THREE.Matrix4().multiplyMatrices(_mm, m.matrixWorld); _nm.getNormalMatrix(rel);
      for (let i = 0; i < P.count; i++) {
        _v.fromBufferAttribute(P, i).applyMatrix4(rel); pos.set([_v.x, _v.y, _v.z], (v0 + i) * 3);
        _v.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize(); nor.set([_v.x, _v.y, _v.z], (v0 + i) * 3);
        col[(v0 + i) * 3] = V ? V.getX(i) : c.r; col[(v0 + i) * 3 + 1] = V ? V.getY(i) : c.g; col[(v0 + i) * 3 + 2] = V ? V.getZ(i) : c.b;
      }
      if (g.index) for (let k = 0; k < g.index.count; k++) idx[i0 + k] = g.index.getX(k) + v0;
      else for (let k = 0; k < P.count; k++) idx[i0 + k] = k + v0;
      // a mirrored transform (negative determinant) flips the winding: swap two corners of each triangle back
      const n = g.index ? g.index.count : P.count;
      if (rel.determinant() < 0) for (let k = 0; k < n; k += 3) { const t = idx[i0 + k + 1]; idx[i0 + k + 1] = idx[i0 + k + 2]; idx[i0 + k + 2] = t; }
      v0 += P.count; i0 += n;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mergedMat); mesh.castShadow = mesh.receiveShadow = true; mesh.name = 'market-stall-merged';
    pivot.add(mesh);
  }
  for (const o of drop) o.parent.remove(o);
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
  x.fillStyle = '#3a2a1a'; x.font = 'bold 52px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FISH MARKET', 320, 66, 316);
  x.font = '600 26px system-ui, sans-serif'; x.fillStyle = '#6f4a2e'; x.fillText('fresh from the bay', 320, 118);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// The fishmonger behind the counter: one of the game's own people (character.js), made in slices when the camera comes near. He works
// at the fish, puts up a hand when you walk up, turns to you, leans on the counter while you talk, and waves you off after a sale.
const KEEPER = { at: [0.7, -0.24], makeR: 130, showR: 90, poseR: 60, look: { palette: { skin: '#c98a5e', skinShade: '#a86d47', hair: '#6b4a34', shirt: '#2f9fb0', stripe: '#f1e8d6', trim: '#f1e8d6', shorts: '#4a4a52', shortsTrim: '#4a4a52', belt: '#4a3628', accent: '#e0634a', hat: '#e8cf8a', hatLight: '#f3e0a8', hatEdge: '#b08f50' },
  hair: 'crop', hat: 'hat', top: 'jersey', sleeve: 'elbow', legs: 'trousers', feet: 'boot', build: 'broad', height: 1.02, face: { beard: 'full' }, apron: '#efe6cf' } };
function createKeeper(scene, group, st, floor) {
  const c = Math.cos(st.ry), s = Math.sin(st.ry), x = st.x + KEEPER.at[0] * c + KEEPER.at[1] * s, z = st.z - KEEPER.at[0] * s + KEEPER.at[1] * c, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pose = { mode: 'walk', speed: 0, grounded: true, vy: 0, yawRate: 0 }; let job = null, rig = null, anim = null, fa = null, yaw = st.ry, t = 7, greet = -1, away = true, posed = false;
  const act = (d) => (greet >= 0 && greet < 1.7 ? 'wave' : d < 5 ? ((t % 19) < 12 ? 'lean' : null) : ['tend', 'lean', 'tend', 'watch'][Math.floor(t / 15) % 4]);
  return {
    get rig() { return rig; }, bye() { greet = 0; },
    update(dt, time, d, px, pz) {
      if (!rig) {
        if (d > KEEPER.makeR) return; if (!job) job = buildCharacterSteps({ ...KEEPER.look, kit: false });
        frameBudget.run('market-keeper', 1, (ms) => { if (rig || !job.step(ms)) return; rig = job.finish(); job = null; rig.root.traverse((o) => { if (o.isMesh) o.castShadow = false; }); rig.root.name = 'market-keeper'; rig.root.position.set(x, floor, z); anim = createAnimator(rig); group.add(rig.root); fa = folkActs(scene).add(rig, anim, { look: KEEPER.look, kind: 'keeper', id: 'market', seed: 11, kit: false, S: pose }); }, { d });
        return;
      }
      const on = d < KEEPER.showR; if (rig.root.visible !== on) { rig.root.visible = on; if (!on) folkActs(scene).keeper(fa, null, 0, dt, time, 0, floor, false); } if (!on) return;
      const dx = px - x, dz = pz - z, dd = px === null ? 99 : Math.hypot(dx, dz), to = px === null ? 0 : Math.atan2(dx, dz);
      yaw += (st.ry + (dd < 8 ? clamp(wrap(to - st.ry), -0.7, 0.7) : 0) - yaw) * Math.min(1, dt * 3); rig.root.rotation.y = yaw;
      t += dt; if (greet >= 0) greet += dt; if (dd < 8 && away) { away = false; greet = 0; } else if (dd > 15) { away = true; if (greet > 2) greet = -1; }
      if (d < KEEPER.poseR || !posed) { anim.update(dt, time, pose); posed = true; }
      const lk = dd < 11 ? wrap(to - yaw) : 0; folkActs(scene).keeper(fa, act(dd), Math.abs(lk) > 1.9 ? 0 : clamp(lk, -1, 1), dt, time, d, floor);
    },
  };
}
