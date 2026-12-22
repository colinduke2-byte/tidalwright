// Ice gives way to a boat (ice.js giveWay): small floes are shouldered aside and close in again, a big one gives a little; where the floes are for
// the rules (what stops her, for every player) does not change by it.   node --import ./tests/zone/on-index.mjs tests/water/ice-give-node.mjs
import * as THREE from 'three';
const { installIce } = await import('../../ice.js'), { default: P } = await import('../../regions/north/region.js');
let bad = 0; const ok = (n, c, i = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${n}  ${i}`); };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), clock = { t: 0 }, state = { g: { day: 3, time: 500 }, paused: false };
const boat = { position: new THREE.Vector3(), group: new THREE.Group(), heading: 0, speed: 0, tune: { bow: 4.5 }, update() {} }, player = { position: new THREE.Vector3(), mode: 'helm', say() {} };
const ice = installIce({ scene, camera, pkg: P, state, player, boat, clock, ocean: { heightAt: () => 0 } }), PK = ice.pack.plan, step = (n, h = 1 / 60) => { for (let i = 0; i < n; i++) { clock.t += h; ice.update(h); } };
const q = PK.F.at(PK.edgeS(0) + 420, 90); boat.position.set(q.x, 0, q.z); camera.position.set(q.x, 6, q.z); for (let i = 0; i < 60000 && !(ice.pack.tiles[0] && [...ice.pack.tiles].sort((a, b) => a.d - b.d)[0].near); i++) step(1);
const D = { get given() { return ice.pack.given; }, get floes() { return ice.pack.floes; }, off: (i) => ice.pack.off(i), get sx() { return PK.F.d.x * ice.pack.sway; }, get sz() { return PK.F.d.z * ice.pack.sway; } }, built = !!ice.pack.tiles.some((T) => T.near); ok('the pack is built near her', built);
if (built) {
  const places = () => JSON.stringify(ice.pack.obstacles(boat.position, 80).map((o) => [o.id, o.part, +(o.x - D.sx).toFixed(3), +(o.z - D.sz).toFixed(3)]));
  const floe = D.floes.filter((f) => f.r < 2.5).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0];
  boat.position.set(floe.x + D.sx + 0.6, 0, floe.z + D.sz); step(1); const o0 = places(); let most = 0, jump = 0, was = 0; for (let i = 0; i < 180; i++) { boat.position.set(floe.x + D.sx + 0.6, 0, floe.z + D.sz); step(1); const m = D.off(floe.i); jump = Math.max(jump, Math.abs(m - was)); was = m; most = Math.max(most, m); }
  ok('a small floe is shouldered aside', most > 0.5 && most < 2.7, `${most.toFixed(2)} m`); ok('smoothly', jump < 0.2, `${jump.toFixed(3)} m a frame`);
  ok('what stops her is where it was', places() === o0 && o0.length > 20);
  boat.position.set(q.x + 3000, 0, q.z + 3000); step(60 * 60); ok('and it closes in again behind her', D.off(floe.i) < 0.05 && D.given === 0, `${D.off(floe.i).toFixed(2)} m, ${D.given} still off their place`);
}
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
