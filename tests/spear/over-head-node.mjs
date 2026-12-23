// Over a coral head is open water: a shot from there flies until it meets the rock itself (spear.js rockEntry; the head was a ball that
// stood 0.45 of its radius clear of the rock, and every shot from in there stopped in the hand).
// Run: node --import ./tests/zone/on-index.mjs tests/spear/over-head-node.mjs
import * as THREE from 'three';
const { createWorld } = await import('../../world.js'), SP = await import('../../spear.js');
let bad = 0; const check = (ok, text) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${text}`); if (!ok) bad++; };
const world = createWorld(new THREE.Scene()), player = { say() {}, position: new THREE.Vector3(), facing: 0 };
const kit = SP.createSpearKit({ scene: new THREE.Scene(), state: null, life: null, world, ocean: { heightAt: () => 0 }, camera: new THREE.PerspectiveCamera(), player, bubbles() {}, spear: new THREE.Group() });
// the tip flown a frame at a time, as player.js does: where it stops
const fly = (x, y, z, dx, dy, dz, range = 5, step = 0.35) => { let d = 0; while (d < range) { const n = Math.min(range, d + step), u = kit.rockEntry(x + dx * d, y + dy * d, z + dz * d, x + dx * n, y + dy * n, z + dz * n);
  if (u >= 0) return d + (n - d) * u; if (y + dy * n < world.groundAt(x + dx * n, z + dz * n) + 0.03) return n; d = n; } return -1; };
kit.coverSource(() => []);
let level = 0, down = 0, n = 0, through = 0;
for (const h of world.reefAnchors.heads) {
  const g = Math.max(h.y, world.groundAt(h.x, h.z)); if (g > -2) continue; n++;   // (the old brain coral is not in the ground: its anchor says how high it is)
  if (fly(h.x, g + 0.7, h.z, 0, 1, 0, 0.6) < 0) level++;
  const d = fly(h.x, g + 1.2, h.z, 0, -1, 0); const deep = g + 1.2 - world.groundAt(h.x, h.z); if (d > 1.0 && d < deep + 0.4) down++; else console.log('  ', h, g, d, deep);
  const y = h.y - h.r * 0.35, x0 = h.x + h.r * 2.2; if (world.groundAt(x0, h.z) < y - 0.2 && fly(x0, y, h.z, -1, 0, 0, h.r * 4.4) < 0) through++;
}
check(n > 5 && level === n, `${level} of ${n} heads on the home reef: open water over them`);
check(down === n, `${down} of ${n}: a shot straight down stops at the rock and not before`);
check(through === 0, `no level shot goes through one (${through})`);
// a head of another reef (known by its anchor only)
const H = { x: 1000, y: -4, z: 1000, r: 2 }; kit.coverSource(() => [{ state: 'in', anchors: { heads: [H] } }]);
check(kit.rockEntry(1000, -3.5, 1000, 1000, -3.2, 1001) === -1, 'elsewhere too: over the head, clear');
const u = kit.rockEntry(1000, -3, 1000, 1000, -6, 1000); check(Math.abs(-3 - 3 * u + 3.95) < 0.01, `down on to it: stopped at its top (${(-3 - 3 * u).toFixed(2)})`);
check(Math.abs(kit.rockEntry(994, -5, 1000, 1006, -5, 1000) - (6 - 1.9) / 12) < 1e-6 && kit.rockEntry(1000, -5, 1000, 1000, -5, 1001) === 0, 'at its side and from inside: as before');
console.log(bad ? `${bad} FAILED` : 'ALL PASS'); process.exit(bad ? 1 : 0);
