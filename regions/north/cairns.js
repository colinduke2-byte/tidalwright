// Tidewright: the cairns of Longfjord (Phase 13, task 2.6): places the story thread's cairns (regions/north/story.js) on the fjord's
// shores and reads them. Built as regions/coral/stones.js builds the reef stones (the same thread rules and save keys), from global
// kits only (three, shore.js materials): no home-bound import, and nothing of the coral package's.
//
//   createThread({ state, story }) -> thread        the rules and the save, pure (no three.js, no DOM): node tests walk it
//     thread.read(id) -> { first, n, total, done }  read cairn `id`: saved as state.g.found['<thread>/<id>'] = day, then state.save()
//     thread.isRead(id), count() -> [read, total], order() (the cairns in thread order), nextUnread(), done (every cairn read)
//     thread.pages() -> the journal pages unlocked so far, journalHTML() (the "Cairns" journal page)
//   placeCairns(story, groundAt) -> [{ ...cairn, ground, low, foot, top, sea }]   where each stands: the pile's foot on the ground at its
//                                  middle (above the spring tides), rough blocks built up under its downhill side from the lowest
//                                  ground round it (`low`); the pile to `top`; sea is the bearing of the face stone, out over the water
//   placePaving(discs, groundAt) -> [{ id, x, z, r, top, low }]   the flagstones under a disc whose site has `pave` (the hall's, by the
//                                  door: town.js, task 2.4's file, draws no paving there), drawn in the cairns' mesh
//   createCairns(ctx) -> { update, hide, dispose, read(id), thread, sites, paves, mesh, card, stats }   the system (systems.js installs it).
//     It reads these keys of the systems ctx (regions/loader.js lists them) and leaves out what is missing: world.groundAt (the
//     footings), pkg (the story), scene (one merged mesh), state (the save, and E through state.addInteractable with region 'north'),
//     journal (journal.addPage) and player (player.say for the line when the thread is done). The page card is a small DOM panel of
//     its own. With no scene or state (a node test) it only places.
import * as THREE from 'three';
import { mats } from '../../shore.js';
import { FJORD } from './layout.js';

export const FOOT_MIN = 1.7;      // m above mean sea: the lowest a footing's top may be (spring tides reach 1.15 m, the wet band 1.6 m)
export const PILE_H = 2.3;        // m: the pile above its footing
export const REACH = 8;           // m: E reads a cairn from this far (a walker at its foot, or a swimmer at the water's edge below it)
const FOOT_R = 1.7;               // m: the footing's half width

/** Where each cairn stands, on ground from groundAt(x, z) (region-local metres). */
export function placeCairns(story, groundAt) {
  return story.cairns.map((c) => {
    let lo = Infinity;
    for (let k = 0; k <= 8; k++) {
      const a = k * Math.PI / 4, r = k === 8 ? 0 : FOOT_R, g = groundAt(c.x + Math.sin(a) * r, c.z + Math.cos(a) * r);
      const h = Number.isFinite(g) ? g : 0; if (h < lo) lo = h;
    }
    const g = groundAt(c.x, c.z), ground = Number.isFinite(g) ? g : 0, foot = Math.max(FOOT_MIN, ground + 0.1);
    const m = FJORD.frame(c.x, c.z), side = m.u >= 0 ? 1 : -1;   // out over the water: across the fjord, toward its middle
    const sea = Math.atan2(-side * FJORD.n.x, -side * FJORD.n.z);
    return { ...c, ground, low: lo, foot, top: foot + PILE_H, sea };
  });
}

/** The flagstone patches the package's discs lie on (a disc's site.pave { r, lift }): { x, z, r, top, low }. */
export function placePaving(discs, groundAt) {
  return (Array.isArray(discs) ? discs : []).filter((d) => d.site && d.site.pave).map((d) => {
    const S = d.site, g0 = groundAt(S.x, S.z), top = (Number.isFinite(g0) ? g0 : 0) + S.pave.lift;
    let low = top;
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, g = groundAt(S.x + Math.sin(a) * S.pave.r, S.z + Math.cos(a) * S.pave.r); if (Number.isFinite(g)) low = Math.min(low, g); }
    return { id: d.id, x: S.x, z: S.z, r: S.pave.r, top, low };
  });
}

