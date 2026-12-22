// Node test: a friend sees the fish in play where the angler's own page draws it: on the line, on the gaff, held up, on the spear. A broken message shows nothing.
//   node --max-old-space-size=1800 --import ./tests/zone/on-index.mjs tests/coop/fish-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const mk = () => { const o = { style: {}, className: '', textContent: '', dataset: {}, parentNode: null, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, append() {}, appendChild() {}, removeChild() {}, remove() {}, querySelector: () => null, getContext: () => null }; return o; };
globalThis.document ??= { createElement: mk, head: mk(), body: mk(), documentElement: mk(), getElementById: () => null, querySelectorAll: () => [], querySelector: () => null, addEventListener() {} };
globalThis.window ??= globalThis; globalThis.addEventListener ??= () => {}; globalThis.innerWidth ??= 900; globalThis.innerHeight ??= 600;
const THREE = await import('three'), R = await import('../../remote-players.js');
let fails = 0; const ok = (n, c, i = '') => { console.log((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : '')); if (!c) fails++; };
const seen = { id: 'tuna', cm: 212.4, x: 6.123, y: -0.3, z: -8.5, yaw: 1.2, pitch: 0.1, roll: 0.4 };
const player = { mode: 'crew', position: new THREE.Vector3(1, 0.6, 2), velocity: new THREE.Vector3(), facing: 0.4, tool: 'rod', debug: {} };
const fishing = { debug: { state: 'fight', phase: 'run', tension: 0.7, bobber: { x: 6, y: 0, z: -8 }, fishSeen: seen, rodYaw: 0.6, rodPitch: 0.8 } };
const pl = JSON.parse(JSON.stringify(R.localAvatarState(player, fishing, 'deck1')));
ok('the fish and the lean of the rod are sent', JSON.stringify(pl.a.fh) === JSON.stringify(['tuna', 212, 6.12, -0.3, -8.5, 1.2, 0.1, 0.4]) && pl.a.rd[0] === 0.6, JSON.stringify(pl.a)); ok('it costs little', JSON.stringify({ fh: pl.a.fh, rd: pl.a.rd }).length < 75, JSON.stringify({ fh: pl.a.fh, rd: pl.a.rd }).length + ' bytes');
const spear = JSON.parse(JSON.stringify(R.localAvatarState({ ...player, mode: 'dive', tool: 'spear', debug: { spear: { state: 'fight', dir: new THREE.Vector3(0, 0, 1), pos: new THREE.Vector3(3, -5, 3), hit: { species: { id: 'tuna', length: 2 } }, fishMesh: { visible: true }, fishScale: 0.8, v0: 10, range: 8 } } }, null))); ok('a fish on the spear too', spear.a.fh && spear.a.fh[1] === 160 && spear.a.fh[4] > 3.5, JSON.stringify(spear.a.fh));
ok('nothing in play, nothing sent', !('fh' in R.localAvatarState(player, { debug: { state: 'wait', fishSeen: null } }).a));
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.5, 0.1, 500), peers = [{ peer: 'a', name: 'Ana', pal: 'coral', p: { sent: 0, name: 'Ana', pal: 'coral', pl, ev: [] } }];
const rp = R.createRemotePlayers({ scene, net: { peers: () => peers }, ocean: { heightAt: () => 0 }, world: { groundAt: () => -10 }, boat: { position: new THREE.Vector3(), group: new THREE.Group() }, camera });
const fishes = () => { const out = []; scene.traverse((o) => { if (/^rp-fish-/.test(o.name) && o.visible) for (let i = 0; i < o.count; i++) { const M = new THREE.Matrix4(); o.getMatrixAt(i, M); out.push({ p: new THREE.Vector3().setFromMatrixPosition(M), k: M.getMaxScaleOnAxis() }); } }); return out; };
const step = (n) => { for (let i = 0; i < n; i++) { peers[0].p.sent += 50; rp.update(0.05); } };
step(8); let f = fishes(); ok('the friend sees it, at its place and size, though they stand on a deck', f.length === 1 && Math.hypot(f[0].p.x - 6.12, f[0].p.y + 0.3, f[0].p.z + 8.5) < 0.05 && f[0].k > 0.3, f.map((q) => q.p.toArray().map((v) => v.toFixed(2)).join() + ' x' + q.k.toFixed(2)).join());
pl.a.fh[2] = 7; step(14); f = fishes(); ok('it moves with the fight', f.length === 1 && Math.abs(f[0].p.x - 7) < 0.05);
for (const bad of [['nofish', 100, 0, 0, 0, 0, 0, 0], 'x', ['tuna', 1], [5, 5, 5, 5, 5, 5, 5, 5]]) { pl.a.fh = bad; step(2); if (fishes().length) { ok('a broken message shows nothing', false, JSON.stringify(bad)); } }
pl.a.fh = ['tuna', NaN, 1e99, NaN, 'z', NaN, 0, 0]; step(2); ok('wild numbers do no harm', fishes().every((q) => Number.isFinite(q.p.x + q.p.y + q.p.z + q.k)));
delete pl.a.fh; step(2); ok('gone when it is landed or lost', fishes().length === 0);
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
