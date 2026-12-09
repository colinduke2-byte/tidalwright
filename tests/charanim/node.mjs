// node --import ./tests/zone/on-index.mjs tests/charanim/node.mjs
// The character animation wave (charanim): foot planting (footplant.js) on flat ground, a heeled deck, a slope and a step;
// the walk's feet on the ground; context idles and reactions; the hat on its cord in the water; the landed-fish hold;
// moods and the talk loop; rain that wets; the named action clips (S.act) and sitting (S.seat) for the townsfolk.
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
const THREE = await import('three');
const CH = await import('../../character.js');
const FP = await import('../../footplant.js');
const fails = []; let n = 0;
const ok = (c, m, info = '') => { n++; if (!c) { fails.push(m); console.log('FAIL ' + m + (info !== '' ? '  [' + JSON.stringify(info) + ']' : '')); } };
const V = () => new THREE.Vector3();
const finite = (anim) => Object.values(anim.cur).every((v) => Number.isFinite(v));
const fresh = (o = {}) => { const rig = CH.buildCharacter(o), anim = CH.createAnimator(rig); return { rig, anim }; };
const run = (anim, S, secs, t0 = 0, fps = 60) => { for (let f = 0; f < secs * fps; f++) anim.update(1 / fps, t0 + f / fps, S); anim.rig.root.updateMatrixWorld(true); };
const ankle = (rig, side) => (side ? rig.RL : rig.LL).foot.getWorldPosition(V());
const ANK = FP.FOOT_TUNE.ankle;