export function createThread({ state, story }) {
  const T = story.thread, order = story.cairns, byId = new Map(order.map((s, i) => [s.id, { s, n: i + 1 }]));
  const found = () => { const g = state.g; if (!g.found || typeof g.found !== 'object') g.found = {}; return g.found; };
  const key = (id) => `${T}/${id}`;
  const isRead = (id) => !!found()[key(id)];
  const count = () => [order.filter((s) => isRead(s.id)).length, order.length];
  const unlocked = (p) => {
    if (!p.needs) return true;
    if (!api.done) return false;
    if (p.needs === 'all') return true;
    const also = p.needs.also; if (!also) return true;
    const f = found(); return also.ids.every((id) => !!f[`${also.thread}/${id}`]);
  };
  const api = {
    order: () => order.slice(),
    isRead, count,
    get done() { return count()[0] === order.length; },
    nextUnread: () => order.find((s) => !isRead(s.id)) || null,
    read(id) {
      const r = byId.get(id); if (!r) { console.error(`Cairns: there is no cairn called "${id}" in the ${T} thread.`); return null; }
      const first = !isRead(id);
      if (first) { found()[key(id)] = state.g.day || 1; if (state.emit) state.emit('change'); if (state.save) state.save(); }
      return { first, n: r.n, total: order.length, done: api.done, cairn: r.s };
    },
    pages: () => (story.pages || []).filter(unlocked),
    journalHTML() {
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const [n, N] = count();
      const rows = order.map((s, i) => (isRead(s.id)
        ? `<div class="jr-item"><b>${i + 1}. ${esc(s.title)}</b><br><i>${esc(s.what)}</i><p>${esc(s.text)}</p></div>`
        : `<div class="jr-item"><b>${i + 1}. Not read yet</b></div>`));
      const end = api.pages().map((p) => `<div class="jr-item"><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div>`);
      return `<h3>${esc(story.name)}</h3><p>${n} of ${N} cairns read. They are listed in the order they stand, from the ice to the sea.</p>${rows.join('')}${end.join('')}`;
    },
  };
  return api;
}

// ---- the drawn cairns: one merged mesh in the shore kit's rock material (warmed with the package) -----------------------------
function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const GREYS = ['#7a7f83', '#6a7075', '#5e6468', '#80847c', '#70756f', '#8a8d88'];

