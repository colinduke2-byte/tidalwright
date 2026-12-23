// Co-op boat test: host A, guest B (150 ms +- 40 ms each way), later guest C. Prints the numbers for the report.
// node --import ./tests/zone/on-index.mjs tests/crew/coop.mjs [lag] [jit]   (no web server: pages are served from the repo by the routing hook)
import { launch, run, press, hold, lift, sample, wrapPi, rms, max, f, H, aboard } from './lib.mjs';
const lag = Number(process.argv[2] ?? 150), jit = Number(process.argv[3] ?? 40), loss = Number(process.argv[4] ?? 0), only2 = process.argv[5] === 'view';
const L = await launch();
const net = `lag=${lag}&jit=${jit}&loss=${loss}`;
const A = await L.open(`fnet=host&peer=A&name=Ana&${net}&seed=11`, 'A');
const B = await L.open(`fnet=guest&peer=B&name=Ben&pal=coral&${net}&seed=22`, 'B');
const log = (...a) => console.log(...a);
let fails = 0; const ok = (n, c) => { console.log((c ? 'PASS ' : 'FAIL ') + n); if (!c) fails++; };
const seatsStr = (s) => Object.entries(s.seats).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join(' ');

// 1. join: guest aboard on deck, host at the helm
await run([A, B], 2);
let a = await sample(A), b = await sample(B);
log('1 join      host seats:', seatsStr(a), '| guest sees:', seatsStr(b), '| guest mode/seat:', b.mode, b.seat, '| host mode/seat:', a.mode, a.seat);

// 2. guest view of the boat while the host sails (turns both ways, trims), guest standing on deck
const tr = [];
const local0 = await B.evaluate(() => window.__tw.local());
let localDev = 0;
const seg = async (s, keys) => { for (const k of keys) await hold(A, k); await run([A, B], s, (k, o) => tr.push(o)); for (const k of keys) await lift(A, k); };
await seg(6, []); await seg(5, ['KeyA']); await seg(4, []); await seg(6, ['KeyD']); await seg(3, ['KeyW']); await seg(4, ['KeyA', 'KeyS']); await seg(4, []);
{
  const l = await B.evaluate(() => window.__tw.local());
  localDev = Math.hypot(l[0] - local0[0], l[1] - local0[1], l[2] - local0[2]);
  const n = tr.length, host = tr.map((o) => o[0]), gst = tr.map((o) => o[1]);
  // best constant delay: guest(k) against host(k - d), d in steps (fractional)
  const hostAt = (k, key) => { const i = Math.floor(k), u = k - i; if (i < 0 || i + 1 >= n) return null; return key === 'h' ? host[i].h + wrapPi(host[i + 1].h - host[i].h) * u : host[i][key] + (host[i + 1][key] - host[i][key]) * u; };
  let best = null;
  for (let d = 0; d <= 20; d += 0.05) {
    const e = [];
    for (let k = 60; k < n; k++) { const x = hostAt(k - d, 'x'), z = hostAt(k - d, 'z'); if (x == null) continue; e.push(Math.hypot(gst[k].x - x, gst[k].z - z)); }
    const r = rms(e); if (!best || r < best.r) best = { d, r };
  }
  const ep = [], eh = [];
  for (let k = 60; k < n; k++) { const x = hostAt(k - best.d, 'x'), z = hostAt(k - best.d, 'z'), h = hostAt(k - best.d, 'h'); ep.push(Math.hypot(gst[k].x - x, gst[k].z - z)); eh.push(wrapPi(gst[k].h - h)); }
  // frame-to-frame smoothness: change of the per-frame step (second difference), host truth against guest view
  const d2 = (s, key) => { const o = []; for (let k = 62; k < n; k++) { const v1 = key === 'h' ? wrapPi(s[k].h - s[k - 1].h) : Math.hypot(s[k].x - s[k - 1].x, s[k].z - s[k - 1].z); const v0 = key === 'h' ? wrapPi(s[k - 1].h - s[k - 2].h) : Math.hypot(s[k - 1].x - s[k - 2].x, s[k - 1].z - s[k - 2].z); o.push(v1 - v0); } return o; };
  const stepMax = max(gst.slice(61).map((s, i) => Math.hypot(s.x - gst[60 + i].x, s.z - gst[60 + i].z)));
  const spdMax = max(host.map((s) => s.spd)), turn = host[n - 1].h - host[0].h, dist = Math.hypot(host[n - 1].x - host[0].x, host[n - 1].z - host[0].z);
  log(`2 guest view over ${f(n * H, 1)} s (host top speed ${f(spdMax, 2)} m/s, net turn ${f(turn, 2)} rad, ${f(dist, 1)} m made good, lag ${lag}+-${jit} ms, loss ${loss}):`);
  log(`   guest draws the boat ${f(best.d * H * 1000, 0)} ms behind the host`);
  log(`   position error after that delay: rms ${f(rms(ep) * 100, 2)} cm, max ${f(max(ep) * 100, 2)} cm | heading error: rms ${f(rms(eh) * 1000, 2)} mrad, max ${f(max(eh) * 1000, 2)} mrad`);
  log(`   raw error (no delay removed): pos rms ${f(rms(gst.slice(60).map((s, i) => Math.hypot(s.x - host[60 + i].x, s.z - host[60 + i].z))), 3)} m, heading rms ${f(rms(gst.slice(60).map((s, i) => wrapPi(s.h - host[60 + i].h))) * 1000, 1)} mrad`);
  log(`   per-frame jitter (change in step between frames): position  host rms ${f(rms(d2(host, 'p')) * 1000, 3)} mm max ${f(max(d2(host, 'p')) * 1000, 3)} mm | guest rms ${f(rms(d2(gst, 'p')) * 1000, 3)} mm max ${f(max(d2(gst, 'p')) * 1000, 3)} mm (largest step ${f(stepMax * 100, 1)} cm)`);
  log(`                                                     heading   host rms ${f(rms(d2(host, 'h')) * 1000, 4)} mrad max ${f(max(d2(host, 'h')) * 1000, 4)} mrad | guest rms ${f(rms(d2(gst, 'h')) * 1000, 4)} mrad max ${f(max(d2(gst, 'h')) * 1000, 4)} mrad`);
  log(`   guest standing on deck: place in boat space moved ${localDev.toExponential(2)} m over the run (start ${local0.map((v) => f(v, 3))})`);
  const rig = await A.evaluate(() => { const e = window.__tw.crew.debug.rigs.get('B'); return e ? { seat: e.seat, vis: e.rig.root.visible, pos: e.rig.root.position.toArray().map((v) => +v.toFixed(3)), parentIsBoatChild: (() => { let o = e.rig.root; while (o && o !== window.__tw.boat.group) o = o.parent; return !!o; })() } : null; });
  log('   on the host, Ben is drawn', JSON.stringify(rig));
}
if (only2) { log('console errors:', L.errors.length, L.errors.slice(0, 5)); await L.browser.close(); process.exit(0); }

