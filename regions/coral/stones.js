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
// S-12 (Phase 14): a footing of rough coral blocks set crosswise, and on it a leaning, weathered slab that narrows to its notch, a
// glyph cut into each face (dark inset), lichen, and shells and a conch laid at its foot. Still one merged mesh, and cheap (about 160
// triangles a stone: the glyph and lichen are flat quads on the faces, tests/region/coral-story.mjs keeps the six under 1000).
// a slab that narrows upward (top kx by kz of the base), unit size, centred
function slabGeo(kx, kz) {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * kx); p.setZ(i, p.getZ(i) * kz); }
  const n = g.toNonIndexed(); g.dispose(); n.computeVertexNormals(); return n;
}
const SLAB = slabGeo(0.72, 0.8), HORN = slabGeo(0.55, 0.8), QUAD = new THREE.PlaneGeometry(1, 1).toNonIndexed(), SHELL = new THREE.OctahedronGeometry(0.5, 0);
function stoneGeometry(sites) {
  const pos = [], nor = [], col = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3(), sc = new THREE.Vector3();
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), c = new THREE.Color();
  const put = (G, x, y, z, sx, sy, sz, ry, rz, hex) => {
    const bp = G.attributes.position.array, bn = G.attributes.normal.array;
    e.set(0, ry, rz, 'YXZ'); q.setFromEuler(e); m.compose(v.set(x, y, z), q, sc.set(sx, sy, sz)); c.set(hex);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < bp.length; i += 3) {
      v.set(bp[i], bp[i + 1], bp[i + 2]).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      n.set(bn[i], bn[i + 1], bn[i + 2]).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
    }
  };
  const add = (x, y, z, sx, sy, sz, ry, rz, hex) => put(box, x, y, z, sx, sy, sz, ry, rz, hex);
  const h = (a, b) => { const t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return t - Math.floor(t); };
  for (const S of sites) {
    const fx = Math.sin(S.face), fz = Math.cos(S.face), ry = S.face, base = S.ground, sd0 = S.x * 0.13 + S.z * 0.07;
    const px = Math.cos(ry), pz = -Math.sin(ry);   // across the sight line
    // the footing: a broad rough block on the flat, a second set crosswise on it, a flat cap above the tide
    const fh = S.foot - base;
    add(S.x, base + fh * 0.3, S.z, 2.0, fh * 0.6 + 0.1, 1.8, ry + 0.35 + h(sd0, 1) * 0.3, (h(sd0, 2) - 0.5) * 0.06, '#8e8a6c');
    add(S.x + 0.08, base + fh * 0.72, S.z - 0.06, 1.6, fh * 0.36, 1.55, ry - 0.3 - h(sd0, 3) * 0.3, (h(sd0, 4) - 0.5) * 0.06, '#c3b593');
    add(S.x, S.foot - 0.07, S.z, 1.45, 0.16, 1.35, ry + 0.1, 0, '#e0d5bb');
    // the stone: a slab set along its sight line (wide along it, thin across it), leaning a little, narrowing up to its notch: two
    // horns at the top, one each side of the line
    const y0 = S.foot, hs = STONE_H - 0.35, lean = (h(sd0, 5) - 0.5) * 0.08;
    put(SLAB, S.x, y0 + hs / 2, S.z, 1.0, hs, 0.44, ry + Math.PI / 2, lean, '#a8a294');
    for (const sd of [-1, 1]) put(HORN, S.x + fx * sd * 0.22, y0 + hs + 0.15, S.z + fz * sd * 0.22, 0.24, 0.32, 0.3, ry + Math.PI / 2, -sd * 0.16 + lean, '#9c968a');
    // on each face: the glyph cut in (a ring with a line down through it, a bar over it, dark), and lichen
    for (const sd of [-1, 1]) {
      const fr = ry + sd * Math.PI / 2, off = 0.205, cx = S.x + px * sd * off, cz = S.z + pz * sd * off, cy = y0 + hs * 0.6;
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2, u = Math.cos(a) * 0.17, w = Math.sin(a) * 0.17; put(QUAD, cx + fx * u, cy + w, cz + fz * u, 0.08, 0.08, 1, fr, 0, '#4d453a'); }
      put(QUAD, cx, cy - 0.1, cz, 0.05, 0.62, 1, fr, 0, '#4d453a');
      put(QUAD, cx, cy + 0.3, cz, 0.22, 0.05, 1, fr, 0, '#4d453a');
      for (let k = 0; k < 2; k++) { const u = (h(sd0, k + 20 + sd) - 0.5) * 0.6, y = y0 + 0.35 + h(k, sd0 + 7 + sd) * (hs * 0.35); put(QUAD, S.x + fx * u + px * sd * (off + 0.012), y, S.z + fz * u + pz * sd * (off + 0.012), 0.2 + h(k, 3) * 0.12, 0.14 + h(k, 4) * 0.08, 1, fr, 0, k ? '#a6a46e' : '#c9b77a'); }
    }
    // at its foot on the cap: shells and a conch laid there, and the small cut stone on the sight line toward the next one
    for (let k = 0; k < 3; k++) {
      const a = h(sd0, k + 40) * Math.PI * 2, r = 0.45 + h(k, sd0 + 41) * 0.2, s = 0.09 + h(k, 42) * 0.05;
      put(SHELL, S.x + Math.sin(a) * r, S.foot + 0.03 + s * 0.3, S.z + Math.cos(a) * r, s * 1.4, s * 0.7, s, a, 0, ['#fff4e6', '#f6c6b4', '#e9b8c8'][k]);
    }
    put(SHELL, S.x - fx * 0.5 + px * 0.32, S.foot + 0.1, S.z - fz * 0.5 + pz * 0.32, 0.38, 0.22, 0.24, ry + 0.6, 0.3, '#f1c9a6');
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