export function cairnGeometry(sites, paves = []) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3(), sc = new THREE.Vector3();
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), bp = box.attributes.position.array, bn = box.attributes.normal.array, c = new THREE.Color();
  const add = (x, y, z, sx, sy, sz, ry, rx, rz, hex) => {
    e.set(rx, ry, rz, 'YXZ'); q.setFromEuler(e); m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz)); c.set(hex);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < bp.length; i += 3) {
      v.set(bp[i], bp[i + 1], bp[i + 2]).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      n.set(bn[i], bn[i + 1], bn[i + 2]).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
    }
  };
  sites.forEach((S, si) => {
    const rng = mulberry(1306 + si * 97), grey = () => GREYS[Math.floor(rng() * GREYS.length)];
    const sx = Math.sin(S.sea), sz = Math.cos(S.sea);
    // the footing: rough blocks built up out of the wall's foot on its downhill side, from its lowest ground to the footing's top
    // (uphill the pile sits straight on the rock); bigger and lower toward the water
    const drop = S.foot - S.low;
    if (drop > 0.2) for (let j = 0; j < 9; j++) {   // a battered dry-stone wall: each column stones of 0.4 to 0.65 m laid up from the rock
      const a = S.sea + (j / 9 - 0.5) * 2.6 + (rng() - 0.5) * 0.3, gy = S.low + drop * (1 - Math.cos(a - S.sea)) * 0.5;
      for (let y0 = gy - 0.25, c = 0; y0 < S.foot - 0.15 && c < 8; c++) {
        const h = Math.min(0.4 + rng() * 0.25, S.foot - y0 + 0.05), d = FOOT_R * (0.95 - 0.25 * (y0 - gy) / Math.max(drop, 0.5)) + (rng() - 0.5) * 0.15, w = 0.55 + rng() * 0.35;
        add(S.x + Math.sin(a) * d, y0 + h / 2, S.z + Math.cos(a) * d, w * 1.3, h, w, a + (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.15, (rng() - 0.5) * 0.15, grey());
        y0 += h * 0.92;
      }
    }
    add(S.x, S.foot - 0.4, S.z, FOOT_R * 1.5, 0.9, FOOT_R * 1.4, S.sea + 0.3, 0, 0, '#5f6466');   // the bed the pile stands on
    // the pile: four courses of rough grey stones, narrowing upward, each round a small core
    let y = S.foot;
    for (const [r, h, k] of [[1.15, 0.62, 8], [0.92, 0.58, 7], [0.68, 0.52, 6], [0.42, 0.46, 4]]) {
      add(S.x, y + h / 2, S.z, r * 1.05, h, r * 1.05, rng() * Math.PI, 0, 0, '#585d60');   // the core of the course
      for (let j = 0; j < k; j++) {
        const a = (j + rng() * 0.6) / k * Math.PI * 2, d = r * (0.6 + rng() * 0.18), w = 0.36 + rng() * 0.28 + r * 0.12;
        add(S.x + Math.sin(a) * d, y + h * (0.42 + rng() * 0.16), S.z + Math.cos(a) * d, w * 1.35, h * (0.85 + rng() * 0.35), w, a + (rng() - 0.5) * 0.7, (rng() - 0.5) * 0.35, (rng() - 0.5) * 0.35, grey());
      }
      y += h * 0.9;
    }
    // the face stone: a flat slab set upright in the seaward face, a little paler (it is carved)
    add(S.x + sx * 1.02, S.foot + 0.62, S.z + sz * 1.02, 0.95, 0.85, 0.18, S.sea, -0.1, 0, '#878b86');
    // the sight stone: a long narrow stone across the top, lying along the line to the next cairn, its far end raised a little
    add(S.x, y + 0.14, S.z, 0.32, 0.26, 2.3, S.face, -0.05, 0, '#787d7a');
    add(S.x, y + 0.02, S.z, 0.6, 0.12, 0.6, S.face + 0.7, 0, 0, '#62676a');   // the cap it rests on
  });
  // the flagstones a disc lies on (regions/north/discs.js site.pave): flat slabs in a rough ring round a middle one, their tops level
  // at the patch's top, sunk deep enough to meet the ground on its low side
  paves.forEach((F, pi) => {
    const rng = mulberry(4411 + pi * 31), top = F.top, deep = top - F.low + 0.15;
    add(F.x, top - deep / 2, F.z, 0.95, deep, 0.85, 0.4, 0, 0, '#8a8c86');
    for (let j = 0; j < 7; j++) {
      const a = j / 7 * Math.PI * 2 + rng() * 0.4, d = 0.95 + rng() * 0.35, w = 0.6 + rng() * 0.3, t = top - (j % 3 === 0 ? 0.015 : 0);
      if (d > F.r) continue;
      add(F.x + Math.sin(a) * d, t - deep / 2, F.z + Math.cos(a) * d, w * 1.15, deep, w, a + rng() * 0.5, 0, 0, j % 2 ? '#7b7e79' : '#90928b');
    }
  });
  box.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

/** The page card: title, what, text and the place in the thread, closed by E, Esc, Enter or a click. */
function makeCard(doc) {
  if (!doc || !doc.createElement || !doc.body) return { show() {}, hide() {}, dispose() {}, open: false };
  const el = doc.createElement('div'); el.className = 'rs-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'A cairn');
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '92px', transform: 'translateX(-50%)', width: 'min(460px, calc(100vw - 32px))',
    background: '#e2e2dc', color: '#2a2c2c', borderRadius: '6px', padding: '16px 18px 12px', font: '15px/1.5 Georgia, serif', boxShadow: '0 8px 28px rgba(0,0,0,.4)', zIndex: 22, display: 'none' });
  doc.body.appendChild(el);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const card = {
    open: false,
    show(title, what, text, foot) {
      el.innerHTML = `<h3 style="margin:0 0 4px;font:600 13px system-ui,sans-serif;color:#4c5458">${esc(title)}</h3><small style="display:block;margin-bottom:6px;font:12px system-ui,sans-serif;color:#5f676a">${esc(what)}</small><p style="margin:0 0 8px">${esc(text)}</p><small style="display:block;font:12px system-ui,sans-serif;color:#5f676a">${esc(foot)}</small>`;
      el.style.display = 'block'; card.open = true;
    },
    hide() { el.style.display = 'none'; card.open = false; },
    dispose() { if (el.remove) el.remove(); },
  };
  el.addEventListener && el.addEventListener('pointerdown', (e) => { e.stopPropagation(); card.hide(); });
  return card;
}