// 3. sails: put her on a beam reach in open water, let the lone helm's self-trim settle, then the guest takes the sails seat
await A.evaluate(() => { const tw = window.__tw, w = tw.ocean.wind; tw.boat.position.set(-60, 0, -260); tw.boat.heading = w.dir + Math.PI / 2; });
await run([A, B], 14); a = await sample(A);
log(`3 sails     lone helm on a beam reach (sheet trims itself): sheet ${f(a.sheet, 2)} speed ${f(a.spd, 2)} quality ${f(await A.evaluate(() => window.__tw.boat.trimQuality), 2)} (${await A.evaluate(() => window.__tw.boat.pointOfSail)})`);
await B.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0; m.lz = -1.2; });
await run([A, B], 0.5); b = await sample(B);
log('   guest prompt beside the sails seat:', JSON.stringify(b.prompt));
await press(B, 'KeyE'); await run([A, B], 1); a = await sample(A); b = await sample(B);
log('   after E: host seats:', seatsStr(a), '| guest mode/seat/prompt:', b.mode, b.seat, JSON.stringify(b.prompt), '| host autoTrim:', await A.evaluate(() => window.__tw.boat.autoTrim));
await run([A, B], 8); a = await sample(A);
const s0 = { spd: a.spd, sheet: a.sheet, q: await A.evaluate(() => window.__tw.boat.trimQuality) };
await hold(B, 'KeyW'); await run([A, B], 3); await lift(B, 'KeyW'); await run([A, B], 8); a = await sample(A);
const s1 = { spd: a.spd, sheet: a.sheet, q: await A.evaluate(() => window.__tw.boat.trimQuality), hint: await B.evaluate(() => window.__tw.boat.sailHint) };
await hold(B, 'KeyS'); await run([A, B], 3); await lift(B, 'KeyS'); await run([A, B], 8); a = await sample(A);
const s2 = { spd: a.spd, sheet: a.sheet, q: await A.evaluate(() => window.__tw.boat.trimQuality), hint: await B.evaluate(() => window.__tw.boat.sailHint) };
log(`   host boat: before sheet ${f(s0.sheet, 2)} speed ${f(s0.spd, 2)} | guest holds W 3 s: sheet ${f(s1.sheet, 2)} speed ${f(s1.spd, 2)} (trim quality ${f(s1.q, 2)}, guest hint "${s1.hint}") | guest holds S 3 s: sheet ${f(s2.sheet, 2)} speed ${f(s2.spd, 2)} (quality ${f(s2.q, 2)}, hint "${s2.hint}")`);

