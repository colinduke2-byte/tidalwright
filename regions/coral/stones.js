// Tidewright: the reef stones of Ringwater (Phase 12, task 2.6): places the story thread's navigation stones (regions/coral/story.js)
// on the reef rim and reads them. Global kits only (three, shore.js materials): no home-bound import.
//
//   createThread({ state, story }) -> thread        the rules and the save, pure (no three.js, no DOM): node tests walk it
//     thread.read(id) -> { first, n, total, done }  read stone `id`: saved as state.g.found['<thread>/<id>'] = day, then state.save()
//     thread.isRead(id), count() -> [read, total], order() (the stones in thread order), nextUnread(), done (every stone read)
//     thread.pages() -> the closing pages unlocked so far, journalHTML() (the "Reef stones" journal page)
//   placeStones(story, groundAt) -> [{ ...stone, ground, foot, top }]   where each stands: a footing of coral blocks on the flat,
//                                  its top FOOT_TOP above the mean sea, above the highest spring tide (tides.js SPRING 1.15 m)
//   createStones(ctx) -> { update, hide, dispose, read(id), thread, sites, mesh, card, stats }   the system (systems.js installs
//     it). It reads these keys of the systems ctx (regions/loader.js lists them, task 1.3) and leaves out what is missing:
//     world.groundAt (the stones' footing), pkg (the story), scene (one merged mesh), state (the save, and E through
//     state.addInteractable with region 'coral'), journal (journal.addPage) and player (player.say for the line when the
//     thread is done). The page card is a small DOM panel of its own. With no scene or state (a node test) it only places.
import * as THREE from 'three';
import { mats } from '../../shore.js';

export const FOOT_TOP = 1.55;     // m above mean sea: the footing's top (spring tides reach 1.15 m)
export const STONE_H = 2.1;       // m: the stone above its footing
export const REACH = 3.2;         // m: E reads a stone from this far (a wader on the flat, or a boat's dinghy alongside)

/** Where each stone stands, on ground from groundAt(x, z) (region-local metres). */
export function placeStones(story, groundAt) {
  return story.stones.map((s) => {
    const g = groundAt(s.x, s.z), ground = Number.isFinite(g) ? g : -1, foot = Math.max(FOOT_TOP, ground + 0.25);
    return { ...s, ground, foot, top: foot + STONE_H };
  });
}

export function createThread({ state, story }) {
  const T = story.thread, order = story.stones, byId = new Map(order.map((s, i) => [s.id, { s, n: i + 1 }]));
  const found = () => { const g = state.g; if (!g.found || typeof g.found !== 'object') g.found = {}; return g.found; };
  const key = (id) => `${T}/${id}`;
  const isRead = (id) => !!found()[key(id)];
  const count = () => [order.filter((s) => isRead(s.id)).length, order.length];
  const api = {
    order: () => order.slice(),
    isRead, count,
    get done() { return count()[0] === order.length; },
    nextUnread: () => order.find((s) => !isRead(s.id)) || null,
    read(id) {
      const r = byId.get(id); if (!r) { console.error(`Reef stones: there is no stone called "${id}" in the ${T} thread.`); return null; }
      const first = !isRead(id);
      if (first) { found()[key(id)] = state.g.day || 1; if (state.emit) state.emit('change'); if (state.save) state.save(); }
      return { first, n: r.n, total: order.length, done: api.done, stone: r.s };
    },
    pages: () => (story.pages || []).filter((p) => p.needs !== 'all' || api.done),
    journalHTML() {
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      const [n, N] = count();
      const rows = order.map((s, i) => (isRead(s.id)
        ? `<div class="jr-item"><b>${i + 1}. ${esc(s.title)}</b><br><i>${esc(s.what)}</i><p>${esc(s.text)}</p></div>`
        : `<div class="jr-item"><b>${i + 1}. Not read yet</b></div>`));
      const end = api.pages().map((p) => `<div class="jr-item"><b>${esc(p.title)}</b><p>${esc(p.text)}</p></div>`);
      return `<h3>${esc(story.name)}</h3><p>${n} of ${N} stones read. They are listed in the order they stand on the rim.</p>${rows.join('')}${end.join('')}`;
    },
  };
  return api;
}

