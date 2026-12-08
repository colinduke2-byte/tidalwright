// Fly fishing end to end on index.html (served from disk, no web server):
//   node --import ./tests/zone/on-index.mjs tests/fly/browser.mjs
// Buy the fly rod, line and flies at the Gullhaven chandlery, wade out on a Tangle Isles flat, take up the fly rod with E, false
// cast and shoot to a tailing bonefish: a cast on its head and a line across its back spook it, a cast that leads it is seen.
// Strip the fly, strip-strike the take, fight it (into the backing for a tarpon) and land it: a bonefish is kept for the bag or
// let go with E, a tarpon is always let go for the catch register. A twitch instead of a strip strike pulls the fly away.
import { open } from '../tackle/harness.mjs';
const h = await open('index.html', 'play=1&mode=walk&px=2130&pz=2490&tool=rod&t=5&hour=10');
await h.page.waitForFunction(() => window.__tw && window.__tw.fly, null, { timeout: 60000 });
const out = await h.ev(async () => {
  const tw = __tw, fly = tw.fly, d = fly.debug, el = tw.renderer.domElement, L = [];
  let pass = 0, fail = 0;
  const ok = (name, c, detail = '') => { if (c) pass++; else fail++; L.push(`${c ? 'PASS' : 'FAIL'} ${name}${detail ? ': ' + detail : ''}`); };
  tw.freeze = true; tw.noRender = true; tw.cam?.debug?.forceFallback?.(); tw.player.aim = null;
  const down = () => el.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true }));
  const up = () => window.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
  const H = 1 / 30, adv = (s) => tw.advance(s);
  const key = (c) => { tw.pressed.add(c); adv(H); };
  const until = (fn, max, step = H) => { let t = 0; while (!fn() && t < max) { adv(step); t += step; } return fn(); };
  const g = () => tw.state.g, bagN = () => g().bag.length + g().hold.length;
  const evs = () => d.events.join(' ');
  d.noSpawn = true; d.trueCast = true;
  const P = tw.player.position;

  // ---- the kit
  ok('no kit: E does not take up a fly rod', fly.enter() === false && !fly.on);
  g().money = 1000; const m0 = g().money;
  const r1 = fly.shopAct('fly-buy', { item: 'fly-rod' }), r2 = fly.shopAct('fly-buy', { item: 'fly-line' }), r3 = fly.shopAct('fly-buy', { item: 'fly-shrimp' });
  ok('bought the rod, the line and a pack of shrimp flies', !r1.bad && !r2.bad && !r3.bad && d.kit.rod && d.kit.line && d.kit.n['fly-shrimp'] === 2, r3.note);
  ok('the kit cost 300 + 60 + 50 coins', m0 - g().money === 410, String(m0 - g().money));
  ok('the rod is not sold twice', fly.shopAct('fly-buy', { item: 'fly-rod' }).bad === true);
  ok('the chandlery lists the fly kit', /Fly fishing/.test(fly.shopHtml()) && /Wool crab fly/.test(fly.shopHtml()));
  ok('the save holds the kit under state.g.fly', g().fly && g().fly.rod === true && g().fly.n['fly-shrimp'] === 2);

  // ---- wading in and taking up the rod
  adv(0.3);
  ok('standing in the shallows of the flat', d.standing.zone === 'flats' && d.standing.depth > 0.1 && d.standing.depth < 1 && !d.standing.err, JSON.stringify(d.standing));
  ok('the prompt offers the fly rod', /take up the fly rod/.test(tw.player.prompt || ''), tw.player.prompt);
  key('KeyE');
  ok('E takes up the fly rod', fly.on && d.rawState === 'idle');
  ok('the rod-and-line mode stands down', tw.player.fishing === fly && tw.fishing.debug.rawState === 'idle');

  const place = (id, dist, show = 'tail') => {
    d.clearFish(); const a = tw.player.facing;
    return d.spawn(id, { x: P.x + Math.sin(a) * dist, z: P.z + Math.cos(a) * dist, heading: a + Math.PI / 2, show, life: 999 });
  };
  const reel = () => { key('Escape'); until(() => d.rawState === 'idle', 3); if (d.rawState !== 'idle') L.push('note: reel left it ' + d.rawState); };
  /** False cast n times and let go mid-way through the forward stroke, aimed by aimFn each frame. */
  const castTo = (aimFn, n = 3, at = 0.72) => {
    if (d.rawState === 'fishing') reel();
    until(() => d.rawState === 'idle', 4);
    down(); adv(H); let k = 0;
    while (!(d.nFalse >= n && d.u > at - 0.06 && d.u < at + 0.06) && k < 600) { d.aimAt = aimFn(); adv(H); k++; }
    up(); adv(H);
    until(() => d.rawState !== 'shoot' && d.rawState !== 'lay' && d.rawState !== 'false', 4);
    return d.lastCast;
  };

  // ---- on its head
  let f = place('bonefish', 13);
  let c = castTo(() => ({ x: f.x, z: f.z }));
  ok('false casts carry more line', d.carried > 10 && /false:3/.test(evs()), d.carried.toFixed(1));
  ok('a cast on its head spooks it', f.mode === 'spooked' && c.spooked === 1, JSON.stringify(c));
  reel();
  // ---- across its back
  f = place('bonefish', 10);
  const Hd = fly.rodState.hand;
  c = castTo(() => ({ x: Hd.x + (f.x - Hd.x) * 1.5, z: Hd.z + (f.z - Hd.z) * 1.5 }));   // past it, the line over its back
  ok('a line across its back lines it', f.mode === 'spooked' && c.lined === 1, JSON.stringify(c));
  reel();
  // ---- a slap
  f = place('bonefish', 12);
  c = castTo(() => ({ x: f.x + f.hx * 2.2, z: f.z + f.hz * 2.2 }), 3, 0.95);
  ok('a late release slaps the line down and spooks it', c.kind === 'late' && f.mode === 'spooked', JSON.stringify(c));
  reel();

  // ---- a good lead, the strip, a twitch that pulls it away
  // Sight fishing has chance in it (a false cast may spook a fish that sees it): up to three fish, each a fresh stalk, and every miss is printed.
  const stalk = (id, show) => {
    for (let tries = 1; tries <= 3; tries++) {
      f = place(id, 12, show);
      c = castTo(() => ({ x: f.x + f.hx * f.lead, z: f.z + f.hz * f.lead }));
      if (f.mode === 'follow') {
        until(() => d.rawState !== 'fishing', 0.8);   // let it settle before the first strip
        for (let i = 0; i < 14 && d.rawState === 'fishing'; i++) { down(); adv(H); up(); until(() => d.rawState !== 'fishing', 0.85); }
      }
      if (d.rawState === 'take') return true;
      L.push(`note: ${id} try ${tries}: ${d.rawState}, fish ${f.mode}, interest ${f.interest.toFixed(2)}, ev ${d.events.slice(-8).join(' ')}`);
      if (d.rawState === 'fishing') reel();
    }
    return false;
  };
  ok('a cast that leads the bonefish is seen and it eats the stripped fly', stalk('bonefish') && /seen:bonefish/.test(evs()) && /take:bonefish/.test(evs()), JSON.stringify(c));
  down(); adv(0.05); up(); adv(H);
  ok('a twitch instead of a strip strike pulls the fly away', d.lastEnd === 'missed:pulled' && f.mode === 'spooked', d.lastEnd);
  reel();

  // ---- hook, fight and land a bonefish, keep it
  const fight = (max = 240) => {
    let t = 0, held = false;
    while (d.rawState === 'fight' && t < max) {
      const F = d.fight, want = F.phase !== 'run' && F.jump < 0 && F.T < 0.7;
      if (want && !held) { down(); held = true; } else if (!want && held) { up(); held = false; }
      adv(H); t += H;
    }
    if (held) up();
    adv(H); return t;
  };
  const strike = () => { adv(0.15); down(); adv(0.35); return d.rawState === 'fight'; };
  ok('a bonefish eats again', stalk('bonefish'));
  ok('the strip strike hooks it', strike(), d.rawState);
  up(); const ft = fight();
  ok('the bonefish is played and landed by hand', d.rawState === 'landed' && d.landed.sp.id === 'bonefish' && d.landed.rule === 'choice', `${d.rawState} ${d.lastEnd} after ${ft.toFixed(0)} s`);
  const bag0 = bagN(); adv(0.2); down(); adv(H); up(); adv(H);
  ok('a click keeps it: it goes in the bag, caught on the fly', bagN() === bag0 + 1 && d.lastEnd === 'kept:bonefish', d.lastEnd);
  ok('the log has it with fly gear', [...g().bag, ...g().hold].some((it) => it.speciesId === 'bonefish'));
  until(() => d.rawState === 'idle', 3);

  // ---- another, let go with E
  ok('a third bonefish eats', stalk('bonefish'));
  ok('hooked', strike()); up(); fight();
  ok('landed', d.rawState === 'landed', d.rawState + ' ' + d.lastEnd);
  adv(0.4);
  ok('the prompt offers to let it go', /let it go/.test(tw.player.prompt || ''), tw.player.prompt);
  const rel0 = tw.log.released.length, bag1 = bagN();
  key('KeyE');
  ok('E lets it go: released, not in the bag', d.lastEnd === 'released:bonefish:chosen' && bagN() === bag1 && tw.log.released.length === rel0 + 1, d.lastEnd);
  ok('the released fish swims off', d.fish.some((x) => x.id === 'bonefish' && x.mode === 'spooked'));
  until(() => d.rawState === 'idle', 4);

  // ---- a tarpon on the minnow fly: into the backing, let go for the register
  if (d.rawState !== 'idle') reel();
  fly.shopAct('fly-buy', { item: 'fly-minnow' }); adv(0.4);
  ok('E ties on the next fly', /tie on the sparse minnow fly/.test(tw.player.prompt || ''), tw.player.prompt);
  key('KeyE'); ok('the minnow fly is on', d.kit.cur === 'fly-minnow');
  const rel1 = tw.log.released.length, bag2 = bagN();
  ok('a rolling tarpon takes the minnow fly', stalk('tarpon', 'roll'), d.rawState + ' ' + JSON.stringify(c));
  ok('hooked a tarpon', strike()); up();
  const L0 = d.fight.L ?? 0; let maxL = 0; { let t = 0, held = false; while (d.rawState === 'fight' && t < 300) { const F = d.fight, want = F.phase !== 'run' && F.jump < 0 && F.T < 0.7; if (want !== held) { want ? down() : up(); held = want; } maxL = Math.max(maxL, F.L); adv(H); t += H; } if (held) up(); adv(H); }
  ok('the tarpon is landed', d.landed.sp?.id === 'tarpon' && (d.rawState === 'landed' || /released:tarpon/.test(d.lastEnd)), d.rawState + ' ' + d.lastEnd + ' line ' + maxL.toFixed(0));
  ok('the tarpon ran, taking line off the reel', maxL >= L0 + 3, `${L0.toFixed(0)} m at the strike, ${maxL.toFixed(0)} m at most`);
  ok('a tarpon is never kept: let go for the register', /released:tarpon:rule/.test(evs()) && bagN() === bag2 && tw.log.released.length === rel1 + 1 && tw.log.released.at(-1).photo === true);
  until(() => d.rawState === 'idle', 5);

  // ---- putting it away
  key('Digit2');
  ok('choosing a tool puts the fly rod away', !fly.on && d.rawState === 'off');
  ok('rod fishing is back', tw.player.fishing === tw.fishing);
  return { L, pass, fail };
});
for (const l of out.L) console.log(l);
const errs = h.errors.filter((e) => !/favicon/.test(e));
console.log(errs.length ? 'FAIL console errors: ' + errs.slice(0, 5).join(' | ') : 'PASS no console errors');
const fails = out.fail + (errs.length ? 1 : 0);
console.log(fails ? `${fails} FAILED` : `ALL PASS (${out.pass + 1})`);
await h.close();
process.exit(fails ? 1 : 0);