// 4. helm: host leaves the helm, guest leaves the sails and takes the helm, steers
await press(A, 'KeyE'); await run([A, B], 1); a = await sample(A);
log('4 helm      host pressed E at the helm -> host mode/seat:', a.mode, a.seat, '| seats:', seatsStr(a), '| hoist', f(a.hoist, 2));
await press(B, 'KeyE'); await run([A, B], 1); b = await sample(B);
log('   guest pressed E at the sails -> guest mode/seat:', b.mode, b.seat, '| prompt:', JSON.stringify(b.prompt));
await B.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0; m.lz = -2.0; });
await run([A, B], 0.3); b = await sample(B);
log('   guest beside the helm, prompt:', JSON.stringify(b.prompt));
await press(B, 'KeyE'); await run([A, B], 1); a = await sample(A); b = await sample(B);
log('   after E: host seats:', seatsStr(a), '| guest mode/seat:', b.mode, b.seat, '| host autoTrim:', await A.evaluate(() => window.__tw.boat.autoTrim));
await run([A, B], 6);
const hs = []; a = await sample(A); const h0 = a.h; hs.push(0);
await hold(B, 'KeyA');
for (let i = 0; i < 6; i++) { await run([A, B], 1); a = await sample(A); hs.push(f(a.h - h0, 3)); }
await lift(B, 'KeyA');
for (let i = 0; i < 3; i++) { await run([A, B], 1); a = await sample(A); hs.push(f(a.h - h0, 3)); }
await hold(B, 'KeyD');
for (let i = 0; i < 4; i++) { await run([A, B], 1); a = await sample(A); hs.push(f(a.h - h0, 3)); }
await lift(B, 'KeyD');
log('   host boat heading change, each second (guest holds A 6 s, nothing 3 s, D 4 s):', hs.join(' '), '| speed', f(a.spd, 2));
// how long from the guest's key to the host's boat starting to turn, and to the guest seeing it
await run([A, B], 4);
{ const y0 = await A.evaluate(() => window.__tw.boat.yawRate), g0 = await B.evaluate(() => window.__tw.boat.yawRate); let kh = null, kg = null, k = 0;
  await hold(B, 'KeyA');
  for (; k < 45; k++) { await run([A, B], H); const yh = await A.evaluate(() => window.__tw.boat.yawRate), yg = await B.evaluate(() => window.__tw.boat.yawRate);
    if (kh == null && Math.abs(yh - y0) > 0.004) kh = k + 1; if (kg == null && Math.abs(yg - g0) > 0.004) kg = k + 1; }
  await lift(B, 'KeyA');
  log(`   guest key down -> host boat starts to turn after ${f(kh * H * 1000, 0)} ms -> the guest sees her turn after ${f(kg * H * 1000, 0)} ms (the guest's tiller moves at once)`); }