// ---- the drawn stones: one merged mesh in the shore kit's rock material (warmed with the package) -----------------------------
function stoneGeometry(sites) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), bp = box.attributes.position.array, bn = box.attributes.normal.array, c = new THREE.Color();
  const add = (x, y, z, sx, sy, sz, ry, rz, hex) => {
    e.set(0, ry, rz); q.setFromEuler(e); m.compose(v.set(x, y, z), q, new THREE.Vector3(sx, sy, sz)); c.set(hex);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < bp.length; i += 3) {
      v.set(bp[i], bp[i + 1], bp[i + 2]).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      n.set(bn[i], bn[i + 1], bn[i + 2]).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
    }
  };
  for (const S of sites) {
    const fx = Math.sin(S.face), fz = Math.cos(S.face), ry = S.face, base = S.ground;
    // the footing: coral blocks stacked from the flat to above the tide
    const fh = S.foot - base;
    add(S.x, base + fh / 2, S.z, 1.9, fh, 1.9, ry + 0.3, 0, '#cfc2a4');
    add(S.x + 0.2, S.foot - 0.2, S.z - 0.15, 1.5, 0.4, 1.4, ry - 0.2, 0, '#d8ccb0');
    // the stone: a slab facing along its sight line (thin across it), the notch on top as two horns
    const y0 = S.foot, hs = STONE_H - 0.35;
    add(S.x, y0 + hs / 2, S.z, 0.95, hs, 0.42, ry + Math.PI / 2, 0, '#b9ad96');
    const px = Math.cos(ry), pz = -Math.sin(ry);   // across the sight line
    for (const sd of [-1, 1]) add(S.x + px * sd * 0.32, y0 + hs + 0.17, S.z + pz * sd * 0.32, 0.3, 0.36, 0.4, ry + Math.PI / 2, sd * 0.08, '#b2a68e');
    // a small cut stone at the foot on the sight line, toward the next one
    add(S.x + fx * 1.2, base + 0.25, S.z + fz * 1.2, 0.45, 0.5, 0.3, ry, 0, '#c4b89e');
  }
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
  const el = doc.createElement('div'); el.className = 'rs-card'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'A reef stone');
  Object.assign(el.style, { position: 'fixed', left: '50%', bottom: '92px', transform: 'translateX(-50%)', width: 'min(460px, calc(100vw - 32px))',
    background: '#e6dfcf', color: '#2f2a22', borderRadius: '6px', padding: '16px 18px 12px', font: '15px/1.5 Georgia, serif', boxShadow: '0 8px 28px rgba(0,0,0,.4)', zIndex: 22, display: 'none' });
  doc.body.appendChild(el);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const card = {
    open: false,
    show(title, what, text, foot) {
      el.innerHTML = `<h3 style="margin:0 0 4px;font:600 13px system-ui,sans-serif;color:#6a5a3e">${esc(title)}</h3><small style="display:block;margin-bottom:6px;font:12px system-ui,sans-serif;color:#7a6a52">${esc(what)}</small><p style="margin:0 0 8px">${esc(text)}</p><small style="display:block;font:12px system-ui,sans-serif;color:#7a6a52">${esc(foot)}</small>`;
      el.style.display = 'block'; card.open = true;
    },
    hide() { el.style.display = 'none'; card.open = false; },
    dispose() { if (el.remove) el.remove(); },
  };
  el.addEventListener && el.addEventListener('pointerdown', (e) => { e.stopPropagation(); card.hide(); });
  return card;
}

export function createStones(ctx = {}) {
  const story = ctx.pkg && ctx.pkg.story, stats = { updates: 0, hidden: false, disposed: false, drawn: false, interactables: 0 };
  if (!story || !Array.isArray(story.stones)) return { stats, thread: null, sites: [], mesh: null, update() {}, hide() {}, dispose() {} };
  const groundAt = ctx.world && typeof ctx.world.groundAt === 'function' ? (x, z) => ctx.world.groundAt(x, z) : () => -0.9;
  const sites = placeStones(story, groundAt);
  const state = ctx.state && ctx.state.g ? ctx.state : null;
  const thread = state ? createThread({ state, story }) : null;
  const doc = typeof document !== 'undefined' ? document : null;
  const card = makeCard(state ? doc : null);
  const undo = [];
  let mesh = null;
  if (ctx.scene && ctx.scene.add) {
    mesh = new THREE.Mesh(stoneGeometry(sites), mats().rock); mesh.name = 'coral-stones'; mesh.castShadow = true; mesh.receiveShadow = true;
    ctx.scene.add(mesh); stats.drawn = true;
  }
  const toast = (title, line) => { if (ctx.player && ctx.player.say) ctx.player.say(`${title}. ${line}`); };
  function readStone(S) {
    const r = thread.read(S.id); if (!r) return r;
    card.show(S.title, S.what, S.text, `${story.name}: stone ${r.n} of ${r.total}.`);
    if (r.first && r.done) toast('The line of stones', 'Every stone on the rim is read. The last points out to sea, toward home.');
    return r;
  }
  if (thread && typeof ctx.state.addInteractable === 'function') {
    for (const S of sites) {
      const label = () => (thread.isRead(S.id) ? 'E read the ' + S.title.replace(/^The /, '').toLowerCase() + ' again' : 'E read the ' + S.title.replace(/^The /, '').toLowerCase());
      undo.push(ctx.state.addInteractable({ id: `${story.thread}/${S.id}`, region: ctx.pkg.id, x: S.x, z: S.z, r: REACH, get label() { return label(); }, use: () => readStone(S) }));
      stats.interactables++;
    }
  }
  if (thread && ctx.journal && typeof ctx.journal.addPage === 'function') ctx.journal.addPage({ id: story.thread, label: 'Reef stones', count: () => thread.count(), html: () => thread.journalHTML() });
  const onKey = (e) => { if (card.open && (e.code === 'Escape' || e.code === 'Enter')) card.hide(); };
  if (state && typeof addEventListener === 'function') { addEventListener('keydown', onKey, true); undo.push(() => removeEventListener('keydown', onKey, true)); }
  return {
    stats, thread, sites, mesh, card, read: (id) => { const S = sites.find((s) => s.id === id); return S && thread ? readStone(S) : null; },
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