// ─────────────── foot planting ───────────────
{
  // standing on flat ground: both ankles at the ankle height, nothing moved
  const { rig, anim } = fresh();
  run(anim, { mode: 'walk', speed: 0, ground: () => 0 }, 1.5);
  for (const s of [0, 1]) ok(Math.abs(ankle(rig, s).y - ANK) < 0.006, `flat ground: ${s ? 'right' : 'left'} ankle on the ground`, ankle(rig, s).y);
  ok(Math.abs(anim.feet.state.drop) < 0.02, 'flat ground: the hips stay where they are', anim.feet.state.drop);
}
for (const heel of [0.12, 0.25]) {
  // a deck heeled across the body (the boat's up axis as S.groundN): each sole on the deck, the body upright
  const { rig, anim } = fresh(); const nrm = new THREE.Vector3(Math.sin(heel), Math.cos(heel), 0);
  run(anim, { mode: 'crew', speed: 0, groundN: nrm }, 2);
  const plane = (p) => -(nrm.x * p.x + nrm.z * p.z) / nrm.y;
  for (const s of [0, 1]) { const a = ankle(rig, s); ok(Math.abs(a.y - plane(a) - ANK) < 0.012, `deck heeled ${heel}: ${s ? 'right' : 'left'} ankle on the deck`, a.y - plane(a)); }
  const lo = Math.min(plane(ankle(rig, 0)), plane(ankle(rig, 1)));
  ok(anim.feet.state.drop <= lo + 0.01 && anim.feet.state.drop < 0, `deck heeled ${heel}: the hips go down to the lower foot`, [anim.feet.state.drop, lo]);
  // the sole lies on the deck: the foot's up axis close to the deck normal
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.LL.foot.getWorldQuaternion(new THREE.Quaternion()));
  ok(up.angleTo(nrm) < 0.12, `deck heeled ${heel}: the left sole lies on the deck`, up.angleTo(nrm));
  rig.chest.updateWorldMatrix(true, false);
  const cy = new THREE.Vector3(0, 1, 0).applyQuaternion(rig.chest.getWorldQuaternion(new THREE.Quaternion()));
  ok(cy.y > 0.97, `deck heeled ${heel}: the body stays upright`, cy.y);
  ok(anim.st.deck > 0.3, `deck heeled ${heel}: the stance softens on a deck`, anim.st.deck);
}
{
  // a slope, uphill ahead: both feet on it, the lower foot sets the hips
  const { rig, anim } = fresh(); const k = 0.35, g = (x, z) => z * k;
  run(anim, { mode: 'walk', speed: 0, ground: g }, 1.5);
  for (const s of [0, 1]) { const a = ankle(rig, s); ok(Math.abs(a.y - g(a.x, a.z) - ANK) < 0.03, `slope: ${s ? 'right' : 'left'} ankle on the slope`, a.y - g(a.x, a.z)); }
  // a step: the left foot on a 0.2 m step, the right on the ground
  const { rig: r2, anim: a2 } = fresh(); const step = (x) => (x > 0 ? 0.2 : 0);
  run(a2, { mode: 'walk', speed: 0, ground: (x) => step(x) }, 1.5);
  const L = ankle(r2, 0), R = ankle(r2, 1);
  ok(Math.abs(L.y - 0.2 - ANK) < 0.02 && Math.abs(R.y - ANK) < 0.02, 'a step: the left foot up on it, the right on the ground', [L.y, R.y]);
  ok(Math.abs(a2.feet.state.drop) < 0.03, 'a step up under one foot: the hips do not rise', a2.feet.state.drop);
  // a step down under one foot: the hips come down
  const { rig: r3, anim: a3 } = fresh();
  run(a3, { mode: 'walk', speed: 0, ground: (x) => (x > 0 ? -0.15 : 0) }, 1.5);
  ok(Math.abs(ankle(r3, 0).y + 0.15 - ANK) < 0.03 && a3.feet.state.drop < -0.12, 'a step down under the left foot: it reaches, the hips come down', [ankle(r3, 0).y, a3.feet.state.drop]);
}
{
  // walking on flat ground: the stance foot never sinks, the swing lifts it a sensible height; without a ground, the clip alone
  for (const sp of [1.5, 3.3]) {
    const { rig, anim } = fresh(); let lo = 9, hi = -9;
    for (let f = 0; f < 240; f++) { anim.update(1 / 60, f / 60, { mode: 'walk', speed: sp, ground: () => 0 }); rig.root.updateMatrixWorld(true); if (f > 120) { const y = ankle(rig, 0).y; lo = Math.min(lo, y); hi = Math.max(hi, y); } }
    ok(lo > ANK - 0.005, `walk ${sp} m/s planted: the foot never goes into the ground`, lo);
    ok(hi < 0.36 && hi > 0.12, `walk ${sp} m/s planted: a believable swing height`, hi);
  }
  const { rig, anim } = fresh(); let lo = 9, hi = -9;
  for (let f = 0; f < 240; f++) { anim.update(1 / 60, f / 60, { mode: 'walk', speed: 3.3 }); rig.root.updateMatrixWorld(true); if (f > 120) { const y = ankle(rig, 0).y; lo = Math.min(lo, y); hi = Math.max(hi, y); } }
  ok(lo > 0.0 && hi < 0.4, 'walk without a ground (other players, crew): the feet stay near the ground', [lo, hi]);
  // swimming, the seat and a scripted move switch the planting off
  const { anim: a4 } = fresh();
  run(a4, { mode: 'walk', speed: 0, ground: () => 0.3 }, 1); const w0 = a4.feet.state.w;
  run(a4, { mode: 'swim', speed: 0, ground: () => 0.3 }, 1);
  ok(w0 > 0.95 && a4.feet.state.w < 0.01, 'the planting eases out in the water', [w0, a4.feet.state.w]);
}

// ─────────────── the walk: no toes-down passing pose (C1), and a stop that settles ───────────────
{
  const { anim } = fresh(); let worst = -9;
  for (let f = 0; f < 240; f++) {
    anim.update(1 / 60, f / 60, { mode: 'walk', speed: 3.3 });
    const c = anim.cur, solePitch = c.lLx + c.kL + c.fL;
    if (f > 120 && Math.abs(c.lLx) < 0.12 && c.kL > 0.35) worst = Math.max(worst, solePitch);      // passing, in the swing
  }
  ok(worst < 0.25, 'walk: the swinging foot passes about level, not toes down', worst);
  const { rig, anim: a2 } = fresh();
  run(a2, { mode: 'walk', speed: 6 }, 1.5, 0);
  let peak = 0; for (let f = 0; f < 30; f++) { a2.update(1 / 60, 1.5 + f / 60, { mode: 'walk', speed: 0 }); peak = Math.max(peak, a2.cur.pitch); }
  ok(a2.st.stopT < 1 && peak > 0.08, 'stopping from a run: the body carries on and settles', [a2.st.stopT, peak]);
  ok(rig && finite(a2), 'stopping: the pose stays finite');
  run(a2, { mode: 'walk', speed: 6 }, 0.5, 3);
  ok(a2.cur.pitch > 0.25, 'a run leans into it', a2.cur.pitch);
}

