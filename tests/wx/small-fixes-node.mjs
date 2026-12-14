// Small fixes, 14 December 2026 (node): node --import ./tests/zone/on-index.mjs tests/wx/small-fixes-node.mjs
// the spout's damage line, a guest who drops to solo loses the host's spout, two held warnings do not flicker,
// the thornback skate is release only, and the spear ignores fish only the hand net takes.
import assert from 'node:assert/strict';
import { createWaterspouts, SPOUT } from '../../waterspouts.js';
import { holdsScreen } from '../../rogue.js';
import { stormHit, hitText } from '../../damage-rules.js';
import { ruleOf, canBag, handNetOnly } from '../../fight.js';

let n = 0; const ok = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

ok('a waterspout throw is named in the damage line, a wave still says breaking wave', () => {
  assert.match(hitText(stormHit(1, 'waterspout')), /^A waterspout knocked her down\./);
  assert.match(hitText(stormHit(1)), /^A breaking wave knocked her down\./);
  assert.match(hitText(stormHit(1, 'bogus')), /^A breaking wave/);
});

const none = { cells: 0, cellAt: () => ({ x: 1e7, z: 1e7, r: 1 }), weatherAt: (x, z, T, o) => { o.sigma = 0; return o; } };
function rig(net) {
  const said = [], knocks = [], clock = { t: 0, T: 5000 };
  const boat = { position: { x: 0, y: 0, z: 0 }, heading: 0, speed: 0, puppet: null, anchored: false, knock: (dx, dz, s, from) => knocks.push(from), shove() {} };
  const player = { mode: 'helm', position: { x: 0, y: 0, z: 0 }, say: (t) => { said.push(t); player.message = t; }, knockOverboard: () => true };
  const spouts = createWaterspouts({ ocean: { heightAt: () => 0, setSpout() {} }, boat, player, net, time: () => clock.T, ...none, drift: 0 });
  const run = (secs) => { for (let i = 0; i < secs * 30; i++) { clock.t += 1 / 30; clock.T += 1 / 30; spouts.update(1 / 30, clock.t, boat.position); } };
  return { spouts, boat, player, said, knocks, run, clock };
}
ok('a spout that knocks the boat says where it came from', () => {
  const G = rig({ mode: 'solo' }); G.spouts.spawn({ x: 0, z: 30, speed: 0, age: 100 }); G.run(10);
  assert.ok(G.knocks.length > 0 && G.knocks.every((f) => f === 'waterspout'), JSON.stringify(G.knocks));
});
ok('a guest who drops to solo loses the host\'s hand-made spout; her own stays', () => {
  const net = { mode: 'guest' }, G = rig(net);
  G.spouts.apply([7, 500, 500, G.clock.T, 0, 40, 300]); G.run(1);
  assert.equal(G.spouts.hand.on, true, 'the guest sees the host\'s spout');
  net.mode = 'solo'; G.run(1);
  assert.equal(G.spouts.hand.on, false, 'gone once she is on her own');
  G.spouts.spawn({ x: 500, z: 500, speed: 0 }); G.run(1);
  assert.equal(G.spouts.hand.on, true, 'one she makes herself is hers');
});
ok('two held warnings: the newer one owns the screen and the older stands down', () => {
  const p = {}, a = {}, b = {};
  assert.equal(holdsScreen(p, a, 0), true);
  p.heldWarn = { owner: a, until: 5 }; assert.equal(holdsScreen(p, a, 1), true); assert.equal(holdsScreen(p, b, 1), false);
  p.heldWarn = { owner: b, until: 6 }; assert.equal(holdsScreen(p, a, 1), false); assert.equal(holdsScreen(p, b, 1), true);
  assert.equal(holdsScreen(p, a, 7), true, 'once it has run out, anyone may');
  // and through the spout controller: it stops re-saying its line once another module holds the screen
  const G = rig({ mode: 'solo' }); G.spouts.spawn({ x: 0, z: 400, speed: 0, age: 40 }); G.run(3);
  assert.ok(G.said.length > 0 && G.player.heldWarn && G.player.heldWarn.until > G.clock.t, 'it holds its warning');
  const mine = G.player.heldWarn.owner, count = G.said.length; G.player.heldWarn = { owner: {}, until: G.clock.t + 3 }; G.player.message = 'Big wave coming. Hold on!';
  G.run(2); assert.equal(G.said.length, count, 'it did not say its own line over the other warning');
  assert.ok(mine);
});
ok('the thornback skate is release only and never bagged, as the journal says', () => {
  assert.equal(ruleOf('thornback'), 'release'); assert.equal(canBag('thornback'), false);
});
ok('hand-net-only aquarium fish are not spear targets; a fish the spear takes is', () => {
  for (const id of ['banggai', 'garibaldi', 'greenchromis', 'archerfish']) assert.equal(handNetOnly({ id }), true, id);
  for (const id of ['tarpon', 'thornback', 'swordfish', 'nonesuch']) assert.equal(handNetOnly({ id }), false, id);
  assert.equal(handNetOnly(null), false);
});
console.log(`${n} checks passed`);
