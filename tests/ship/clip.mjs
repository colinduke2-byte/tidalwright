// Clipping test for every boat tier: node --import ./tests/zone/on-index.mjs tests/ship/clip.mjs [tiers] [--quick] [--json=out.json]
// Builds each tier with every upgrade fitted (and each figurehead), takes the boat's named parts (ship.js makeBatch tags:
// hull, deck, cap, house0.., mast0.., shrouds0.., stays, backstay, crane, rods, ...) in the boat's own frame and counts
// triangle pairs that cut through each other (each triangle is inset 4 mm first, so parts that only touch are not counted).
//   cabin    the walk-in cabin below (cabins.js buildInterior, with every part fitted) against the boat's own parts
//   static   every pair of parts, except the listed mounts (a part fixed to another: a stanchion in its rail, a crane on the deck)
//   sailing  the moving parts (each sail, boom, the ensign, pennant and burgee) against everything, over the points of sail
//            on both tacks, across the full sheet range (all sails ganged, and each group eased or hardened apart) and every reef
//   --lv=N   no part above level N (1 basic, 2 good; default every part at its best)   --look=finish:1,cloth:2,rope:3,boot:2   extra looks
// Prints one line per clash: tier, the two parts, how many triangle pairs, and (sailing) the worst case. Exit code 1 on any clash.
import { createRequire } from 'module';
import { writeFileSync } from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2);
const tiers = (args.find((a) => /^\d+(,\d+)*$/.test(a)) || '0,1,2,3,4,5,6,7,8').split(',').map(Number);
const LV = +((args.find((a) => a.startsWith('--lv=')) || '').slice(5)) || 9;
const LOOK = Object.fromEntries((args.find((a) => a.startsWith('--look=')) || '').slice(7).split(',').filter(Boolean).map((q) => q.split(':')).map(([k, v]) => [k, +v]));
const QUICK = args.includes('--quick'), JSON_OUT = (args.find((a) => a.startsWith('--json=')) || '').slice(7);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 480, height: 300 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.goto('http://127.0.0.1:9/index.html?play=1&hour=11');
await page.waitForFunction(() => window.__tw && window.__tw.player && window.__tw.yard, null, { timeout: 180000 });