// ─────────────── context idles and reactions (B1) ───────────────
{
  const { rig, anim } = fresh(); let played = new Set();
  for (let f = 0; f < 60 * 80; f++) { anim.update(1 / 60, f / 60, { mode: 'walk', speed: 0 }); if (anim.st.fid) played.add(anim.st.fid); }
  ok(played.size >= 3, 'standing for a while plays several idles from the bank', [...played]);
  ok(finite(anim), 'idles keep the pose finite');
  for (const k of ['cheer', 'shake', 'dust', 'stretch', 'sky', 'shade', 'look', 'hat', 'knife', 'neck', 'rub', 'wipe']) {
    ok(anim.react(k) === true && anim.st.fid === k, `react('${k}') plays`);
    run(anim, { mode: 'walk', speed: 0 }, 0.6, 200);
    ok(finite(anim) && anim.st.fidW > 0.5, `react('${k}') is under way and finite`, anim.st.fidW);
  }
  ok(anim.react('juggle') === false, 'an unknown reaction is refused');
  // rain: a hunch, wet through over about a minute, a hand on the hat in a blow, the bank turns to wiping the face
  CH.setCharacterWeather({ state: { rain: 1, storm: 0.8, wind: { speed: 15 } } });
  const { rig: r2, anim: a2 } = fresh(); const dry = fresh();
  run(a2, { mode: 'walk', speed: 0 }, 70); run(dry.anim, { mode: 'walk', speed: 0, sheltered: true }, 70);
  ok(r2.wet > 0.7, 'a minute in a downpour: wet through', r2.wet);
  ok(dry.rig.wet < 0.05, 'under a roof: dry', dry.rig.wet);
  ok(a2.st.brim > 0.9 && a2.st.wL > 0.5, 'a storm: a hand on the hat', [a2.st.brim, a2.st.wL]);
  ok(a2.cur.chX > 0.1 && a2.cur.nkX > 0.05, 'rain: hunched, head down', [a2.cur.chX, a2.cur.nkX]);
  CH.setCharacterWeather(null);
  // out of breath after a long run: hands on the knees, deep breaths
  const { rig: r3, anim: a3 } = fresh();
  run(a3, { mode: 'walk', speed: 6.5 }, 14); run(a3, { mode: 'walk', speed: 0 }, 1.2, 14);
  ok(a3.st.tired > 0.5 && a3.cur.pitch > 0.3, 'after a long run: bent over, out of breath', [a3.st.tired, a3.cur.pitch]);
  ok(r3.face.breathe > 0, 'out of breath: the mouth opens with the breaths', r3.face.breathe);
  // a moving deck: knees soft
  const { anim: a4 } = fresh(); const nn = new THREE.Vector3();
  for (let f = 0; f < 180; f++) { const h = Math.sin(f / 60 * 1.5) * 0.2; nn.set(Math.sin(h), Math.cos(h), 0); a4.update(1 / 60, f / 60, { mode: 'crew', speed: 0, groundN: nn }); }
  ok(a4.st.deck > 0.5 && a4.cur.kL > 0.15, 'a rolling deck: soft knees', [a4.st.deck, a4.cur.kL]);
}

