// Tidewright: the Homestead page, in the shops' own look (market.js styles, shop-ui.js pieces). homestead.js holds the rules; every new
// word is in homestead-text.js. The same page is a tab at the market on Driftwood Key and a panel of its own at each outpost.
//   const page = createHomesteadPage({ hs, state, market, outposts, home });   page.open('lee-berth') / close() / isOpen / render() / act()
import { pauseHold, pauseRelease } from './pause.js';
import { priceCell, buyButton, createConfirm, keepScroll, walkButtons, focusFirst, tabStep, fmtCoins } from './shop-ui.js';
import { isAction } from './controls-settings.js';
import { makeKit, lin } from './town-kit.js';
import { drawBuilding, ISLAND_STYLES } from './home-look.js';
import { BUILDINGS, IDS, PLOTS, MATERIALS } from './home.js';
import { PANTRY_BY } from './cooking.js';
import { KEY, AWAY, HS, PAINTS, paintOf, cropsAtSite } from './homestead.js';
import { HT } from './homestead-text.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const list = (o, names) => Object.entries(o).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${names[k].name.toLowerCase()}`).join(', ');

/** A small picture of a building at a step, in the owner's colours: its triangles drawn with a depth buffer on a 2D canvas. '' without a canvas. */
const pics = new Map();
export function picture(b, lv, paint = null, island = '', w = 300, h = 190) {
  const key = `${b}:${lv}:${island}:${JSON.stringify(paint)}`; if (pics.has(key)) return pics.get(key); let url = '';
  try {
    const c = document.createElement('canvas'); c.width = w * 2; c.height = h * 2; const x = c.getContext('2d'); if (!x || !x.fill) return '';
    const P = PLOTS[b], shore = !!P.shore, K = makeKit((px, pz) => (shore ? -1.2 : 0)), p = { id: b, x: 0, z: 0, ry: 0, y: shore ? P.y : 0.15, w: P.w, d: P.d, shore }; drawBuilding(K, p, lv, { trophies: [], paint, style: ISLAND_STYLES[island] });   // (its open door shows the dark back of the room)
    const back = b === 'aquarium' || b === 'boatshed' ? Math.PI : 0, A = K.solid.pos.concat(K.glass.pos), C = K.solid.col.concat(K.glass.col), yaw = 0.55 + back, el = 0.36, ca = Math.cos(yaw), sa = Math.sin(yaw), ce = Math.cos(el), se = Math.sin(el), n = A.length / 9, S = new Float32Array(n * 9);
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < A.length; i += 3) { const X = A[i] * ca - A[i + 2] * sa, Z = A[i] * sa + A[i + 2] * ca, u = X, v = A[i + 1] * ce - Z * se, d = A[i + 1] * se + Z * ce; S[i] = u; S[i + 1] = v; S[i + 2] = d; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const k = Math.min(w * 1.84 / (x1 - x0), h * 1.8 / (y1 - y0)), ox = w - (x0 + x1) / 2 * k, oy = h + (y0 + y1) / 2 * k, g8 = (v) => Math.round(255 * Math.min(1, Math.pow(Math.max(0, v), 1 / 2.2)));
    x.fillStyle = shore ? '#5f9fb0' : '#8fb068'; x.beginPath(); x.ellipse(w, h * 1.42, w * 0.93, h * 0.5, 0, 0, 7); x.fill();
    const W = w * 2, img = x.getImageData(0, 0, W, h * 2), px = img.data, zb = new Float32Array(W * h * 2).fill(-1e9);
    for (let t = 0; t < n; t++) {
      const i = t * 9, ax = S[i + 3] - S[i], ay = S[i + 4] - S[i + 1], az = S[i + 5] - S[i + 2], bx = S[i + 6] - S[i], by = S[i + 7] - S[i + 1], bz = S[i + 8] - S[i + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const L = Math.hypot(nx, ny, nz) || 1; if (nz < 0) continue; nx /= L; ny /= L; nz /= L;
      const s = 0.62 + 0.5 * Math.max(0, nx * -0.35 + ny * 0.75 + nz * 0.55), R = g8(C[i] * s), Gn = g8(C[i + 1] * s), Bl = g8(C[i + 2] * s), X = [0, 3, 6].map((j) => ox + S[i + j] * k), Y = [0, 3, 6].map((j) => oy - S[i + j + 1] * k), D = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]); if (Math.abs(D) < 1e-6) continue;
      for (let py = Math.max(0, Math.floor(Math.min(...Y))), pe = Math.min(h * 2 - 1, Math.ceil(Math.max(...Y))); py <= pe; py++) for (let qx = Math.max(0, Math.floor(Math.min(...X))), qe = Math.min(W - 1, Math.ceil(Math.max(...X))); qx <= qe; qx++) {
        const u = ((qx + 0.5 - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (py + 0.5 - Y[0])) / D, v = ((X[1] - X[0]) * (py + 0.5 - Y[0]) - (qx + 0.5 - X[0]) * (Y[1] - Y[0])) / D; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
        const z = S[i + 2] + u * az + v * bz, o = py * W + qx; if (z <= zb[o]) continue; zb[o] = z; px[o * 4] = R; px[o * 4 + 1] = Gn; px[o * 4 + 2] = Bl; px[o * 4 + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0); url = c.toDataURL('image/png');
  } catch (e) { url = ''; }
  if (pics.size > 40) pics.clear(); pics.set(key, url); return url;
}

export function createHomesteadPage({ hs, state, market = null, outposts = null, home, doc = globalThis.document } = {}) {
  const confirm = createConfirm(); let site = KEY, sel = '', root = null, panel = null, isOpen = false, note = '', bad = false, unsub = null;
  const places = () => [[KEY, 'Driftwood Key'], ...hs.sites.map((s) => [s.id, s.name])];
  const islandOf = () => hs.sites.find((s) => s.id === site)?.island;
  function does(b, lv) {
    if (site === KEY) return HT.key[b] || ''; const D = HT.does;
    return b === 'house' ? D.house(HS.storeKg[lv - 1]) : b === 'garden' ? D.garden(HS.crops[lv - 1], Object.keys(cropsAtSite(islandOf(), lv)).map((c) => PANTRY_BY[c].name.toLowerCase()).join(', ')) : D.workshop(Math.round((1 - HS.repairK[lv - 1]) * 100));
  }
  const paint = () => paintOf((site === KEY ? hs.save.key : hs.save.sites[site] || {}).paint);
  function render() {
    const ids = site === KEY ? IDS : AWAY, o = hs.orderAt(site); if (!ids.includes(sel)) sel = (o && o.b) || ids[0];
    let h = `<p class="twm-hint top">${esc(HT.intro)}</p><div class="twm-tabs" role="tablist" aria-label="${esc(HT.where)}" style="padding:0 0 10px">${places().map(([id, n]) => `<button role="tab" aria-selected="${id === site}" class="${id === site ? 'on' : ''}" style="border-radius:8px;border-bottom:1px solid rgba(190,230,255,.2)" data-act="hs-site" data-id="${esc(id)}" data-key="hs-${esc(id)}">${esc(n)}</button>`).join('')}</div>`;
    if (o) { const p = hs.progress(o), n = hs.nameOf(o.b, o.lv); h += `<div class="twm-row best" style="margin-bottom:10px"><div class="twm-name">${esc(p.at === 'sea' ? HT.coming(n) : HT.building(n, p.left))}</div></div>`; }
    h += '<div class="twm-rows">';
    for (const b of ids) {
      const lv = hs.levelAt(site, b), top = lv >= 3, q = hs.quote(site, b), L = BUILDINGS[b].levels[Math.min(2, lv)], on = sel === b;
      h += `<div class="twm-row" style="flex-wrap:wrap"><div class="twm-name" data-act="hs-sel" data-b="${b}" style="cursor:pointer"><b>${esc(top ? BUILDINGS[b].levels[2].name : L.name)}</b> <small>level ${Math.min(3, lv + (top ? 0 : 1))} of 3</small><span>${esc(does(b, Math.min(3, lv + 1)))}</span>${q.reason ? `<span style="color:#ffb3a3">${esc(q.reason)}</span>` : ''}</div>`;
      if (!top) h += priceCell(q.coins, state.g.money) + (q.reason ? '' : buyButton({ price: q.coins, money: state.g.money, key: `hs-${site}-${b}`, data: { act: 'hs-buy', b }, label: HT.order, confirm }));
      if (!on) h += `<button data-act="hs-sel" data-b="${b}" data-key="hs-s-${b}" aria-expanded="false" aria-label="${esc(L.name)}">+</button>`;
      else {
        const url = doc ? picture(b, Math.min(3, lv + 1), b === 'house' ? paint() : null, site === KEY ? '' : islandOf()) : '';
        h += `<div style="flex-basis:100%;display:flex;gap:12px;align-items:center;flex-wrap:wrap">${url ? `<img src="${url}" width="300" height="190" alt="" style="border-radius:8px;background:linear-gradient(#a9d3e6,#d6ebee);max-width:100%">` : ''}<div class="twm-name" style="flex:1 1 180px"><span>${esc(L.text)}</span>${top ? '' : `<span>${esc(HT.days(q.lv))} ${esc(HT.price(fmtCoins(q.coins), q.boat))}</span>${Object.keys(q.use || {}).length ? `<span>${esc(HT.own(list(q.use, MATERIALS)))}</span>` : ''}`}</div></div>`;
      }
      h += '</div>';
    }
    h += '</div>';
    if (!hs.guest && hs.levelAt(site, 'house') >= 2) {   // (the first hut is bare driftwood and thatch: nothing to paint)
      const P = (site === KEY ? hs.save.key : hs.save.sites[site]).paint;
      h += `<h4 class="twm-sub">${esc(HT.colours)}</h4>` + ['wall', 'roof', 'trim'].map((k, i) => `<div class="twm-row" style="margin-bottom:6px"><div class="twm-name">${esc(HT[k])}</div>${[['', HT.asBuilt], ...PAINTS[k].map((c, j) => [c, HT.paints[k][j]])].map(([c, n], j) => `<button data-act="hs-paint" data-k="${k}" data-i="${j}" data-key="hs-p-${k}-${j}" aria-pressed="${P[i] === j}" title="${esc(n)}" aria-label="${esc(n)}" style="width:28px;height:28px;padding:0;${c ? `background:${c}` : 'font-size:14px'};${P[i] === j ? 'outline:2px solid #ffd27a;outline-offset:1px' : ''}">${c ? '' : '&#8635;'}</button>`).join('')}</div>`).join('');
    }
    return h;
  }
  function act(a, d) {
    note = ''; bad = false;
    if (a === 'hs-site') { site = d.id; sel = ''; confirm.clear(); } else if (a === 'hs-sel') { sel = d.b; confirm.clear(); }
    else if (a === 'hs-paint') { if (hs.setPaint(site, d.k, +d.i)) note = HT.painted; sel = 'house'; }
    else if (a === 'hs-buy') { sel = d.b; const q = hs.quote(site, d.b); if (q.ok && confirm.ask(`hs-${site}-${d.b}`, q.coins)) { const r = hs.order(site, d.b); note = r.ok ? r.text : r.reason || ''; bad = !r.ok; } }
    return { note, bad };
  }
  if (market && market.addTab) market.addTab({ id: 'homestead', label: HT.tab, render, act });

  // ---- the panel at an outpost
  function draw() {
    keepScroll(panel, '.twm-body', () => { panel.innerHTML = `<div class="twm-head"><div><b>${esc(HT.tab)}</b><span>${esc(state.clockText())}</span></div><div class="twm-money">${fmtCoins(state.g.money)} coins</div><button class="twm-x" data-act="close" aria-label="Close" data-key="x">Esc</button></div><div class="twm-body">${render()}</div>${note ? `<div class="twm-note${bad ? ' bad' : ''}" role="status">${esc(note)}</div>` : ''}`; }, true);
  }
  function build() {
    root = doc.createElement('div'); root.className = 'twm-root'; root.innerHTML = `<div class="twm-panel" role="dialog" aria-label="${esc(HT.tab)}"></div>`; panel = root.firstChild;
    for (const ev of ['pointerdown', 'mousedown', 'dblclick', 'wheel', 'contextmenu']) root.addEventListener(ev, (e) => { e.stopPropagation(); if (ev === 'contextmenu') e.preventDefault(); }, { passive: ev === 'wheel' ? true : undefined });
    root.addEventListener('keydown', (e) => e.stopPropagation());
    root.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) { if (b.dataset.act === 'close') return close(); act(b.dataset.act, b.dataset); draw(); } else if (e.target === root) close(); });
    window.addEventListener('keydown', (e) => {
      if (!isOpen || e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.code)) return;
      if (e.code === 'Escape' || isAction(e, 'interact')) { if (!e.repeat) close(); e.preventDefault(); }
      else if (tabStep(e)) { e.preventDefault(); const L = places().map(([id]) => id), i = L.indexOf(site); act('hs-site', { id: L[(i + tabStep(e) + L.length) % L.length] }); draw(); }
      else if (/^Arrow(Up|Down|Left|Right)$/.test(e.code)) { e.preventDefault(); walkButtons(panel, e.code === 'ArrowUp' || e.code === 'ArrowLeft' ? -1 : 1); }
      e.stopImmediatePropagation();
    }, true);
  }
  function open(id = site) {
    if (isOpen || !doc) return; if (!root) build(); site = id; sel = ''; note = ''; confirm.clear(); isOpen = true; pauseHold(state, 'homestead', () => isOpen);
    doc.body.appendChild(root); draw(); focusFirst(panel, '.twm-tabs button.on'); unsub = state.on('change', () => { if (isOpen) draw(); });
  }
  function close() { if (!isOpen) return; isOpen = false; root.remove(); pauseRelease(state, 'homestead'); if (typeof unsub === 'function') unsub(); unsub = null; }
  if (outposts) outposts.homePage = { label: HT.tab, open };   // travel.js: a button on the outpost's own page
  return { render, act, open, close, get isOpen() { return isOpen; }, get site() { return site; }, picture };
}