const results = await page.evaluate(async ([tiers, QUICK, LV, LOOK]) => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  const THREE = await import('three'); const Y = await import('./shipyard.js');
  const { boat, yard, player, state, ocean } = tw;
  const model = boat.debug.model, root = model.root;
  const upFor = (tier) => { const o = {}; for (const k of Y.UP_KEYS) if (Y.partFits(tier, k)) o[k] = Math.min(LV, Y.UPGRADES[k].levels.length); return o; };   // every part that fits her, no higher than --lv
  const CAB = await import('./cabins.js').catch(() => null);   // the walk-in cabins, if this build has them

  // Parts fixed to one another on purpose: [a, b] (a name, or a prefix ending in '*').
  const MOUNTS = [
    ['deck', '*'], ['hull', 'cap'], ['hull', 'keel'], ['hull', 'fenders'], ['cap', 'rails'], ['cap', 'shrouds*'], ['hull', 'shrouds*'], ['cap', 'fenders'],
    ['house*', 'mast*'], ['house*', 'partners'], ['mast*', 'partners'], ['mast*', 'shrouds*'], ['mast*', 'stays'], ['mast*', 'backstay'], ['stays', 'shrouds*'],
    ['mast*', 'mastcleats'], ['mast*', 'boom*'], ['mast*', 'nest'], ['nest', 'shrouds*'], ['mast*', 'lights'], ['shrouds*', 'lights'], ['mast*', 'glass'],
    ['stays', 'sprit'], ['stays', 'hull'], ['stays', 'cap'], ['stays', 'bobstay'], ['stays', 'roller'], ['stays', 'figurehead'], ['stays', 'whiskers'], ['sprit', 'bobstay'], ['sprit', 'whiskers'],
    ['sprit', 'samson'], ['sprit', 'hull'], ['sprit', 'cap'], ['sprit', 'figurehead'], ['hull', 'bobstay'], ['hull', 'figurehead'], ['cap', 'figurehead'], ['bobstay', 'figurehead'],
    ['hull', 'whiskers'], ['cap', 'whiskers'], ['hull', 'roller'], ['cap', 'roller'], ['roller', 'chain'], ['windlass', 'chain'], ['samson', 'windlass'], ['hull', 'chain'], ['cap', 'chain'],
    ['backstay', 'hull'], ['backstay', 'cap'], ['backstay', 'rails'],
    ['house*', 'door'], ['house*', 'lifering'], ['house*', 'horse'], ['house*', 'glass'], ['house*', 'nav'], ['house*', 'bunk'], ['house*', 'vents'], ['house*', 'stove'], ['house*', 'boathook'], ['house*', 'coils'], ['house*', 'blocks'], ['horse', 'blocks'],
    ['house*', 'battens'], ['house*', 'cockpit'],
    ['cockpit', 'winch'], ['cockpit', 'blocks'], ['cockpit', 'coils'], ['cockpit', 'tiller'], ['cockpit', 'captain'], ['tiller', 'captain'], ['tiller', 'hull'], ['tiller', 'keel'], ['keel', 'tiller'],
    ['hull', 'rails'], ['rails', 'cockpit'], ['rails', 'rodholders'], ['rods', 'rodholders'], ['rails', 'sternrods'], ['cap', 'sternrods'],
    ['hull', 'lanternpole'], ['cockpit', 'lanternpole'], ['lanternpole', 'glass'],
    ['hull', 'vane'], ['cap', 'vane'], ['hull', 'platform'], ['platform', 'ladder'], ['hull', 'sonar'], ['keel', 'sonar'], ['cockpit', 'sonar'],
    ['cap', 'crane'], ['hull', 'crane'], ['cap', 'signal'], ['hull', 'signal'], ['hull', 'plate'], ['keel', 'keel'],
    ['cap', 'cleats'], ['hull', 'cleats'], ['cap', 'rodholders'], ['hull', 'rodholders'], ['cap', 'lights'], ['hull', 'lights'], ['shrouds*', 'blocks'],
    ['hatch', 'stove'], ['glass', 'lights'], ['glass', 'sonar'], ['glass', 'bunk'], ['nav', 'glass'], ['glass', 'platform'], ['glass', 'livewell'],
    ['captain', 'captain'],
    // the helm seat (helmseats.js): it stands on the coamings (or the dinghy's thwart) and he sits on it; the foot grating lies on the sole, floorboards and ribs and his feet are on it
    ['helmseat', 'cockpit'], ['helmseat', 'captain'], ['helmseat', 'thwarts'], ['helmgrating', 'captain'], ['helmgrating', 'hull'], ['helmgrating', 'cockpit'], ['helmgrating', 'floor'], ['helmgrating', 'ribs'],
    // a ship's wheel (helmseats.js, Phase 14): its standard stands on the cockpit's sole by the grating, his hands are on its rim
    ['helmwheel', 'cockpit'], ['helmwheel', 'helmgrating'], ['helmwheel', 'captain'], ['helmwheel', 'tiller'],
    ['compass', 'house*'], ['compass', 'cockpit'], ['compass', 'thwarts'], ['compass', 'hull'], ['compass', 'nav'], ['compass', 'helmwheel'],   // the steering compass (helmseats.js): its box stands there, its card turns in the side lights' mesh
    ['cap', 'channels'], ['hull', 'channels'], ['shrouds*', 'channels'], ['house*', 'grabrails'], ['hull', 'bulwark'], ['cap', 'bulwark'],
    // the small open boats (dinghy, flats skiff): what is built into the hull, and what stands on what
    ['hull', 'ribs'], ['hull', 'floor'], ['hull', 'thwarts'], ['hull', 'cockpit'], ['hull', 'knees'], ['hull', 'case'], ['hull', 'locks'], ['hull', 'staff'], ['rails', 'staff'], ['hull', 'mast*'], ['hull', 'partners'],
    ['cap', 'thwarts'], ['cap', 'cockpit'], ['cap', 'knees'], ['cap', 'locks'], ['cap', 'staff'], ['cap', 'lanternpole'], ['cap', 'ribs'], ['cap', 'tiller'], ['cap', 'pplat'], ['cap', 'pole'],
    ['ribs', 'floor'], ['ribs', 'thwarts'], ['ribs', 'cockpit'], ['ribs', 'knees'], ['ribs', 'mast*'],
    ['floor', 'case'], ['floor', 'thwarts'], ['floor', 'cockpit'], ['floor', 'mast*'], ['floor', 'keel'], ['floor', 'captain'], ['floor', 'bucket'], ['floor', 'coils'],
    ['thwarts', 'case'], ['thwarts', 'mast*'], ['thwarts', 'knees'], ['thwarts', 'blocks'], ['thwarts', 'winch'], ['thwarts', 'keel'], ['thwarts', 'cockpit'], ['thwarts', 'captain'],
    ['case', 'keel'], ['case', 'blocks'], ['case', 'winch'], ['case', 'cockpit'], ['cockpit', 'staff'], ['cockpit', 'door'], ['cockpit', 'partners'], ['cockpit', 'mast*'], ['cockpit', 'keel'],
    ['cockpit', 'livewell'], ['cockpit', 'icebox'], ['cockpit', 'bucket'], ['cockpit', 'rodholders'], ['hull', 'pplat'], ['hull', 'pole'], ['hull', 'hatch'],
    ['rails', 'grill'], ['staff', 'grill'],   // the grill's clamp is bolted to the stern rail (galley.js), beside the ensign staff
    ['lugger*', 'hull'], ['lugger*', 'cap'], ['lugger*', 'bulwark'], ['lugger*', 'house*'], ['flap', 'hull'], ['flap', 'luggerknees'],   // the pearl lugger's diving gear stands on her deck, house and rail; her platforms hinge on her topsides
    ['junk*', 'hull'], ['junk*', 'cap'], ['junk*', 'bulwark'], ['junk*', 'rails'], ['junkderrick', 'mast1'], ['junkderrick', 'house1'], ['junkbow', 'roller'], ['junkbow', 'chain'], ['junkbow', 'figurehead'], ['junkquarter', 'rods'], ['junkquarter', 'rodholders'], ['junkquarter', 'grill'], ['junkquarter', 'signal'],   // the junk-rigged trader: her bow plate and raised quarters are built on her hull and rails; the derrick's heel is on the mainmast and its crutch on the hatch; the roller, the chain and the figurehead are on the bow plate; the rod holders are let into her corner posts, the grill hangs on her stern board and the signal gun's swivel stands in her quarter rail
    ['brig*', 'hull'], ['brig*', 'cap'], ['brig*', 'bulwark'], ['hullsknee', 'sprit'], ['barque*', 'hull'], ['barque*', 'cap'], ['barque*', 'bulwark'], ['yards', 'mast*'], ['yards', 'shrouds*'], ['yards', 'stays'],   // the brigantine's gear (brig.js): catheads through her rail, pin rails on legs inside her bulwarks; her bowsprit rests on the knee of her head; the barque's the same (barque.js), and her yards (all masts in one mesh) hang at her masts on their trusses, between her shrouds and under her stays
    ['ship-boat-falls', 'cap'],   // a ship's boat in davits (the barque's): each sling is hooked into her gunwale
    ['ketch*', 'hull'], ['ketch*', 'house*'],   // the expedition ketch's gear (ketch.js): the stem band lies on her stem, the dorades stand on her houses
    ['cat*', 'hull'], ['cat*', 'rodholders'], ['cat*', 'cleats'], ['cat*', 'cap'], ['cat*', 'bulwark'], ['cat*', 'cat*'], ['cat*', 'rails'], ['cat*', 'stays'], ['cat*', 'backstay'], ['cat*', 'platform'], ['cat*', 'windlass'], ['cat*', 'roller'], ['cat*', 'chain'], ['cat*', 'lights'], ['cat*', 'plate'], ['catnav', 'house0'],   // the catamaran: her beams, catwalk, net and rudders join her hulls; the taffrail, the stays and the ground tackle stand on them; her compass is set in the house's after face
    ['yacht*', 'hull'], ['yacht*', 'cap'], ['yacht*', 'bulwark'], ['yachtroof', 'house0'], ['yachtstem', 'stays'], ['yachtsky', 'glass'], ['yachtrail', 'rodholders'], ['yachtrail', 'grill'], ['yachtrudder', 'tiller'],   // the racing yacht (yacht.js): her deck gear on her deck and covering board, the forestay at her stem head, the skylight's panes, the rail at her counter, the halyard organisers, clutches and winches on her doghouse
    ['p2*', 'house*'], ['p2*', 'cap'], ['p2*', 'bulwark'], ['p2*', 'hull'], ['p2*', 'cockpit'], ['p2*', 'cat*'],   // parts2.js: a board on a house face, a hauler's post through the rail, a chair on the cockpit sole, gear on the catamaran's deck
    ['smack*', 'hull'], ['smack*', 'cap'], ['smack*', 'bulwark'], ['smack*', 'house*'], ['smack*', 'battens'], ['smack*', 'partners'],   // the fishing smack's deck gear stands on her deck and houses and rail
    ['hulls*', 'hull'], ['hulls*', 'cap'], ['hulls*', 'bulwark'], ['hulls*', 'keel'], ['hulls*', 'hulls*'], ['hulls*', 'shrouds*'], ['hulls*', 'bobstay'], ['hulls*', 'figurehead'], ['hulls*', 'p2*'], ['hulls*', 'channels'],   // hulls.js: rubbing strakes, stem and knee on the hull; chainplates, the bobstay's eye and a figurehead bolted through them
    ['outrig*', 'hull'], ['outrig*', 'cap'], ['outrig*', 'outrig*'], ['outrig*', 'lanternpole'], ['outrig*', 'staff'], ['p2*', 'outrig*'], ['hullsstem', 'cap'],   // the reef outrigger (outrigger.js): her booms lashed across her gunwales, the float pegged to them, the platform on them, her stern light's post on the fore boom, the ensign staff in the float, the water casks on the platform, her carved ends on the gunwale's capping
    ['fjord*', 'hull'], ['fjord*', 'cap'], ['fjord*', 'floor'], ['fjord*', 'ribs'], ['fjord*', 'fjord*'], ['p2*', 'floor'], ['hullsstem', 'staff'], ['hullsstem', 'lanternpole'], ['hullsstem', 'stays'], ['lanternpole', 'staff'], ['fjord*', 'nav'],   // the fjord boat (fjordboat.js): her cuddy and fish well built on her gunwales, floor and ribs; gear standing on her floorboards; the ensign staff and the stern light's iron in her sternpost's head, the forestay at her stem head; her stern light's iron by the staff, her sidelights on chocks
    ['house*', 'fiferail'], ['sprit', 'lights'], ['rails', 'shrouds*'], ['winch', 'blocks'], ['bulwark', 'sprit'], ['bulwark', 'figurehead'], ['bulwark', 'chain'], ['bulwark', 'crane'], ['bobstay', 'whiskers'], ['stays', 'backstay'], ['bulwark', 'shrouds*'],
  ];
  const match = (p, n) => (p === '*' ? true : p.endsWith('*') ? n.startsWith(p.slice(0, -1)) : p === n);
  const mounted = (a, c) => MOUNTS.some(([p, q]) => (match(p, a) && match(q, c)) || (match(p, c) && match(q, a)));

  // ── geometry in the boat's frame ──
  const inv = new THREE.Matrix4(), mrel = new THREE.Matrix4(), v = new THREE.Vector3();
  function trisOf(mesh, from = 0, to = Infinity, out = []) {
    mrel.multiplyMatrices(inv, mesh.matrixWorld);
    const g = mesh.geometry, P = g.attributes.position, I = g.index, n = I ? I.count : (g.drawRange.count !== Infinity ? Math.min(P.count, g.drawRange.count) : P.count);
    const t0 = Math.floor(from / 3) * 3, t1 = Math.min(n, to);
    for (let i = t0; i + 2 < t1; i += 3) {
      const t = new Float64Array(9);
      for (let k = 0; k < 3; k++) { const vi = I ? I.getX(i + k) : i + k; if (mesh.isSkinnedMesh) mesh.getVertexPosition(vi, v); else v.fromBufferAttribute(P, vi);   // (the sailor as posed, not as modelled)
        v.applyMatrix4(mrel); t[k * 3] = v.x; t[k * 3 + 1] = v.y; t[k * 3 + 2] = v.z; }
      // inset 4 mm toward the centroid (parts that only touch are not clashes)
      const cx = (t[0] + t[3] + t[6]) / 3, cy = (t[1] + t[4] + t[7]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
      for (let k = 0; k < 3; k++) { const dx = t[k * 3] - cx, dy = t[k * 3 + 1] - cy, dz = t[k * 3 + 2] - cz, l = Math.hypot(dx, dy, dz); if (l > 1e-9) { const s = Math.max(0, l - 0.004) / l; t[k * 3] = cx + dx * s; t[k * 3 + 1] = cy + dy * s; t[k * 3 + 2] = cz + dz * s; } }
      if (triArea(t) > 1e-10) out.push(t);
    }
    return out;
  }
  function triArea(t) { const ax = t[3] - t[0], ay = t[4] - t[1], az = t[5] - t[2], bx = t[6] - t[0], by = t[7] - t[1], bz = t[8] - t[2]; return Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx); }
  function partsOf(mesh, fallback, out) {
    const ps = mesh.userData.parts, n = mesh.geometry.attributes.position.count;
    if (!ps || !ps.length) { (out[fallback] ||= []).push(...trisOf(mesh)); return; }
    if (ps[0][1] > 0) (out[fallback] ||= []).push(...trisOf(mesh, 0, ps[0][1]));
    ps.forEach(([name, s], i) => { const e = i + 1 < ps.length ? ps[i + 1][1] : n; (out[name] ||= []).push(...trisOf(mesh, s, e)); });
  }
  // ── triangle intersection (Möller–Trumbore on each edge against the other triangle) ──
  function segTri(px, py, pz, qx, qy, qz, t) {
    const dx = qx - px, dy = qy - py, dz = qz - pz;
    const e1x = t[3] - t[0], e1y = t[4] - t[1], e1z = t[5] - t[2], e2x = t[6] - t[0], e2y = t[7] - t[1], e2z = t[8] - t[2];
    const hx = dy * e2z - dz * e2y, hy = dz * e2x - dx * e2z, hz = dx * e2y - dy * e2x, a = e1x * hx + e1y * hy + e1z * hz;
    if (Math.abs(a) < 1e-12) return false;
    const f = 1 / a, sx = px - t[0], sy = py - t[1], sz = pz - t[2], u = f * (sx * hx + sy * hy + sz * hz);
    if (u < 0 || u > 1) return false;
    const qx2 = sy * e1z - sz * e1y, qy2 = sz * e1x - sx * e1z, qz2 = sx * e1y - sy * e1x, w = f * (dx * qx2 + dy * qy2 + dz * qz2);
    if (w < 0 || u + w > 1) return false;
    const s = f * (e2x * qx2 + e2y * qy2 + e2z * qz2);
    return s >= 0 && s <= 1;
  }
  function triTri(A, B) {
    for (let k = 0; k < 3; k++) { const i = k * 3, j = ((k + 1) % 3) * 3; if (segTri(A[i], A[i + 1], A[i + 2], A[j], A[j + 1], A[j + 2], B)) return true; }
    for (let k = 0; k < 3; k++) { const i = k * 3, j = ((k + 1) % 3) * 3; if (segTri(B[i], B[i + 1], B[i + 2], B[j], B[j + 1], B[j + 2], A)) return true; }
    return false;
  }
  const box = (t) => [Math.min(t[0], t[3], t[6]), Math.min(t[1], t[4], t[7]), Math.min(t[2], t[5], t[8]), Math.max(t[0], t[3], t[6]), Math.max(t[1], t[4], t[7]), Math.max(t[2], t[5], t[8])];
  const boxOf = (ts) => { const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const t of ts) { const q = box(t); for (let k = 0; k < 3; k++) { r[k] = Math.min(r[k], q[k]); r[k + 3] = Math.max(r[k + 3], q[k + 3]); } } return r; };
  const overlap = (a, c) => a[0] <= c[3] && c[0] <= a[3] && a[1] <= c[4] && c[1] <= a[4] && a[2] <= c[5] && c[2] <= a[5];
  // a grid over one part's triangles (cells of 0.25 m) to look up candidates fast
  function grid(ts) {
    const G = new Map(), C = 0.25;
    ts.forEach((t, i) => { const q = box(t); for (let x = Math.floor(q[0] / C); x <= Math.floor(q[3] / C); x++) for (let y = Math.floor(q[1] / C); y <= Math.floor(q[4] / C); y++) for (let z = Math.floor(q[2] / C); z <= Math.floor(q[5] / C); z++) { const k = x + ',' + y + ',' + z; let a = G.get(k); if (!a) G.set(k, a = []); a.push(i); } });
    return { ts, G, C, box: boxOf(ts) };
  }
  function clash(A, gB) {   // A: triangles, gB: grid; returns the number of A's triangles that cut through B
    let n = 0; const C = gB.C, seen = new Set();
    for (const t of A) {
      const q = box(t); if (!overlap(q, gB.box)) continue;
      seen.clear(); let hit = false;
      for (let x = Math.floor(q[0] / C); x <= Math.floor(q[3] / C) && !hit; x++) for (let y = Math.floor(q[1] / C); y <= Math.floor(q[4] / C) && !hit; y++) for (let z = Math.floor(q[2] / C); z <= Math.floor(q[5] / C) && !hit; z++) {
        const a = gB.G.get(x + ',' + y + ',' + z); if (!a) continue;
        for (const i of a) { if (seen.has(i)) continue; seen.add(i); if (triTri(t, gB.ts[i])) { hit = true; break; } }
      }
      if (hit) { n++; if (!clash.at) clash.at = [(t[0] + t[3] + t[6]) / 3, (t[1] + t[4] + t[7]) / 3, (t[2] + t[5] + t[8]) / 3]; }
    }
    return n;
  }
  const where = () => { const a = clash.at; clash.at = null; return a ? ` at (${a.map((q) => q.toFixed(2)).join(', ')})` : ''; };

  // Pieces that touch nothing that holds them: union-find over every static triangle (a contact is an intersection, or a
  // vertex within 15 mm of the other triangle); everything not in the hull's group is reported with its part names.
  function ptTri(px, py, pz, t) {   // distance from a point to a triangle (Ericson, Real-Time Collision Detection 5.1.5)
    const ax = t[0], ay = t[1], az = t[2], abx = t[3] - ax, aby = t[4] - ay, abz = t[5] - az, acx = t[6] - ax, acy = t[7] - ay, acz = t[8] - az;
    const apx = px - ax, apy = py - ay, apz = pz - az, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    const D = (qx, qy, qz) => Math.hypot(px - qx, py - qy, pz - qz);
    if (d1 <= 0 && d2 <= 0) return D(ax, ay, az);
    const bpx = px - t[3], bpy = py - t[4], bpz = pz - t[5], d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return D(t[3], t[4], t[5]);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) { const w = d1 / (d1 - d3); return D(ax + w * abx, ay + w * aby, az + w * abz); }
    const cpx = px - t[6], cpy = py - t[7], cpz = pz - t[8], d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return D(t[6], t[7], t[8]);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return D(ax + w * acx, ay + w * acy, az + w * acz); }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return D(t[3] + w * (t[6] - t[3]), t[4] + w * (t[7] - t[4]), t[5] + w * (t[8] - t[5])); }
    const dn = 1 / (va + vb + vc), v2 = vb * dn, w2 = vc * dn;
    return D(ax + abx * v2 + acx * w2, ay + aby * v2 + acy * w2, az + abz * v2 + acz * w2);
  }
  function islands(parts, names) {
    const T = [], owner = [];
    for (const n of names) if (n !== 'captain' && n !== 'plate') for (const t of parts[n]) { T.push(t); owner.push(n); }
    const up = T.map((_, i) => i), find = (i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; }, join = (i, j) => { i = find(i); j = find(j); if (i !== j) up[i] = j; };
    const g = grid(T), C = g.C, E = 0.015;
    T.forEach((t, i) => {
      const q = box(t);
      for (let x = Math.floor((q[0] - E) / C); x <= Math.floor((q[3] + E) / C); x++) for (let y = Math.floor((q[1] - E) / C); y <= Math.floor((q[4] + E) / C); y++) for (let z = Math.floor((q[2] - E) / C); z <= Math.floor((q[5] + E) / C); z++) {
        const a = g.G.get(x + ',' + y + ',' + z); if (!a) continue;
        for (const j of a) {
          if (j <= i || find(i) === find(j)) continue;
          const u = T[j], r = box(u);
          if (r[0] > q[3] + E || q[0] > r[3] + E || r[1] > q[4] + E || q[1] > r[4] + E || r[2] > q[5] + E || q[2] > r[5] + E) continue;
          let near = triTri(t, u);
          for (let k = 0; k < 3 && !near; k++) near = ptTri(t[k * 3], t[k * 3 + 1], t[k * 3 + 2], u) < E || ptTri(u[k * 3], u[k * 3 + 1], u[k * 3 + 2], t) < E;
          if (near) join(i, j);
        }
      }
    });
    const hullRoot = find(owner.indexOf('hull')), groups = new Map();
    T.forEach((t, i) => { const r = find(i); if (r === hullRoot) return; let gq = groups.get(r); if (!gq) groups.set(r, gq = { names: new Set(), n: 0, at: [0, 0, 0] }); gq.names.add(owner[i]); gq.n++; gq.at[0] += t[0]; gq.at[1] += t[1]; gq.at[2] += t[2]; });
    return [...groups.values()].map((gq) => ({ names: [...gq.names].sort(), n: gq.n, at: gq.at.map((c) => c / gq.n) }));
  }

  const out = [];
  const settle = (s) => { for (let k = 0; k < Math.round(s * 30); k++) tw.advance(1 / 30); };
  for (const tier of tiers) {
    const figs = QUICK ? [1] : tier > 3 ? [0] : [0, 1, 2, 3];   // (the small boats carry no figurehead)
    // ── static: every part against every other ──
    let staticParts = null; const statics = new Map();
    for (const figure of figs) {
      yard.preview({ tier, owned: [0, 1, 2, 3], up: upFor(tier), look: { figure, pattern: 2, ...LOOK }, paid: {}, name: 'Sea Otter', cloth: 3 });
      player.setMode('helm'); boat.position.set(160, 0, -260); boat.speed = 0; tw.advance(0.5);
      root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
      const parts = {};
      for (const c of root.children) {
        if (c === model.boomPivot || model.extra?.booms?.some((bb) => bb.pivot === c) || c === model.hidden) continue;
        // the sailor sits up to windward on either tack (ocean.js capX, at most model.capMax off the middle): all three seats
        if (c === model.captain) { const x0 = c.position.x, cm = model.capMax ?? 0.38; for (const cx of [-cm, 0, cm]) { c.position.x = cx; c.updateMatrixWorld(true); c.traverse((o) => { if (o.isMesh && o.visible) (parts.captain ||= []).push(...trisOf(o)); }); } c.position.x = x0; c.updateMatrixWorld(true); continue; }
        if (c === model.tiller) { c.traverse((o) => { if (o.isMesh) (parts.tiller ||= []).push(...trisOf(o)); }); continue; }
        if (!c.isMesh || !c.visible && c !== model.detail) continue;
        if (c.geometry.type === 'PlaneGeometry') { (parts.plate ||= []).push(...trisOf(c)); continue; }
        if (c.material === model.navMat) { (parts.nav ||= []).push(...trisOf(c)); continue; }
        if (c.material === model.lanternMat) { (parts.glass ||= []).push(...trisOf(c)); continue; }
        if (c.userData.parts) partsOf(c, c.name || 'untagged', parts);
      }
      model.lantern.traverse((o) => { if (o.isMesh) (parts.glass ||= []).push(...trisOf(o)); });
      const names = Object.keys(parts).filter((k) => parts[k].length), grids = {};
      for (const k of names) grids[k] = grid(parts[k]);
      for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const a = names[i], c = names[j];
        if (mounted(a, c) || !overlap(grids[a].box, grids[c].box)) continue;
        clash.at = null; const n = clash(parts[a], grids[c]), at = where();
        if (n) { const k = a + '|' + c, w = statics.get(k); if (w) { w.n = Math.max(w.n, n); w.figs.push(figure); } else statics.set(k, { tier, kind: 'static', a, b: c, n, figs: [figure], loc: at }); }
      }
      // ── floating: every piece must hang together with the hull (union of triangles closer than 15 mm) ──
      for (const isl of islands(parts, names)) { const k = 'float|' + isl.names.join('+'); if (!statics.has(k)) statics.set(k, { tier, kind: 'float', a: isl.names.join('+'), b: 'nothing', n: isl.n, figs: [figure], at: isl.at }); else statics.get(k).figs.push(figure); }
      // ── shroud feet: the lowest point of each mast's shrouds must land on the rail (hull, cap rail or a channel) ──
      for (const n of names) if (n.startsWith('shrouds')) {
        const ts = parts[n]; let lo = 1e9; for (const t of ts) lo = Math.min(lo, t[1], t[4], t[7]);
        let worstD = 0, at = null;
        for (const t of ts) for (let k = 0; k < 3; k++) if (t[k * 3 + 1] < lo + 0.03) {
          let d = 1e9; for (const m of ['hull', 'deck', 'cap', 'channels']) if (parts[m]) for (const u of parts[m]) { const q = box(u); if (Math.abs(q[2] - t[k * 3 + 2]) > 0.6 && Math.abs(q[5] - t[k * 3 + 2]) > 0.6 && !(q[2] <= t[k * 3 + 2] && t[k * 3 + 2] <= q[5])) continue; d = Math.min(d, ptTri(t[k * 3], t[k * 3 + 1], t[k * 3 + 2], u)); }
          if (d > worstD) { worstD = d; at = [t[k * 3], t[k * 3 + 1], t[k * 3 + 2]]; }
        }
        if (worstD > 0.04 && !statics.has('foot|' + n)) statics.set('foot|' + n, { tier, kind: 'float', a: n + ' (foot)', b: 'rail', n: Math.round(worstD * 100), figs: [figure], at });
      }
      if (figure === figs[figs.length - 1]) staticParts = { parts, grids, names };
    }
    // ── the cabin below (cabins.js): every interior part against the boat's own parts. Openings that go through a
    //    deckhouse on purpose (the companionway, the portholes, the skylight well) are mounts. ──
    if (CAB) {
      const cab = CAB.buildInterior(tier, upFor(tier));
      if (cab) {
        const keep = inv.clone(); inv.identity(); cab.group.updateMatrixWorld(true);
        const cp = {}; cab.group.traverse((o) => { if (o.isMesh && o.userData.parts && o.name !== 'cabin-glass') partsOf(o, 'cabin', cp); });
        inv.copy(keep);
        const CMOUNT = [['cabin-companion', 'house*'], ['cabin-ports', 'house*'], ['cabin-skylight', 'house*'], ['cabin-skylight', 'bunk'], ['cabin-ports', 'glass'], ['cabin-skylight', 'glass'], ['cabin-stove', 'stove'],
          ['cabin-*', 'nav']];   // the boat's own sidelights are hidden while you are below (cabins.js hideNav)
        const cm = (a, c) => CMOUNT.some(([p, q]) => match(p, a) && match(q, c));
        const pl = staticParts || { parts: {}, grids: {}, names: [] };
        // (the 'inside' box, the whole room, is left out: it hides the moving ropes, and the hull there must not clash)
        // below, ship.js SHIP_CUT does not draw the boat inside the cabin's openings (the portholes, the companionway, the
        // skylight and the deck under the house): those triangles (by their centre) are not there to clash with
        const C = cab.plan.cuts, inCut = (t) => {
          const x = (t[0] + t[3] + t[6]) / 3, y = (t[1] + t[4] + t[7]) / 3, z = (t[2] + t[5] + t[8]) / 3, ax = Math.abs(x);
          for (const [x0, py, pz, r] of C.ports) if (ax > x0 && ax < x0 + 0.16 && Math.hypot(y - py, z - pz) < r) return true;
          for (const b of C.boxes) if (b[5] !== 'inside' && ax < b[0] && y > b[1] && y < b[2] && z > b[3] && z < b[4]) return true;
          return false;
        };
        // big triangles (a deck plank run, a hull panel) are split near the cabin until they are small, so the cut is
        // judged piece by piece
        const cb = boxOf([].concat(...Object.values(cp))), near = (t) => overlap(box(t), cb);
        const split = (t, out) => {
          const e = Math.max(Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]), Math.hypot(t[6] - t[3], t[7] - t[4], t[8] - t[5]), Math.hypot(t[0] - t[6], t[1] - t[7], t[2] - t[8]));
          if (e < 0.06 || !near(t)) { if (!inCut(t)) out.push(t); return; }
          const m = (i, j) => [(t[i] + t[j]) / 2, (t[i + 1] + t[j + 1]) / 2, (t[i + 2] + t[j + 2]) / 2], a = t.slice(0, 3), b = t.slice(3, 6), c = t.slice(6, 9), ab = m(0, 3), bc = m(3, 6), ca = m(6, 0);
          for (const q of [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]) split(Float64Array.from(q.flat()), out);
        };
        const gc = {}; for (const c of pl.names) { const ts = []; for (const t of pl.parts[c]) split(t, ts); gc[c] = ts.length ? grid(ts) : null; }
        for (const a of Object.keys(cp)) { if (!cp[a].length) continue; const ga = grid(cp[a]);
          for (const c of pl.names) { const gb = gc[c]; if (!gb || cm(a, c) || c === 'captain' || !overlap(ga.box, gb.box)) continue; clash.at = null; const n = clash(cp[a], gb), at = where(); if (n) out.push({ tier, kind: 'cabin', a, b: c, n, where: 'static' + at }); } }
        cab.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      }
    }
    for (const r of statics.values()) out.push({ ...r, where: r.at ? `near (${r.at.map((q) => q.toFixed(2)).join(', ')}), figures ${r.figs.join(' ')}` : `figures ${r.figs.join(' ')}${r.loc || ''}` });
    const { parts, grids, names } = staticParts;
    // ── the name on the transom must read from astern: rays from 10 m behind (dead astern and 30 degrees either side) ──
    if (parts.plate) {
      let hidden = 0, all = 0; const by = {};
      const pb = boxOf(parts.plate), cy = (pb[1] + pb[4]) / 2, cz = pb[2];
      for (const ang of [0, 0.5, -0.5]) for (let i = 0; i <= 8; i++) for (let j = 0; j <= 2; j++) {
        const x = pb[0] + (pb[3] - pb[0]) * (0.08 + 0.84 * i / 8), y = pb[1] + (pb[4] - pb[1]) * (0.2 + 0.3 * j), z = cz - 0.01;
        const ex = x + 10 * Math.sin(ang), ey = y + 1.5, ez = z - 10 * Math.cos(ang);
        all++;
        for (const n of names) {
          if (n === 'plate' || n === 'hull' || n === 'deck') continue;
          if (!parts[n].some((t) => segTri(x, y, z, ex, ey, ez, t))) continue;
          hidden++; by[n] = (by[n] || 0) + 1; break;
        }
      }
      if (hidden) out.push({ tier, kind: 'hides', a: Object.keys(by).join('+'), b: 'plate', n: hidden, where: `${hidden} of ${all} sight lines to the name are blocked (${Object.entries(by).map(([k, q]) => k + ' ' + q).join(', ')})` });
    }
    // ── sailing: sails, booms and flags against the boat and each other ──
    const worst = new Map();
    const plan = yard.plan, wind = ocean.wind;
    const twas = QUICK ? [38, 45, 90, 150] : [38, 45, 60, 90, 120, 150, 178];
    const sheets = QUICK ? [null, 1.5] : [null, 0.13, 0.6, 1.0, 1.5];
    const offs = tier && !QUICK ? [0, -0.7, 0.9] : [0];
    const reefs = QUICK ? [0, 3] : [0, 1, 2, 3];
    // The last case is at anchor with the sails down: lowered onto their booms, the headsails furled (ship.js makeBundles).
    const cases = []; let stowH = null;
    for (const side of [1, -1]) for (const twa of twas) for (const sheet of sheets) for (const off of offs) for (const reef of reefs) if (!(off !== 0 && (sheet === null || reef))) cases.push([side, twa, sheet, off, reef]);
    cases.push([0, 90, null, 0, 0]);
    for (const [side, twa, sheet, off, reef] of cases) {
      const stowed = side === 0;
      boat.position.set(160, 0, -260);
      boat.speed = stowed ? 0 : 3; if (stowed) stowH = boat.heading;   // (as the last case left her)
      boat.heading = wind.dir + Math.PI + (side || 1) * twa * Math.PI / 180;   // wind blows toward wind.dir? either way both tacks are covered
      boat.autoTrim = sheet === null; if (sheet !== null) boat.sheet = sheet;
      boat.reef = reef; if (plan) { plan.followReef(reef); for (const g of plan.groups) g.off = off; }
      if (stowed) {
        boat.restoreRig({ anchor: 1 }); settle(3);   // the anchor on the bottom and the sails furled, at once
        if (boat.anchorState !== 'set' || boat.hoist > 0.02) { out.push({ tier, kind: 'stowed', a: 'sails', b: 'down', n: 1, where: `the anchor is ${boat.anchorState} and the sails ${Math.round(boat.hoist * 100)}% up` }); continue; }
      } else settle(4);
      if (sheet !== null) boat.sheet = sheet;
      root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
      const dyn = {};
      const sailMeshes = [['sail0', model.main]];
      if (!tier) sailMeshes.push(['jib', model.jib]);
      (model.extra?.booms || []).forEach((bb) => sailMeshes.push(['sail' + bb.i, bb.sail]));
      (model.extra?.heads || []).forEach((h) => sailMeshes.push(['head-' + h.name, h.mesh]));
      (model.extra?.topsails || []).forEach((tm, ti) => sailMeshes.push(['topsail' + ti, tm.mesh]));
      for (const [n, m] of sailMeshes) if (m.visible && m.parent?.visible !== false) dyn[n] = trisOf(m);
      const pivots = [['boom0', model.boomPivot], ...(model.extra?.booms || []).map((bb) => ['boom' + bb.i, bb.pivot])];
      for (const [n, p] of pivots) p.children.forEach((c) => { if (c.isMesh && c.userData.parts) dyn[n] = (dyn[n] || []).concat(trisOf(c)); });
      for (const [n, m] of [['ensign', model.ensign], ['pennant', model.pennant], ['burgee', model.burgee]]) if (m.visible) dyn[n] = trisOf(m);
      const Bn = model.bundles;   // every roll of cloth aboard: reefs, lowered sails and furls (the ties hug them and are left out)
      if (Bn && Bn.mesh.visible) dyn.bundles = trisOf(Bn.mesh, 0, Bn.mesh.geometry.drawRange.count);
      const dn = Object.keys(dyn).filter((k) => dyn[k].length), dg = {};
      for (const k of dn) dg[k] = grid(dyn[k]);
      const cfg = stowed ? 'at anchor, the sails down' : `${side > 0 ? 'stbd' : 'port'} tack twa ${twa} sheet ${sheet === null ? 'auto' : sheet}${off ? ' off ' + off : ''} reef ${reef}`;
      const own = (d, s) => { const i = d.replace(/\D/g, ''); return (d.startsWith('sail') || d.startsWith('boom')) && (s === 'mast' + i || s === 'boom' + i || s === 'sail' + i)
        || (d.startsWith('head') && (s === 'stays' || s === 'sprit')) || (d === 'jib' && (s === 'stays' || s === 'sprit')) || (d === 'pennant' && (s.startsWith('mast') || (model.extra?.pennantBoom && s === 'boom' + model.extra.pennantBoom.i)))   // (the lugger's flies from a staff at her main yard's peak)
       
        || (d === 'burgee' && s.startsWith('shrouds')) || (d === 'ensign' && (s === 'backstay' || s === 'staff' || (model.extra?.ensignBoom?.m.lug && s === 'boom' + model.extra.ensignBoom.i))) || (d.startsWith('sail') && s.startsWith('boom') && d.slice(4) === s.slice(4))
        // a roll lies on its boom, against the reef band of its own sail, and round a stay with its headsail's luff in it
        || (d === 'bundles' && (s.startsWith('boom') || s.startsWith('topsail') || s.startsWith('sail') || s === 'stays' || s === 'sprit' || s === 'jib' || s.startsWith('head-'))); };
      const note = (a, c, n) => { const at = where(); if (!n) return; const k = a + ' x ' + c, w = worst.get(k); if (!w || n > w.n) worst.set(k, { n, cfg: cfg + at, count: (w?.count || 0) + 1 }); else w.count++; };
      for (const d of dn) {
        for (const s of names) if (!own(d, s) && overlap(dg[d].box, grids[s].box)) { clash.at = null; note(d, s, clash(dyn[d], grids[s])); }
        for (const e of dn) if (e > d && !own(d, e) && !own(e, d) && overlap(dg[d].box, dg[e].box)) { clash.at = null; note(d, e, clash(dyn[d], dg[e])); }
      }
    }
    // stowed again, the sails up and her heading back, for the next tier (the sailor sits to windward: the static check sees him there)
    if (boat.anchorState !== 'up') { boat.restoreRig({ anchor: 0 }); if (stowH !== null) boat.heading = stowH; settle(12); }
    for (const [k, w] of worst) { const [a, c] = k.split(' x '); out.push({ tier, kind: 'sailing', a, b: c, n: w.n, where: w.cfg, cases: w.count }); }
  }
  boat.autoTrim = true; yard.preview(null);
  return out;
}, [tiers, QUICK, LV, LOOK]);

let bad = 0;
for (const r of results) { bad++; console.log(r.kind === 'float' ? (r.b === 'rail' ? `tier ${r.tier} float   ${r.a}: ${r.n} cm off the deck or rail, ${r.where}` : `tier ${r.tier} float   ${r.a}: ${r.n} triangles hang free, ${r.where}`) : r.kind === 'hides' ? `tier ${r.tier} hides   ${r.a} in front of the name: ${r.where}`
  : `tier ${r.tier} ${r.kind.padEnd(7)} ${r.a} x ${r.b}: ${r.n} triangles${r.cases ? ` in ${r.cases} cases, worst: ` : ', '}${r.where}`); }
console.log(bad ? `${bad} clashes` : 'no clashes', '| errors', errs.length, errs.slice(0, 3).join(' | '));
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(results, null, 1));
await b.close();
process.exit(bad ? 1 : 0);