// ─────────────── the hat on its cord (B2) ───────────────
{
  const { rig, anim } = fresh({ hat: true }); const P = rig.parts.hatPivot;
  run(anim, { mode: 'walk', speed: 0 }, 0.5);
  const onHead = P.position.length();
  run(anim, { mode: 'swim', speed: 1.5, stroke: 2 }, 1.5, 5);
  rig.chest.updateWorldMatrix(true, true); P.updateWorldMatrix(true, false);
  const hp = P.getWorldPosition(V()), cp = rig.chest.getWorldPosition(V()), hd = rig.head.getWorldPosition(V());
  ok(rig.hat.visible && hp.distanceTo(cp) < 0.3 && hp.distanceTo(hd) > 0.3, 'swimming: the hat hangs down the back, not on the head', [hp.distanceTo(cp), hp.distanceTo(hd)]);
  run(anim, { mode: 'dive', speed: 1 }, 1, 8);
  ok(!rig.hat.visible, 'diving: the hat is off');
  run(anim, { mode: 'walk', speed: 0 }, 0.3, 10);
  ok(P.position.length() > 0.1, 'just out: still on its cord for a moment', P.position.length());
  run(anim, { mode: 'walk', speed: 0 }, 2, 11);
  ok(P.position.length() < onHead + 0.01, 'a moment later: back on the head', P.position.length());
  const { rig: rb, anim: ab } = fresh({ hat: 'bandana' });
  run(ab, { mode: 'swim', speed: 0 }, 1);
  ok(rb.parts.hatPivot.position.length() < 0.05, 'a bandana stays on in the water');
}

// ─────────────── the landed fish (B3), moods and talk (B4) ───────────────
{
  const { rig, anim } = fresh();
  run(anim, { mode: 'walk', speed: 0, tool: 'rod', rod: 7 }, 1.2);
  rig.root.updateMatrixWorld(true);
  const hl = rig.handL.getWorldPosition(V()), hd = rig.head.getWorldPosition(V()), hr = rig.hand.getWorldPosition(V());
  ok(hl.y > hd.y - 0.2 && Math.hypot(hl.x - hd.x, hl.z - hd.z) > 0.28, 'landed: the catch held up beside the head, at arm\'s length', [hl.y - hd.y, Math.hypot(hl.x - hd.x, hl.z - hd.z)]);
  ok(hr.y < hd.y - 0.45, 'landed: the rod hand low, clear of the face and the brim', hd.y - hr.y);
  ok(rig.face.autoMood === 'grin', 'landed: a grin', rig.face.autoMood);
  // moods: each is a mouth and brow shape
  for (const m of Object.keys(CH.MOODS)) {
    rig.face.mood = m; run(anim, { mode: 'walk', speed: 0 }, 0.6, 20);
    const M = CH.MOODS[m];
    ok(Math.abs(rig.parts.mouth.scale.x / M[0] - 1) < 0.25, `mood '${m}': the mouth takes its shape`, [rig.parts.mouth.scale.x, M[0]]);
  }
  rig.face.mood = 'gasp'; run(anim, { mode: 'walk', speed: 0 }, 0.6, 30); const gasp = rig.parts.mouth.scale.y;
  rig.face.mood = ''; run(anim, { mode: 'walk', speed: 0 }, 0.6, 31); const calm = rig.parts.mouth.scale.y;
  ok(gasp > calm * 2, 'a gasp opens the mouth', [gasp, calm]);
  // talking: the mouth opens and closes by syllables
  rig.face.talk = 1; let lo = 9, hi = 0, flips = 0, wasOpen = false;
  for (let f = 0; f < 180; f++) { anim.update(1 / 60, 40 + f / 60, { mode: 'walk', speed: 0 }); const y = rig.parts.mouth.scale.y; lo = Math.min(lo, y); hi = Math.max(hi, y); const o = y > calm + 0.5; if (o !== wasOpen) flips++; wasOpen = o; }
  ok(hi > calm + 1 && lo < calm + 0.3 && flips >= 8, 'talking: the mouth moves by syllables', [lo, hi, flips]);
  rig.face.talk = 0;
  // surfacing: a gasp of its own
  run(anim, { mode: 'swim', speed: 0, gasp: 1 }, 0.3, 60);
  ok(rig.face.autoMood === 'gasp', 'surfacing: a gasp', rig.face.autoMood);
}

