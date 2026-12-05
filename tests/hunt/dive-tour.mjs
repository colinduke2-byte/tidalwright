// Dive tour (bug hunt): boat from below, anchor chain, surface from below, kelp, night with light. -> p4shots/dive/
import { open, ROOT } from '../dive/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/dive/'; mkdirSync(OUT, { recursive: true });
const only = process.argv[2] || '';
const h = await open('index-dive.html', 'play=1&hour=11&mute=1');
h.page.setDefaultTimeout(180000);
const shot = async (name) => { if (only && !name.includes(only)) return; await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await h.page.screenshot({ path: OUT + name + '.png' }); console.log('shot', name, JSON.stringify(await h.ev(() => { const P = __tw.player; return { m: P.mode, depth: +(-P.position.y).toFixed(1), breath: +P.breath.toFixed(2), msg: P.message }; }))); };
// a spot of 7..10 m water near the reef for the anchored boat
const B = await h.ev(() => { const g = __tw.world.groundAt, R = __tw.world.reef; let best = null;
  for (let a = 0; a < 6.28; a += 0.2) for (let d = 40; d < 220; d += 10) { const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d, gy = g(x, z); if (gy < -7 && gy > -10 && g(x + 12, z) < -6 && g(x - 12, z) < -6 && g(x, z + 12) < -6 && g(x, z - 12) < -6) { best = { x, z, gy }; break; } if (best) break; }
  return best; });
console.log('boat spot', JSON.stringify(B));
await h.ev((B) => { const T = __tw; __twTeleport(B.x - 8, B.z, 'dive', -3, 1.57, 0.1); T.boat.position.set(B.x, 0, B.z); T.boat.heading = 0.4; T.boat.speed = 0; T.boat.restoreRig({ anchor: 1, reef: 0 }); T.advance(6); T.life.reset?.(T.player.position); }, B);
const st = await h.ev(() => ({ anc: __tw.boat.anchorState, pt: __tw.boat.anchorPoint && { ...__tw.boat.anchorPoint }, bow: [__tw.boat.position.x, __tw.boat.position.z] }));
console.log('anchor', JSON.stringify(st));
const at = (x, y, z, yaw, pitch, secs = 1) => h.ev(([x, y, z, yaw, pitch, secs]) => { const T = __tw; T.player.position.set(x, y, z); T.player.velocity.set(0, 0, 0); T.cam.reset(yaw, pitch); T.cam.settle(); T.advance(secs); T.player.breath = 1; }, [x, y, z, yaw, pitch, secs]);
// hull from the side and below
await at(B.x - 9, -4, B.z, 1.57, -0.15); await shot('20-hull-side');
await at(B.x - 3, -5.5, B.z + 2, 1.2, -0.7); await shot('21-hull-below');
await at(B.x, -2.2, B.z, 0, -1.2); await shot('22-keel-above-from-under');
// anchor and chain on the bottom
const A = st.pt;
if (A) { await at(A.x - 5, Math.max(A.y ?? -A.depth, -A.depth) + 2.5, A.z, 1.57, 0.35); await shot('23-anchor-on-bottom'); await at(A.x - 3, -A.depth * 0.5, A.z - 4, 0.6, 0.0); await shot('24-chain-mid'); }
// surface from below
await at(B.x - 30, -2, B.z, 1.0, -0.5); await shot('25-surface-from-below');
await at(B.x - 30, -0.9, B.z, 1.0, -0.2); await shot('26-surface-shallow-horizon');
await h.ev(([B]) => { const T = __tw; T.state.g.time = 23 / 24 * 1200; T.advance(0.5); const b = [T.boat.position.x, T.boat.position.z, T.boat.heading]; __twTeleport(B.x - 8, B.z, 'dive', -4, 1.57, -0.15); T.boat.position.set(b[0], 0, b[1]); T.boat.heading = b[2]; T.advance(1); }, [B]);
await at(B.x - 9, -4, B.z, 1.57, -0.15); await shot('27-hull-night');
await h.ev(() => { __tw.state.g.upgrades.diveLight = 1; if (!__tw.dive.light.on) __tw.dive.light.toggle(); });
await at(B.x - 9, -4, B.z, 1.57, -0.15); await shot('28-hull-night-light');
if (A) { await at(A.x - 5, -A.depth + 2.5, A.z, 1.57, 0.35); await shot('29-anchor-night-light'); }
await h.close();
