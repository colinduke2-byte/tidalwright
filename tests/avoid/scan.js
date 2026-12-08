// In-page overlap meter for animals (injected by tests/avoid/measure.mjs; also usable from the console).
//   __avm.scan(opts) -> one snapshot of every visible animal instance as an oriented capsule (a, b endpoints, r) taken from the
//   real model size (geometry bounding box x the instance matrix), then pairwise / boat / chain / seabed / surface penetration.
//   It reads only the scene graph, so it measures what the player would see, whatever system moved the animal.
window.__avm = (() => {
  const T = window.__tw;
  const SKIP = /garden-eel|octopus|fx$|parts|spray|foam|jelly|weed|gull|far$|particles|plankton|blood|bubble|ring|kelp-|coral|crab|shell|urchin|anemone|starfish|bait-dig/i;
  const OK = /^(encounter|shark|schools|reeflife|critter|pelagic|kelpfish|fish|seal|island|sealife)/i;
  let meshes = [], meshT = -1e9;
  const boxOf = new Map();
  const classOf = (L) => (L >= 7 ? 'whale' : L >= 1.6 ? 'big' : L >= 0.7 ? 'mid' : 'fish');
  function refresh() {
    const now = performance.now(); if (now - meshT < 1500) return; meshT = now; meshes = [];
    T.scene.traverse((o) => {
      if (!(o.isMesh || o.isInstancedMesh) || !o.name || !OK.test(o.name) || SKIP.test(o.name) || !o.geometry) return;
      meshes.push(o);
    });
  }
  function box(m) {
    let b = boxOf.get(m.geometry); if (b) return b;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
    b = { cx: (bb.max.x + bb.min.x) / 2, cy: (bb.max.y + bb.min.y) / 2, cz: (bb.max.z + bb.min.z) / 2, hx: (bb.max.x - bb.min.x) / 2, hy: (bb.max.y - bb.min.y) / 2, hz: (bb.max.z - bb.min.z) / 2 };
    boxOf.set(m.geometry, b); return b;
  }
  function bodies(maxD = 200, raw = false) {
    refresh(); const out = [], cp = T.camera.position;
    for (const m of meshes) {
      if (!m.visible) continue; const b = box(m);
      const n = m.isInstancedMesh ? m.count : 1;
      const R = raw && m.isInstancedMesh && T.avoid?.rawOf ? T.avoid.rawOf(m) : null;   // raw: the scripts' own poses (as with avoid off), same frame
      for (let i = 0; i < n; i++) {
        let e; if (m.isInstancedMesh) e = R && i < R.n && R.live[i] ? R.raw : m.instanceMatrix.array; else { m.updateMatrixWorld(); e = m.matrixWorld.elements; }
        const o = m.isInstancedMesh ? i * 16 : 0;
        const sx = Math.hypot(e[o], e[o + 1], e[o + 2]), sy = Math.hypot(e[o + 4], e[o + 5], e[o + 6]), sz = Math.hypot(e[o + 8], e[o + 9], e[o + 10]);
        if (!(sz > 1e-4) || e[o + 13] < -5000 || Math.abs(e[o + 12]) + Math.abs(e[o + 13]) + Math.abs(e[o + 14]) < 1e-6) continue;
        const lx = b.cx, ly = b.cy, lz = b.cz;
        const cx = e[o] * lx + e[o + 4] * ly + e[o + 8] * lz + e[o + 12], cy = e[o + 1] * lx + e[o + 5] * ly + e[o + 9] * lz + e[o + 13], cz = e[o + 2] * lx + e[o + 6] * ly + e[o + 10] * lz + e[o + 14];
        if (Math.abs(cx - cp.x) > maxD || Math.abs(cz - cp.z) > maxD) continue;
        const L = 2 * b.hz * sz, r = Math.max(b.hy * sy, 0.3 * b.hx * sx, 0.03), half = Math.max(b.hz * sz - r, 0);
        const ax = e[o + 8] / sz, ay = e[o + 9] / sz, az = e[o + 10] / sz;
        const dd = Math.max(Math.abs(cx - cp.x), Math.abs(cz - cp.z));   // avoid.js steers smaller animals only near the camera (FISH_R 50, MID_R 60, BIGC_R 120); beyond that they are a few pixels, and are not judged
        if ((L < 0.7 && dd > 50) || (L >= 0.7 && L < 1.4 && dd > 60) || (L >= 1.4 && L < 3 && dd > 120)) continue;
        out.push({ name: m.name.replace(/^(encounter|shark|schools|reeflife|critter|pelagic)-/, '$1:'), i, cls: classOf(L), L, r, ax: cx - ax * half, ay: cy - ay * half, az: cz - az * half, bx: cx + ax * half, by: cy + ay * half, bz: cz + az * half, cx, cy, cz });
      }
    }
    return out;
  }
  // closest distance between segments p1q1 and p2q2
  function segDist(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z) {
    const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z, d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z, rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
    const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
    let s, t; const c = d1x * rx + d1y * ry + d1z * rz;
    if (a < 1e-9 && e < 1e-9) { s = t = 0; }
    else if (a < 1e-9) { s = 0; t = Math.min(1, Math.max(0, f / e)); }
    else if (e < 1e-9) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
    else {
      const bb = d1x * d2x + d1y * d2y + d1z * d2z, den = a * e - bb * bb;
      s = den > 1e-9 ? Math.min(1, Math.max(0, (bb * f - c * e) / den)) : 0;
      t = (bb * s + f) / e;
      if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); } else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (bb - c) / a)); }
    }
    const dx = rx + d1x * s - d2x * t, dy = ry + d1y * s - d2y * t, dz = rz + d1z * s - d2z * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  // the boat as the animals must see her: a box hull (beam, draught, deck at +1) from her real tier size
  let TIERS = null; import('/shipyard.js').then((m) => { TIERS = m.TIERS; }).catch(() => {});
  function boatHull() {
    const b = T.boat, tier = T.yard?.shown?.tier | 0, Ti = TIERS ? TIERS[tier] : { beam: 2.3, draught: 1.65, bow: 3.6, stern: 3.3 };
    const h = b.heading, fx = Math.sin(h), fz = Math.cos(h);
    const hs = b.hullShape;   // shipyard.js: the planform of her hull (an ellipse)
    if (hs) return { x: b.position.x, z: b.position.z, fx, fz, hb: hs.b, dr: Ti.draught, bow: hs.c + hs.a, stern: hs.a - hs.c, top: 1.0, pw: 2 };
    return { x: b.position.x, z: b.position.z, fx, fz, hb: Ti.beam / 2, dr: Ti.draught, bow: Ti.bow, stern: Ti.stern, top: 1.0, pw: 4 };
  }
  // distance from point to hull box (negative inside), in the boat frame
  function hullDist(H, x, y, z) {
    const dx = x - H.x, dz = z - H.z, lz = dx * H.fx + dz * H.fz, lx = dx * H.fz - dz * H.fx;
    const hl = (H.bow + H.stern) / 2, uu = Math.abs((lz - (H.bow - H.stern) / 2) / hl), hbz = uu >= 1 ? 0.15 : H.hb * Math.sqrt(Math.max(1 - (H.pw === 2 ? uu * uu : uu * uu * uu * uu), 0.02)), ex = Math.abs(lx) - hbz, ez = Math.max(-H.stern - lz, lz - H.bow), ey = Math.max(-H.dr - y, y - H.top);
    const ox = Math.max(ex, 0), oy = Math.max(ey, 0), oz = Math.max(ez, 0);
    const out = Math.hypot(ox, oy, oz); return out > 0 ? out : Math.max(ex, ey, ez);
  }
  const worse = (cat, key, pen, frac, info) => { const c = cat[key] ??= { pen: 0, frac: 0, n: 0, info: '' }; if (pen > 0) c.n++; if (pen > c.pen) { c.pen = pen; c.info = info; } if (frac > c.frac) c.frac = frac; };
  /** One snapshot; returns { n, cat: { 'whale-boat': { pen, frac, n, info }, ... } } (pen in metres, frac = pen / (rA + rB)). */
  function scan(o = {}) {
    const B = bodies(o.maxD ?? 220, !!o.raw), cat = {}, H = boatHull(), ch = T.boat.anchored ? T.boat.anchorPoint : null;
    const ground = (x, z) => { const g = T.world.groundAt(x, z); return Number.isFinite(g) ? g : -30; };
    const hz = {}; for (let k = 0; k < B.length; k++) { const q = B[k], key = Math.floor(q.cx / 12) + ',' + Math.floor(q.cz / 12); (hz[key] ??= []).push(k); }
    const cls = (a, b) => (a.cls === b.cls ? a.cls + '-' + b.cls : [a.cls, b.cls].sort((x, y) => ['whale', 'big', 'mid', 'fish'].indexOf(x) - ['whale', 'big', 'mid', 'fish'].indexOf(y)).join('-'));
    for (let k = 0; k < B.length; k++) {
      const a = B[k], gx = Math.floor(a.cx / 12), gz = Math.floor(a.cz / 12);
      if (a.cls !== 'fish') for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
        const list = hz[(gx + ix) + ',' + (gz + iz)]; if (!list) continue;
        for (const j of list) { if (j <= k) continue; const q = B[j]; if (q.name === a.name && a.cls !== 'whale' && a.cls !== 'big') continue;
          const d = segDist(a.ax, a.ay, a.az, a.bx, a.by, a.bz, q.ax, q.ay, q.az, q.bx, q.by, q.bz), pen = a.r + q.r - d;
          worse(cat, cls(a, q), pen, pen / (a.r + q.r), a.name + ' x ' + q.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0)); }
      }
      else for (let ix = -1; ix <= 1; ix++) for (let iz = -1; iz <= 1; iz++) {   // fish: against bigger animals and, within a school, each other
        const list = hz[(gx + ix) + ',' + (gz + iz)]; if (!list) continue;
        for (const j of list) { if (j === k) continue; const q = B[j]; if (q.cls === 'fish' && (j < k || q.name !== a.name)) continue;
          const d = segDist(a.ax, a.ay, a.az, a.bx, a.by, a.bz, q.ax, q.ay, q.az, q.bx, q.by, q.bz), pen = a.r + q.r - d;
          worse(cat, 'fish-' + (q.cls === 'fish' ? 'fish' : q.cls), pen, pen / (a.r + q.r), a.name + ' x ' + q.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0)); }
      }
      if (a.cls === 'fish' && !(o.fishBoat)) { /* fish vs boat still counted below */ }
      // boat hull: nine points along the axis, depth of the deepest one inside the box plus the body radius
      let hd = 1e9; for (let s = 0; s <= 8; s++) { const u = s / 8; hd = Math.min(hd, hullDist(H, a.ax + (a.bx - a.ax) * u, a.ay + (a.by - a.ay) * u, a.az + (a.bz - a.az) * u)); }
      worse(cat, a.cls + '-boat', a.r - hd, (a.r - hd) / a.r, a.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0));
      if (ch) {   // anchor chain: straight from the bow roller to the anchor
        const rx = H.x + H.fx * H.bow, rz = H.z + H.fz * H.bow, d = segDist(a.ax, a.ay, a.az, a.bx, a.by, a.bz, rx, 0, rz, ch.x, -ch.depth, ch.z), pen = a.r + 0.06 - d;
        worse(cat, a.cls + '-chain', pen, pen / (a.r + 0.06), a.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0));
      }
      // seabed and surface (centre line samples)
      let sp = -1e9, up = -1e9;
      for (let s = 0; s <= 4; s++) { const u = s / 4, x = a.ax + (a.bx - a.ax) * u, y = a.ay + (a.by - a.ay) * u, z = a.az + (a.bz - a.az) * u;
        sp = Math.max(sp, ground(x, z) - (y - a.r)); const H0 = T.ocean.heightAt(x, z, T.clock.t); if (y < H0 - 0.3 * a.r) up = Math.max(up, (y + a.r) - H0); }
      if (a.cls !== 'fish' || sp > 0) worse(cat, a.cls + '-seabed', sp, sp / (2 * a.r), a.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0));
      if (up > -1e8) worse(cat, a.cls + '-surface', up, up / (2 * a.r), a.name + ' @' + a.cx.toFixed(0) + ',' + a.cy.toFixed(1) + ',' + a.cz.toFixed(0));
    }
    return { n: B.length, list: o.names ? B : null, cat, byCls: B.reduce((m, q) => (m[q.cls] = (m[q.cls] || 0) + 1, m), {}) };
  }
  /** Accumulate the worst of many scans. */
  function merge(acc, s) {
    acc.frames = (acc.frames || 0) + 1; acc.maxN = Math.max(acc.maxN || 0, s.n); acc.cat ??= {}; acc.names ??= {}; for (const q of (s.list || [])) acc.names[q.name] = q.cls + ' L=' + q.L.toFixed(1);
    for (const [k, v] of Object.entries(s.cat)) { const c = acc.cat[k] ??= { pen: 0, frac: 0, frames: 0, info: '' }; if (v.n > 0 && v.pen > 0.02) c.frames++; if (v.pen > c.pen) { c.pen = v.pen; c.info = v.info; } c.frac = Math.max(c.frac, v.frac); }
    return acc;
  }
  return { bodies, scan, merge, boatHull, hullDist, segDist };
})();