// ─────────────── the named action clips and sitting (for the townsfolk) ───────────────
{
  const acts = ['carry', 'carry:shoulder', 'carry:side', 'haul', 'talk', 'lantern', 'lean', 'pipe', 'work:mend', 'work:coil', 'work:saw', 'work:sweep', 'work:roll', 'work:gut', 'work:hammer', 'work:lamp', 'work:scrub', 'work:dig', 'work:net-splicing'];
  for (const act of acts) {
    const { rig, anim } = fresh();
    run(anim, { mode: 'walk', speed: 0, act }, 1.0, 3);
    const name = act.split(':')[0];
    ok(anim.state.endsWith('+' + name) && finite(anim), `act '${act}': plays (${anim.state})`);
    rig.root.updateMatrixWorld(true);
    const h = rig.hand.getWorldPosition(V()), hl = rig.handL.getWorldPosition(V());
    ok(h.y > 0.3 && h.y < 2.1 && hl.y > 0.3 && hl.y < 2.1 && Math.abs(h.x) < 0.7 && Math.abs(hl.x) < 0.7, `act '${act}': the hands are in reach`, [h.y, hl.y]);
  }
  // carrying and the lantern walk with the legs going; the arms hold
  const { rig, anim } = fresh();
  run(anim, { mode: 'walk', speed: 1.8, act: 'carry' }, 1.5);
  const a = rig.hand.getWorldPosition(V()), b = rig.handL.getWorldPosition(V());
  ok(anim.state === 'walk+carry' && a.z > 0.15 && b.z > 0.15 && Math.abs(a.y - b.y) < 0.05, 'carry: walking, the load held level in front', [anim.state, a.z, b.z]);
  run(anim, { mode: 'walk', speed: 0, act: 'talk' }, 0.5, 5);
  ok(rig.face.talkAct === 1, 'act talk: the mouth talks too');
  // sitting on benches of three heights: hips over the root at the seat, feet on the ground ahead
  for (const seat of [0.35, 0.45, 0.6]) {
    const { rig: r, anim: an } = fresh();
    run(an, { mode: 'walk', speed: 0, seat }, 1.0);
    const pel = r.pelvis.getWorldPosition(V()), L = ankle(r, 0), R = ankle(r, 1);
    ok(an.state === 'sit' && Math.abs(pel.y - seat - 0.09) < 0.02 && Math.abs(pel.z) < 0.05, `sit on ${seat} m: the hips on the seat`, [an.state, pel.y, pel.z]);
    ok(Math.abs(L.y - ANK) < 0.06 && Math.abs(R.y - ANK) < 0.06 && L.z > 0.15, `sit on ${seat} m: the feet on the ground ahead`, [L.y, R.y, L.z]);
  }
  const { anim: as } = fresh();
  run(as, { mode: 'walk', speed: 0, seat: 0.45, act: 'work:mend' }, 1.0);
  ok(as.state === 'sit+work' && finite(as), 'sitting and working', as.state);
}

// ─────────────── the swim (B7): the crawl turns the head to breathe; the fin kick flexes ───────────────
{
  const { rig, anim } = fresh(); let turn = 0, mouth = 0;
  for (let f = 0; f < 300; f++) { anim.update(1 / 60, f / 60, { mode: 'swim', speed: 1.5, stroke: 2 }); turn = Math.max(turn, anim.cur.nkY); mouth = Math.max(mouth, rig.face.breathe); }
  ok(turn > 0.8 && mouth > 0.5, 'crawl: the head turns out of the water to breathe, the mouth opens', [turn, mouth]);
  const { anim: ad } = fresh(); let pmin = 9, pmax = -9;
  for (let f = 0; f < 300; f++) { ad.update(1 / 60, f / 60, { mode: 'dive', speed: 1.4, stroke: 2, vy: 0 }); if (f > 120) { pmin = Math.min(pmin, ad.cur.pitch); pmax = Math.max(pmax, ad.cur.pitch); } }
  ok(pmax - pmin > 0.06, 'fin kick: the hips rise and fall with the kick', pmax - pmin);
}

console.log(`${n - fails.length} of ${n} passed`);
if (fails.length) { console.log('FAILED: ' + fails.length); process.exit(1); }
console.log('ALL PASS');