// 5. conflicts: a third player; B holds the helm, C asks for it; then both ask for the free sails in the same step
const C = await L.open(`fnet=guest&peer=C&name=Cy&pal=moss&${net}&seed=33`, 'C');
await run([A, B, C], 2);
let c = await sample(C);
log('5 conflict  C joined: seat', c.seat, '| host seats:', seatsStr(await sample(A)));
await C.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0.3; m.lz = -1.95; });
await run([A, B, C], 0.3); c = await sample(C);
log('   C beside the held helm, prompt:', JSON.stringify(c.prompt));
await press(C, 'KeyE'); await run([A, B, C], 1); c = await sample(C);
log('   C pressed E -> mode/seat:', c.mode, c.seat, '| message:', JSON.stringify(c.msg), '| host seats:', seatsStr(await sample(A)));
// race for the sails: host stands beside too? no: A (host, on deck) and C both go for the free sails seat in the same step
await A.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = -0.1; m.lz = -1.5; });
await C.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0.1; m.lz = -1.5; });   // (a step further forward E is the cabin door's)
await run([A, B, C], 0.3);
await press(C, 'KeyE'); await run([A, B, C], 3 * H);   // C's request is on the wire...
await press(A, 'KeyE');                                // ...when the host sits down first
await run([A, B, C], 1.5); a = await sample(A); c = await sample(C);
log('   race for the sails (C asked 100 ms before the host sat down, but the host got there first): seats:', seatsStr(a), '| C mode/seat:', c.mode, c.seat, '| C message:', JSON.stringify(c.msg));
ok('one of the two has the sails, the other stands on deck', (a.seats.sails === 'A' && /^deck/.test(c.seat)) || (a.seats.sails === 'C' && c.seat === 'sails'));
// two guests race: free the sails, B leaves the helm, then B and C both ask for the helm in the same step
await press(A, 'KeyE'); await press(B, 'KeyE'); await run([A, B, C], 1.5);
await B.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = -0.3; m.lz = -2.0; });
await C.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0.3; m.lz = -2.0; });
await run([A, B, C], 0.3);
log('   helm free again: seats:', seatsStr(await sample(A)), '| B prompt', JSON.stringify((await sample(B)).prompt), '| C prompt', JSON.stringify((await sample(C)).prompt));
await press(B, 'KeyE'); await press(C, 'KeyE'); await run([A, B, C], 1.5);
a = await sample(A); b = await sample(B); c = await sample(C);
log('   B and C pressed E in the same step: seats:', seatsStr(a), '| B:', b.mode, b.seat, JSON.stringify(b.msg), '| C:', c.mode, c.seat, JSON.stringify(c.msg));
ok('one of the two has the helm, the other stands on deck', (b.seat === 'helm') !== (c.seat === 'helm') && /^deck/.test(b.seat === 'helm' ? c.seat : b.seat));
const helmNow = a.seats.helm, HP = helmNow === 'B' ? B : C, OP = helmNow === 'B' ? C : B;

// 6. the helm goes quiet: its page stops (tab closed or asleep) while holding the tiller over
await hold(HP, 'KeyA'); await run([A, B, C], 2);
const q = []; let freedAt = null;
await run([A, OP], 8, (k, o) => { if (k % 15 === 0) q.push(f(o[0].h, 3)); if (freedAt == null && !o[0].seats.helm) freedAt = (k + 1) * H; });
a = await sample(A);
log(`6 quiet helm ${helmNow} stopped sending with the tiller over: host heading every 0.5 s: ${q.join(' ')}`);
log(`   seat freed after ${f(freedAt, 2)} s | seats now: ${seatsStr(a)} | hoist ${f(a.hoist, 2)}`);
await lift(HP, 'KeyA'); await run([A, B, C], 2.5);
const hpS = await sample(HP);
log(`   ${helmNow} comes back: mode/seat ${hpS.mode} ${hpS.seat} | seats: ${seatsStr(await sample(A))}`);

