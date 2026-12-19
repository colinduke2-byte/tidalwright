// feel.js rules, node only (no browser): which events give a sound or a jolt, and which do not.
//   node --import ./tests/zone/on-index.mjs tests/feel/feel-node.mjs
import { createFeel, FEEL, ANCHOR_HOLDS } from '../../feel.js';

let fails = 0;
const ok = (name, cond, detail = '') => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? '  ' + detail : ''}`); };
const fakeState = (money) => { const L = {}; return { g: { money }, on: (e, f) => { (L[e] ??= []).push(f); }, emit: (e, ...a) => (L[e] ?? []).forEach((f) => f(...a)) }; };

{ // money: in, out, the gap, a load and a new game
  const S = fakeState(100), F = createFeel({ state: S, doc: null });
  F.update(1); S.emit('money', 160);
  ok('money: a sale clinks once', F.count.coinsIn === 1 && F.count.coinsOut === 0, JSON.stringify(F.count));
  S.emit('money', 170);
  ok(`money: a second change within ${FEEL.coinGap} s is the same sound`, F.count.coinsIn === 1, JSON.stringify(F.count));
  F.update(0.5); S.emit('money', 120);
  ok('money: a purchase gives the softer clink', F.count.coinsOut === 1, JSON.stringify(F.count));
  F.update(0.5); S.emit('load', {}); S.emit('money', 5000);
  ok('money: a loaded game sets the purse without a sound', F.count.coinsIn === 1 && F.count.coinsOut === 1, JSON.stringify(F.count));
  F.update(0.5); S.emit('money', 5010);
  ok('money: after a load, a sale clinks again from the loaded purse', F.count.coinsIn === 2, JSON.stringify(F.count));
  F.update(0.5); S.emit('money', 5010);
  ok('money: no change, no sound', F.count.coinsIn === 2 && F.count.coinsOut === 1, JSON.stringify(F.count));
}

{ // the hull strike: aboard only, sized by the knots, once per hit
  const S = fakeState(0), nudges = [], cam = { nudge: (k) => nudges.push(k) }, damage = { lastHit: null }, player = { mode: 'helm' };
  const F = createFeel({ state: S, cam, damage, player, doc: null });
  F.update(1 / 30);
  ok('hit: nothing before a hit', nudges.length === 0);
  damage.lastHit = { cause: 'rock', knots: 6 }; F.update(1 / 30); F.update(1 / 30);
  ok('hit: one jolt per hit, sized by its knots', nudges.length === 1 && Math.abs(nudges[0] - 6 / FEEL.hitKnots) < 1e-9, nudges.join(' '));
  damage.lastHit = { cause: 'rock', knots: 30 }; F.update(1 / 30);
  ok('hit: a very hard one is capped at a full jolt', nudges[1] === 1, nudges.join(' '));
  damage.lastHit = { cause: 'bottom', knots: 1 }; F.update(1 / 30);
  ok('hit: a soft one still has the smallest jolt', nudges[2] === FEEL.hitMin, nudges.join(' '));
  damage.lastHit = { cause: 'storm', knots: 0 }; F.update(1 / 30);
  ok('hit: a storm knock-down gives the middling jolt', nudges[3] === FEEL.stormJolt, nudges.join(' '));
  player.mode = 'swim'; damage.lastHit = { cause: 'rock', knots: 8 }; F.update(1 / 30);
  ok('hit: none while swimming (not aboard)', nudges.length === 4, nudges.join(' '));
  const F2 = createFeel({ state: S, cam, damage, player: { mode: 'helm' }, doc: null }); F2.update(1 / 30);
  ok('hit: a hit from before the feel was made is not replayed', nudges.length === 4);
}

{ // the chime: a skill's new title, a journal toast as it appears, an achievement toast; one chime for news that comes together
  const S = fakeState(0), cls = new Set(), j = { classList: { contains: (c) => cls.has(c) } }, a = { hidden: true };
  const doc = { querySelector: (q) => (q === '.twj-toast' ? j : q === '.twach-toast' ? a : null) };
  const F = createFeel({ state: S, doc });
  F.update(1); ok('chime: nothing at rest', F.count.chime === 0);
  S.emit('skill', 'sailing', 0.7); ok('chime: a skill\'s new title chimes', F.count.chime === 1);
  F.update(1); cls.add('on'); F.update(1 / 30); F.update(1 / 30);
  ok('chime: a journal toast chimes once as it appears', F.count.chime === 2, `${F.count.chime}`);
  cls.delete('on'); F.update(1 / 30); cls.add('on'); F.update(1 / 30);
  ok(`chime: the next toast within ${FEEL.chimeGap} s is the same chime`, F.count.chime === 2, `${F.count.chime}`);
  F.update(1); cls.delete('on'); F.update(1 / 30); cls.add('on'); a.hidden = false; F.update(1 / 30);
  ok('chime: a toast and an achievement together chime once', F.count.chime === 3, `${F.count.chime}`);
  const F2 = createFeel({ state: fakeState(0), doc }); F2.update(1 / 30);
  ok('chime: a toast already showing when the feel is made chimes (it is new to the player)', F2.count.chime === 1, `${F2.count.chime}`);
}

{ // the anchor: a line when it bites, aboard only, not on a load
  const said = [], player = { mode: 'helm', say: (x) => said.push(x) }, boat = { anchorState: 'up' };
  const F = createFeel({ state: fakeState(0), player, boat, doc: null });
  F.update(0.1); boat.anchorState = 'dropping'; F.update(0.1); F.update(0.1);
  ok('anchor: nothing while it drops', said.length === 0);
  boat.anchorState = 'set'; F.update(0.1); F.update(0.1);
  ok('anchor: one line as it bites', said.length === 1 && said[0] === ANCHOR_HOLDS, said.join(' | '));
  boat.anchorState = 'raising'; F.update(0.1); boat.anchorState = 'up'; F.update(0.1); boat.anchorState = 'set'; F.update(0.1);
  ok('anchor: a loaded game (up to set at once) says nothing', said.length === 1, said.join(' | '));
  boat.anchorState = 'up'; F.update(0.1); player.mode = 'swim'; boat.anchorState = 'dropping'; F.update(0.1); boat.anchorState = 'set'; F.update(0.1);
  ok('anchor: nothing when you are not aboard', said.length === 1, said.join(' | '));
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
