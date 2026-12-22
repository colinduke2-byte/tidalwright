// The town kit (Gullhaven): house count and silhouettes, triangle and call budget, props clear of buildings, benches on legs and on the
// ground, boats riding the swell, lit windows and lamp glow at night, and the far version (lights from 2.6 km at night).
// node --import ./tests/zone/on-index.mjs tests/town/kit-test.mjs
import { open } from '../zone/harness.mjs';
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11&mute=1');
const A = await h.ev(async () => {
  const T = window.__tw; T.freeze = true; T.noRender = true; localStorage.clear();
  const L = T.town.computeLayout(), H = (x, z) => T.world.groundAt(x, z);
  __twTeleport(L.spots.head.x, L.spots.head.z, 'walk');
  for (let i = 0; i < 80 && !T.town.built; i++) T.advance(0.5);
  T.advance(1);
  const parts = T.town.parts, Kit = await import('/town-kit.js');
  const keys = Object.keys(L.doors), houses = keys.length;
  const inBox = (x, z, b, m = 0) => { const cs = Math.cos(b.rot), sn = Math.sin(b.rot), dx = x - b.x, dz = z - b.z, lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; return Math.abs(lx) < b.hw - m && Math.abs(lz) < b.hd - m; };
  const houseBoxes = parts.boxes.filter((b) => b.hw && b.top > b.rot * 0 + 1 && b.hd);
  let bad = 0; for (const o of parts.obstacles) if (o.r >= 0.15) for (const b of parts.boxes) if (inBox(o.x, o.z, b)) { bad++; break; }
  // a kit bench: legs reach the ground, the seat is at sitting height
  const K = Kit.makeKit(() => 0); K.P.at(0, 0, 0, 0); Kit.prop.bench(K.P, 1.5, 1);
  const ys = []; for (let i = 1; i < K.solid.pos.length; i += 3) ys.push(K.solid.pos[i]);
  const legVerts = ys.filter((y) => y < 0.1).length, minY = Math.min(...ys), maxSeat = Math.max(...ys.filter((y) => y < 0.6));
  const bn = parts.benches.filter((b) => !b.platform), benchHi = Math.max(...bn.map((b) => b.y - H(b.x, b.z))), benchLo = Math.min(...bn.map((b) => b.y - H(b.x, b.z)));
  const specSig = new Set(); // silhouettes: ridge direction, hip, storeys, dormers, lean-to, turret, boards, big door
  const spec = {}; for (const m of parts.specs) { const s = m.s; specSig.add([s.ridge, !!s.hip, s.storeys, (s.dormers || []).length, !!s.leanTo, !!s.turret, !!s.boards, !!s.big, !!s.bayAt].join()); spec[m.key] = 1; }
  const near = T.scene.getObjectByName('town-near'); let meshes = 0, tris = 0; near.traverse((o) => { if (o.isMesh && o.geometry && o.visible) { meshes++; tris += Math.min(o.geometry.drawRange.count, o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } });   // (the town's areas share one buffer: each counts its own stretch)
  const bld = T.scene.getObjectByName('town-buildings'), sh = T.scene.getObjectByName('town-shadow');
  const oc = T.ocean; let boatErr = 0; T.advance(0.5);
  for (const q of parts.boats) { const hh = oc.heightAt(q.x, q.z, T.clock ? T.clock.t : 0); boatErr = Math.max(boatErr, Math.abs(q.m.position.y - hh)); }
  const floors = Object.values(L.B).filter(Boolean).concat(L.cottages).map((f) => ({ gap: f.y - f.front.y, lo: f.lo, ground: H(f.x, f.z), y: f.y }));
  return { houses, boxes: parts.boxes.length, bad, legVerts, minY, maxSeat, benchHi, benchLo, benches: parts.benches.length, sigs: specSig.size, meshes, tris, solidTris: parts.solidTris, bldShadow: bld.castShadow, proxy: !!sh && sh.castShadow, proxyTris: sh && sh.geometry.attributes.position.count / 3, boats: parts.boats.length, boatErr, maxGap: Math.max(...floors.map((f) => f.gap)), minGap: Math.min(...floors.map((f) => f.gap)), signs: !!T.scene.getObjectByName('town-signs'), keys };
});
ok(A.houses === 23, 'twenty-three doors (office, tavern, chandlery, slip shed, two lofts, cannery, ice house, school, museum, aquarium, twelve cottages; the fish market is an open hall)', A.houses);
ok(A.sigs >= 5, 'at least five distinct silhouettes', A.sigs);
ok(A.bad === 0, 'no prop inside a building or a plot', A.bad);
ok(A.legVerts > 8 && A.minY > -0.001 && A.minY < 0.01 && A.maxSeat > 0.4 && A.maxSeat < 0.6, 'a bench has legs to the ground and a seat at sitting height', { legVerts: A.legVerts, minY: A.minY, seat: A.maxSeat });
ok(A.benches >= 7 && A.benchHi < 0.05 && A.benchLo > -0.5, 'benches stand on the ground (sunk, not floating, not buried)', { n: A.benches, hi: A.benchHi, lo: A.benchLo });
ok(A.minGap > 0.15 && A.maxGap < 3.2, 'doors stand above the street by a flight of steps, not a pedestal', { min: A.minGap, max: A.maxGap });
ok(A.solidTris < 90000 && A.tris < 120000, 'town triangles within budget (main pass; the shadow proxy is separate)', { solid: A.solidTris, all: A.tris });
ok(A.meshes <= 18, 'town draw calls within budget', A.meshes);
ok(A.bldShadow === false && A.proxy && A.proxyTris < 4000, 'shadows come from a coarse proxy, not the detailed mesh', { bldShadow: A.bldShadow, proxyTris: A.proxyTris });
ok(A.boats >= 3, 'moored boats in the harbour', A.boats);
ok(A.boatErr < 0.6, 'boats ride the swell', A.boatErr);
ok(A.signs, 'signs on the shops (one atlas mesh)');

// ---- night: lit windows and glow, the lamps' light on the quay
const B = await h.ev(async () => {
  const T = window.__tw, parts = T.town.parts, lit = (Ly) => { const a = Ly.attr.array; let n = 0; for (let i = 0; i < a.length; i += 3) if (a[i] + a[i + 1] + a[i + 2] > 0.3) n++; return n; };
  T.state.g.time = 11 / 24 * 1200; T.advance(3); const day = [lit(parts.glassL), lit(parts.glowL)];
  T.state.g.time = 23 / 24 * 1200; T.advance(6); const night = [lit(parts.glassL), lit(parts.glowL)];
  return { day, night, nGlass: parts.glassL.owner.length, nGlow: parts.glowL.owner.length };
});
ok(B.night[0] > B.day[0] + 30 && B.night[1] > B.day[1] + 100, 'at 23:00 windows are lit and the ground glows; by day they are not', B);

// ---- the far town: built from 2.6 km, drawn when the near town is not, lit at night
const C = await h.ev(async () => {
  const T = window.__tw, L = T.town.layout, far = L.W(2600, 0);
  __twTeleport(far.x, far.z, 'helm');
  for (let i = 0; i < 160 && !(T.town.farBuilt && !T.town.built); i++) T.advance(0.5);
  T.advance(2);
  const g = T.scene.getObjectByName('town-far-shell'), gl = T.scene.getObjectByName('town-far-glow'), n = (m) => m.geometry.attributes.position.count / 3;
  const glowSum = () => { const a = gl.geometry.attributes.color.array; let s = 0; for (let i = 0; i < a.length; i++) s += a[i]; return s; };
  T.state.g.time = 11 / 24 * 1200; T.advance(3); const day = glowSum();
  T.state.g.time = 23 / 24 * 1200; T.advance(6); const night = glowSum();
  return { farBuilt: T.town.farBuilt, farVisible: T.town.farVisible, nearBuilt: T.town.built, tris: n(g) + n(gl), day, night };
});
ok(C.farBuilt && C.farVisible && !C.nearBuilt, 'at 2.6 km the far town is drawn and the near town is not', C);
ok(C.tris < 6000, 'the far town is cheap (two calls)', C.tris);
ok(C.night > C.day + 50, 'the far town shows lit windows and lamps at night', { day: C.day.toFixed(1), night: C.night.toFixed(1) });
ok(h.errors.length === 0, 'no console errors', h.errors);
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close(); process.exit(fails ? 1 : 0);
