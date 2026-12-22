// Longfjord's inner walls (regions/north/islands/fjordland.js innerWalls; the record's fjord.chutes and fjord.strands). Node only:
//   node --import ./tests/zone/on-index.mjs tests/region/north-walls-node.mjs
// 1. the chutes: at uneven distances and of different sizes, clear of the cairns and of Ravenhithe; each cone of debris runs down to the water at a slope a
//    walker can climb and ends under rock that holds them; away from the cones the walls hold a walker at their foot, all along both sides;
// 2. what must not move: the waterline on the plan's halfW, the cairns' own ground;
// 3. the strand: a walk from Ravenhithe's shelf along the shore to the first cone, no step refused and no rock in the way;
// 4. the ground is the same whoever asks first (the walls' tables are filled as they are asked for);
// 5. the build: debris at every cone's foot, nothing tall in an avalanche's run, and the merged props baked in slices the same as the kit bakes them.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
import { readFileSync } from 'node:fs';
const { ISLANDS } = await import('../../regions/north/layout.js'), { seabed } = await import('../../regions/north/seabed.js'), { STORY } = await import('../../regions/north/story.js');
const FL = await import('../../regions/north/islands/fjordland.js'), S = await import('../../shore.js'), { mulberry } = await import('../../islands/common.js');
let fails = 0; const ok = (name, cond, why = '') => { if (!cond) fails++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + why}`); };
const LF = ISLANDS.find((I) => I.kind === 'fjordland'), shp = FL.shape(LF), G = shp.plan, P = G.P, CH = G.walls.chutes, B = 0.6, LIM = +readFileSync(new URL('../../player.js', import.meta.url), 'utf8').match(/const SLOPE_MAX = ([0-9.]+)/)[1];
const H = (x, z) => shp.height(x, z) ?? seabed(x, z), gv = (x, z) => [(H(x + B, z) - H(x - B, z)) / (2 * B), (H(x, z + B) - H(x, z - B)) / (2 * B)];
const at = (s, side, c) => { const p = G.shore(s, side, c); return H(p.x, p.z); };

// ---- 1. the chutes and the walls between them ----
for (const side of [-1, 1]) {
  const L = CH.filter((C) => C.side === side).sort((a, b) => a.s - b.s), gaps = L.slice(1).map((C, i) => C.s - L[i].s).filter((g) => g < 1300), m = gaps.reduce((a, b) => a + b, 0) / gaps.length, sd = Math.sqrt(gaps.reduce((a, g) => a + (g - m) ** 2, 0) / gaps.length);
  ok(`side ${side}: ${L.length} chutes, ${Math.min(...gaps)} to ${Math.max(...gaps)} m apart (spread ${(sd / m).toFixed(2)} of the mean), cones ${Math.min(...L.map((C) => C.cone))} to ${Math.max(...L.map((C) => C.cone))} m high`, L.length >= 8 && sd / m > 0.15 && Math.max(...L.map((C) => C.cone)) > 2 * Math.min(...L.map((C) => C.cone)));
}
const SHELFOUT = 480;   // m either side of the town's middle: its shelf and the slopes that run out from it
const near = STORY.cairns.map((c) => ({ id: c.id, ...G.geo(c.x, c.z, {}) })).flatMap((c) => CH.filter((C) => C.side === c.side && Math.abs(C.s - c.s) < C.w + 40).map((C) => `${c.id} ${C.s}`));
ok('no chute within 40 m of a cairn, nor on Ravenhithe\'s shelf', !near.length && !CH.some((C) => G.shelfK(C.s - C.w, C.side) > 0 || G.shelfK(C.s + C.w, C.side) > 0), near.join(', '));
const climb = (x, z) => { let top = H(x, z); for (let k = 0; k < 5000; k++) { const [gx, gz] = gv(x, z); if (Math.hypot(gx, gz) < 1e-4) break; let moved = false;
  for (const da of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) { const a = Math.atan2(gx, gz) + da, ux = Math.sin(a), uz = Math.cos(a), nx = x + ux * 0.25, nz = z + uz * 0.25; if (H(nx, nz) <= H(x, z) + 0.002) continue; const [hx, hz] = gv(x + ux * B, z + uz * B); if (Math.hypot(hx, hz) > LIM) continue; x = nx; z = nz; moved = true; break; }
  if (!moved) break; top = Math.max(top, H(x, z)); } return top; };
{
  const bad = [], tops = [];
  for (const C of CH) {
    const p = G.shore(C.s, C.side, 1.5), top = climb(p.x, p.z), foot = at(C.s, C.side, 6), mid = at(C.s + C.lean * C.cA * 0.6, C.side, C.cA * 0.6);
    tops.push(top); if (!(foot > 1 && foot < 6 && mid > C.cone * 0.4 && mid < C.cone * 0.75 && top > C.cone * 0.6 && top < C.cone + 20)) bad.push(`${C.s}/${C.side}: ${foot.toFixed(1)} ${mid.toFixed(0)} climbs to ${top.toFixed(0)} (cone ${C.cone})`);
  }
  ok(`the ${CH.length} cones: from the water up, climbed on foot to ${Math.min(...tops).toFixed(0)} to ${Math.max(...tops).toFixed(0)} m and no further than the rock over them (within 20 m of the cone's top)`, !bad.length, bad.join('; '));
  let n = 0, worst = 0, where = '';
  for (let s = 230; s < G.len - 60; s += 20) for (const side of [-1, 1]) {
    if ((side === G.tSide && Math.abs(s - G.tS) < SHELFOUT) || CH.some((C) => C.side === side && Math.abs(C.s - s) < C.w + 25)) continue;
    const p = G.shore(s, side, 1.5), t = climb(p.x, p.z); n++; if (t > worst) { worst = t; where = `${s}/${side}`; }
  }
  ok(`between them the walls hold a walker at their foot (${n} places both sides, the highest reached ${worst.toFixed(0)} m at ${where})`, n > 300 && worst < 30);
}

