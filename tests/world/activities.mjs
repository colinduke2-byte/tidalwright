// Browser test of the activities: node --import ./tests/zone/on-index.mjs tests/world/activities.mjs [--only=pot,beach,...]
// Sets and checks a pot from the deck (E), beachcombs after a storm, and so on, in the real game; prints PASS / FAIL rows.
import { open } from '../zone/harness.mjs';
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
let fails = 0;
const ok = (c, msg, v = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}${v !== '' ? ' : ' + (typeof v === 'string' ? v : JSON.stringify(v)) : ''}`); if (!c) fails++; };
const h = await open('index.html', 'play=1&hour=11');
await h.ev(() => { window.__tw.freeze = true; localStorage.clear(); window.__tw.activities.reload(); });

if (want('pot')) {
  const r = await h.ev(async () => {
    const tw = window.__tw, B = tw.boat, P = tw.player, A = tw.activities, W = tw.world, out = {};
    tw.state.g.money = 100;
    const M = await import('/activities.js'); let spot = null;   // a boat spot whose starboard side (3.2 m out, 1.3 m forward) is a good bottom
    for (let i = 0; i < 400 && !spot; i++) { const x = W.reef.x + (i % 20) * 6 - 60, z = W.reef.z + Math.floor(i / 20) * 5 - 50; if (W.groundAt(x, z) < -4 && M.potSpot(W.groundAt, x + 3.2, z + 1.3).ok && M.potSpot(W.groundAt, x, z).ok) spot = { x, z }; }
    out.spot = spot; B.position.set(spot.x, 0, spot.z); B.heading = 0; B.speed = 0; tw.advance(2);
    tw.state.g.time = 17 / 24 * 1200; tw.advance(0.1);
    P.setMode('crew'); tw.advance(1); tw.crew.standAt(0.9, 1.3); tw.advance(0.5);
    P.onNear(); out.prompt = P.prompt;
    out.depth = -W.groundAt(B.position.x + 3, B.position.z);
    const handled = P.onInteract(0); out.handled = handled; out.msg = P.message;
    out.pots = A.status().pots; tw.advance(1);
    const named = []; tw.scene.traverse((o) => { if (o.name === 'activity-pot' || o.name === 'activity-buoy') named.push([o.name, o.visible]); });
    out.meshes = named;
    // too soon
    P.onNear(); out.promptSoon = P.prompt; P.onInteract(0); out.msgSoon = P.message;
    // next day
    tw.state.g.day += 1; tw.state.g.time = 9 / 24 * 1200; tw.advance(0.2);
    P.onNear(); out.promptReady = P.prompt;
    const before = tw.state.g.bag.length + tw.state.g.hold.length;
    P.onInteract(0); out.msgHaul = P.message; out.after = tw.state.g.bag.concat(tw.state.g.hold).filter((f) => f.method === 'trap').map((f) => f.name);
    out.potsAfter = A.status().pots.length; tw.advance(0.5);
    out.meshesAfter = []; tw.scene.traverse((o) => { if (o.name === 'activity-pot') out.meshesAfter.push(o.name); });
    // the save carries the pot
    A.setPot(B.position.x + 3, B.position.z - 30); const saved = JSON.parse(JSON.stringify(tw.state.g)).activities;
    out.saved = saved.pots.length;
    return out;
  });
  ok(r.prompt === 'E set a pot over the side', 'on deck beside the cabin the prompt offers to set a pot', r.prompt);
  ok(r.handled && r.pots.length === 1 && r.pots[0].depth >= 3, 'E sets a pot in water deep enough', r.msg);
  ok(r.meshes.filter((m) => m[0] === 'activity-pot').length === 1 && r.meshes.filter((m) => m[0] === 'activity-buoy').length === 1, 'the pot and its buoy are drawn', r.meshes);
  ok(/haul|look at/.test(r.promptSoon) && /only a few hours/.test(r.msgSoon), 'the same day it is too soon', r.msgSoon);
  ok(r.promptReady === 'E haul the pot', 'the next day the prompt is to haul', r.promptReady);
  ok(r.potsAfter === 0 && /In the pot|comes up empty/.test(r.msgHaul), 'E hauls it', r.msgHaul);
  ok(r.meshesAfter.length === 0, 'the pot is gone from the water');
  ok(r.saved === 1, 'the save carries a pot that is down');
}

ok(h.errors.length === 0, 'no console errors', h.errors.join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await h.close();
process.exit(fails ? 1 : 0);