// 7. overboard and back: the other guest jumps over the side (away from the seats), swims, boards
for (const p of [OP, HP]) await p.evaluate(() => { window.__tw.state.g.activities.potsOwned = 0; });   // (no pot aboard: out here E on the side deck would set it)
/** the seat a guest's body is at is the one the host's book gives (tests/coop/helm-node.mjs has every case) */
const booked = async (n, p, peer) => { const s = await sample(p), h = (await sample(A)).seats, at = s.mode === 'helm' ? !/^deck/.test(s.seat || '') : /^deck/.test(s.seat || ''); ok(`${n}: host and guest agree on the place`, at && h[s.seat] === peer); };
await OP.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0.8; m.lz = 0.9; });
await run([A, B, C], 0.3); let o = await sample(OP);
log('7 overboard prompt on the side deck:', JSON.stringify(o.prompt));
await press(OP, 'KeyE'); await run([A, B, C], 2); o = await sample(OP);
log('   after E: mode/seat', o.mode, o.seat, '| host seats:', seatsStr(await sample(A)));
await run([A, B, C], 1); o = await sample(OP);
ok('over the side: in the water, her place given back', o.mode === 'swim' && !Object.values((await sample(A)).seats).includes(helmNow === 'B' ? 'C' : 'B'));
log('   in the water near the boat, prompt:', JSON.stringify(o.prompt), '| near.boat', await OP.evaluate(() => window.__tw.player.near.boat));
await press(OP, 'KeyE'); await aboard(OP, [A, B, C]); o = await sample(OP);
log('   after E: mode/seat', o.mode, o.seat, '| host seats:', seatsStr(await sample(A)), '| message:', JSON.stringify(o.msg));
await booked('back aboard', OP, helmNow === 'B' ? 'C' : 'B');
// and the third player the same way, now that the helm is taken: comes aboard on deck
await HP.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = -0.8; m.lz = 0.9; });
await run([A, B, C], 0.3); await press(HP, 'KeyE'); await run([A, B, C], 3); o = await sample(HP);
log(`   ${helmNow} over the side too: mode/seat ${o.mode} ${o.seat} | prompt ${JSON.stringify(o.prompt)}`);
await HP.evaluate(() => { const tw = window.__tw, b = tw.boat, h = b.heading; tw.player.position.x = b.position.x - Math.cos(h) * 2.4; tw.player.position.z = b.position.z + Math.sin(h) * 2.4; });   // swim back alongside (she is sailing)
await run([A, B, C], 0.3); log(`   alongside again, prompt ${JSON.stringify((await sample(HP)).prompt)}`);
await press(HP, 'KeyE'); await aboard(HP, [A, B, C]); o = await sample(HP);
log(`   ${helmNow} pressed E in the water: mode/seat ${o.mode} ${o.seat} | place in boat space ${(await HP.evaluate(() => window.__tw.local())).map((v) => f(v, 2))} | host seats: ${seatsStr(await sample(A))}`);
ok('back aboard from the water', o.mode !== 'swim' && !!o.seat);
await booked('the third player', HP, helmNow);

// 8. host leaves: guests keep the boat where it was and sail on alone
await press(A, 'KeyE'); await run([A, B, C], 1);   // host leaves whatever seat
// put the host at the helm and get her moving so the hand-over happens under way
await A.evaluate(() => { const m = window.__tw.crew.debug.my; m.lx = 0; m.lz = -2.0; });
await run([A, B, C], 0.3); a = await sample(A);
if (a.mode === 'crew') { await press(A, 'KeyE'); }
await run([A, B, C], 12);
a = await sample(A); b = await sample(B); c = await sample(C);
log('8 host leaves. before: host seats:', seatsStr(a), '| host speed', f(a.spd, 2), '| B', b.mode, b.seat, b.net, '| C', c.mode, c.seat, c.net);
const before = { b, c };
await A.evaluate(() => window.__tw.net.leave());
const after = []; await run([B, C], 2 * H, (k, o) => after.push(o));
const jb = Math.hypot(after[1][0].x - before.b.x, after[1][0].z - before.b.z), jc = Math.hypot(after[1][1].x - before.c.x, after[1][1].z - before.c.z);
log(`   2 frames later: B ${after[1][0].net} ${after[1][0].mode} seat ${after[1][0].seat}, boat moved ${f(jb * 100, 1)} cm (speed ${f(after[1][0].spd, 2)} m/s, so ${f(before.b.spd * 2 * H * 100, 1)} cm expected) | C ${after[1][1].net} ${after[1][1].mode} seat ${after[1][1].seat}, boat moved ${f(jc * 100, 1)} cm`);
const hb0 = (await sample(B)).h; await hold(B, 'KeyD'); await run([B, C], 5); await lift(B, 'KeyD'); b = await sample(B); c = await sample(C);
log(`   B steers alone: heading change ${f(b.h - hb0, 3)} rad in 5 s, speed ${f(b.spd, 2)} | C sails its own copy: mode ${c.mode}, speed ${f(c.spd, 2)}, puppet ${await C.evaluate(() => window.__tw.boat.puppet)}`);
await run([A], 1); a = await sample(A);
log('   the host itself after leaving:', a.net, a.mode, a.seat, '| prompt', JSON.stringify(a.prompt));

log('presence size: host', await A.evaluate(() => window.__tw.net.stats.maxBytes), 'bytes, guest', await B.evaluate(() => window.__tw.net.stats.maxBytes), 'bytes');
log('console errors:', L.errors.length, L.errors.slice(0, 5));
ok('no console errors', !L.errors.length); log(fails ? `${fails} FAILED` : 'ALL PASS');
await L.browser.close(); process.exit(fails ? 1 : 0);