// ---- 2. what must not move ----
{
  let worst = 0; for (let s = 200; s < G.len - 20; s += 10) for (const side of [-1, 1]) worst = Math.max(worst, Math.abs(at(s, side, 0)));
  ok(`the waterline is the plan's all along both walls (ground at it within ${worst.toFixed(3)} m of 0)`, worst < 0.25);
  const was = { quarry: 4.3, raft: 4.6, sky: 5.9, cold: 4.4, last: 3.8 }, off = STORY.cairns.filter((c) => was[c.id] != null && Math.abs(H(c.x, c.z) - was[c.id]) > 0.1).map((c) => `${c.id} ${H(c.x, c.z).toFixed(2)}`);
  ok('the cairns stand on the ground they always had', !off.length, off.join(', '));
}

// ---- 5 (first: the strand reads its obstacles) ----
let K0 = null; S.onFinishIsland(function* (K) { K0 = K; });
const ctx = { groundAt: (x, z) => H(x, z), rng: mulberry((LF.seed || 1) * 7919 + 13), shore: S, budget: { ms: 6 }, obstacles: null }, res = S.runToEnd(FL.build(LF, ctx));
{
  const bare = CH.filter((C) => K0.obstacles.filter((o) => { const g = G.geo(o.x, o.z, {}); return g.side === C.side && Math.abs(g.s - C.s) < C.w && g.cV < 12; }).length < 3).map((C) => C.s);
  ok(`${K0.stats.debris} blocks of debris on the cones, boulders at the foot of every one`, K0.stats.debris > 250 && !bare.length, bare.join(' '));
  let tall = 0; res.group.traverse((o) => { if (!o.isInstancedMesh || !/^isle-(pine|windtree)$/.test(o.name)) return; for (let i = 0; i < o.count; i++) { const g = G.geo(o.instanceMatrix.array[i * 16 + 12], o.instanceMatrix.array[i * 16 + 14], {}); if (G.walls.chute(g.s, g.side, g.cV) > 0 && G.walls.o.p > 0.4) tall++; } });
  ok('no pine stands in an avalanche\'s run', tall === 0, `${tall}`);
  const mk = () => { const b = new S.Builder(3), r = mulberry(9); for (let i = 0; i < 3000; i++) b.add(i % 2 ? S.unitIco : S.unitBox, S.mat(r() * 900, r() * 99, r() * 900, r(), r(), r(), r() * 9, r() * 9, r() * 9), S.C('#8a7f6b')); return b; }, late = (b) => b.add(S.unitBox, S.mat(1, 2, 3), S.C('#ffffff'));
  const a = mk(), b = mk(); let slices = 0; for (const _ of FL.bakeProps(b, { due: () => true, resume() {} })) slices++; late(a); late(b);
  const A = a.geometry(), Bg = b.geometry(), same = ['position', 'color', 'normal'].every((k) => A.attributes[k].array.length === Bg.attributes[k].array.length && A.attributes[k].array.every((v, i) => v === Bg.attributes[k].array[i]));
  ok(`the merged props baked in ${slices} slices are the kit's own, number for number, with what a hook adds after`, same && slices > 3);
}

// ---- 3. the strand ----
{
  const c = 7; let refused = 0, blocked = 0, hi = 0, n = 0, prev = null; const why = [];
  for (let s = 660; s >= 335; s -= 0.25) { const p = G.shore(s, 1, c), h = H(p.x, p.z), [gx, gz] = gv(p.x, p.z); n++; hi = Math.max(hi, h); if (Math.hypot(gx, gz) > LIM || (prev != null && Math.abs(h - prev) > 0.3)) { refused++; why.push(`s ${s} ${Math.hypot(gx, gz).toFixed(2)}`); } prev = h; if (K0.obstacles.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + 0.4)) blocked++; }
  ok(`the strand: from Ravenhithe's shelf along the shore to the first cone, ${(n / 4).toFixed(0)} m of it 7 m in from the water, no step refused, no rock in the way (highest ${hi.toFixed(1)} m)`, !refused && !blocked && hi < 7, `${refused} refused (${why.slice(0, 4).join(', ')}), ${blocked} blocked`);
}

// ---- 4. whoever asks first ----
{
  const other = FL.shape({ ...LF }); let d = 0, n = 0; for (let i = 3000; i > 0; i--) { const p = G.shore((i * 733.7) % G.len, i % 2 ? 1 : -1, (i * 37.3) % 600); n++; if (other.height(p.x, p.z) !== shp.height(p.x, p.z)) d++; }
  ok(`the ground is the same asked in another order (${n} places)`, d === 0, `${d} differ`);
}
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