export function createCairns(ctx = {}) {
  const story = ctx.pkg && ctx.pkg.story, stats = { updates: 0, hidden: false, disposed: false, drawn: false, interactables: 0 };
  if (!story || !Array.isArray(story.cairns)) return { stats, thread: null, sites: [], mesh: null, update() {}, hide() {}, dispose() {} };
  const groundAt = ctx.world && typeof ctx.world.groundAt === 'function' ? (x, z) => ctx.world.groundAt(x, z) : () => 2;
  const sites = placeCairns(story, groundAt);
  const paves = placePaving(ctx.pkg.discs, groundAt);
  const state = ctx.state && ctx.state.g ? ctx.state : null;
  const thread = state ? createThread({ state, story }) : null;
  const doc = typeof document !== 'undefined' ? document : null;
  const card = makeCard(state ? doc : null);
  const undo = [];
  let mesh = null;
  if (ctx.scene && ctx.scene.add) {
    mesh = new THREE.Mesh(cairnGeometry(sites, paves), mats().rock); mesh.name = 'north-cairns'; mesh.castShadow = true; mesh.receiveShadow = true;
    ctx.scene.add(mesh); stats.drawn = true;
  }
  const toast = (title, line) => { if (ctx.player && ctx.player.say) ctx.player.say(`${title}. ${line}`); };
  function readCairn(S) {
    const r = thread.read(S.id); if (!r) return r;
    card.show(S.title, S.what, S.text, `${story.name}: cairn ${r.n} of ${r.total}.`);
    if (r.first && r.done) toast('The line of cairns', 'Every cairn is read. The last points south over the sea, toward home.');
    return r;
  }
  if (thread && typeof ctx.state.addInteractable === 'function') {
    for (const S of sites) {
      const name = S.title.replace(/^The /, '').toLowerCase();
      const label = () => (thread.isRead(S.id) ? `E read the ${name} again` : `E read the ${name}`);
      undo.push(ctx.state.addInteractable({ id: `${story.thread}/${S.id}`, region: ctx.pkg.id, x: S.x, z: S.z, r: REACH, get label() { return label(); }, use: () => readCairn(S) }));
      stats.interactables++;
    }
  }
  if (thread && ctx.journal && typeof ctx.journal.addPage === 'function') ctx.journal.addPage({ id: story.thread, label: story.label || 'Cairns', count: () => thread.count(), html: () => thread.journalHTML() });
  const onKey = (e) => { if (card.open && (e.code === 'Escape' || e.code === 'Enter')) card.hide(); };
  if (state && typeof addEventListener === 'function') { addEventListener('keydown', onKey, true); undo.push(() => removeEventListener('keydown', onKey, true)); }
  return {
    stats, thread, sites, paves, mesh, card, read: (id) => { const S = sites.find((s) => s.id === id); return S && thread ? readCairn(S) : null; },
    update() { if (stats.disposed) return; stats.updates++; },
    hide(on = true) { stats.hidden = !!on; if (mesh) mesh.visible = !on; if (on) card.hide(); },
    dispose() {
      if (stats.disposed) return; stats.disposed = true;
      for (const f of undo.splice(0)) { try { f(); } catch (e) { /* already gone */ } }
      if (mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.geometry.dispose(); mesh = null; }
      card.hide(); card.dispose();
    },
  };
}
