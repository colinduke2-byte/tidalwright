// Character review 2: the player in play. Standing, walking, running, at the helm, on deck, fishing, spearfishing, swimming,
// diving, rowing, in the rain and at night; and the scripted moves (hop, climb out, tumble, the sheet seat) posed by the
// player's own animator on a stand-in rig.   node --import ./tests/zone/on-index.mjs tests/charreview/actions.mjs [only,names]
import { start } from './lib.mjs';
const only = process.argv[2] ? process.argv[2].split(',') : null, want = (n) => !only || only.includes(n);
const R = await start('index.html', 'play=1&hour=10&mute=1');
await R.ev(() => { const T = window.__tw; localStorage.clear(); T.menu.skipTitle && T.menu.skipTitle(); T.state.g.time = 10 / 24 * 1200; T.weather.force('calm', { instant: true }); T.advance(1); window.CR.hud(false); });
const dock = () => R.ev(() => { const T = window.__tw, d = T.world.dock; T.keys.clear(); __twTeleport(d.x, d.zroot - 4, 'walk', null, Math.PI); T.player.model.visible = true; T.advance(1); });
const pr = (dist, yawOff, up, lookY, fov) => R.ev(([d, y, u, l, f]) => window.CR.aimRig(window.CR.playerRig(), d, y, u, l, f), [dist, yawOff, up, lookY, fov]);
const step = (keys, secs) => R.ev(([k, s]) => { const T = window.__tw; T.keys.clear(); for (const c of k) T.keys.add(c); T.advance(s); }, [keys, secs]);
const state = () => R.ev(() => { const P = window.__tw.player; return `${P.mode} ${P.animState ? P.animState.clip : ''} v=${Math.hypot(P.velocity.x, P.velocity.z).toFixed(2)}`; });

if (want('ground')) {
  await dock(); await step([], 3);
  await pr(3.2, 0.5, 0.2, 1.0, 40); await R.shot('stand-34', { info: true });
  await pr(3.2, Math.PI, 0.2, 1.0, 40); await R.shot('stand-back');
  // walk and run: a few frames through the stride, side on
  await R.ev(() => { const T = window.__tw; T.player.debug && (T.player.debug.st.yaw = Math.PI); });
  for (const [n, keys, s] of [['walk-a', ['KeyW'], 1.2], ['walk-b', ['KeyW'], 0.2], ['run-a', ['KeyW', 'ShiftLeft'], 1.0], ['run-b', ['KeyW', 'ShiftLeft'], 0.13]]) {
    await step(keys, s); console.log(n, await state()); await pr(4.0, Math.PI / 2, 0.1, 0.9, 38); await R.shot(n);
  }
  await step([], 0.15); await pr(4.0, Math.PI / 2, 0.1, 0.9, 38); await R.shot('run-stop');
  await step([], 2);
}
if (want('helm')) {
  await R.ev(() => { const T = window.__tw; T.keys.clear(); T.boat.position.set(160, 0, -260); T.boat.heading = 2.2; T.boat.speed = 0; T.boat.setAnchor && T.boat.setAnchor(true); T.player.setMode('helm'); T.advance(1.5); });
  const cap = (d, y, u, l, f) => R.ev(([d, y, u, l, f]) => window.CR.aimRig(window.__tw.player.captain.children[0].userData.rig, d, y, u, l, f), [d, y, u, l, f]);
  await cap(3.6, 0.6, 0.6, 0.5, 40); await R.shot('helm-34', { info: true });
  await cap(2.6, Math.PI / 2, 0.3, 0.4, 40); await R.shot('helm-side');
  await R.ev(() => { const T = window.__tw; T.cam.__upd || 0; T.advance(0.5); }); await R.shot('helm-gamecam');
  // standing on deck (crew mode)
  await R.ev(() => { const T = window.__tw; T.crew.standAt(0, -0.6); T.advance(1.5); });
  console.log('deck', await state());
  await pr(3.2, 0.6, 0.4, 0.9, 40); await R.shot('deck-stand');
  await step(['KeyW'], 0.6); await pr(3.2, Math.PI / 2, 0.4, 0.9, 40); await R.shot('deck-walk');
  await step([], 1);
  // rowing (oars out at the helm)
  await R.ev(() => { const T = window.__tw; T.player.setMode('helm'); T.advance(0.5); const r = T.rowing.toggle(T.clock.t); console.log('row', JSON.stringify(r)); T.keys.add('KeyW'); T.advance(2.2); });
  await cap(4.2, 1.2, 1.2, 0.4, 40); await R.shot('row-a');
  await R.ev(() => window.__tw.advance(0.6)); await cap(4.2, 1.2, 1.2, 0.4, 40); await R.shot('row-b');
  await R.ev(() => { const T = window.__tw; T.keys.clear(); T.rowing.toggle(T.clock.t); T.advance(1); });
}
if (want('fish')) {
  await dock(); await R.ev(() => { const T = window.__tw; T.player.tool = 'rod'; T.advance(1); });
  for (const [n, s, extra] of [['fish-charge', 'charge', 0.4], ['fish-fight', 'fight', 1.5], ['fish-landed', 'landed', 0.3]]) {
    await R.ev(([s, e]) => { const T = window.__tw; T.fishing.debug.force(s, undefined, { range: 12 }); T.advance(e); }, [s, extra]);
    console.log(n, await state(), await R.ev(() => window.__tw.fishing.debug.state));
    await pr(3.6, 1.1, 0.4, 1.1, 42); await R.shot(n);
  }
  await pr(1.6, 0.9, 0.3, 1.2, 36); await R.shot('fish-fight-close');
  await R.ev(() => { const T = window.__tw; T.fishing.debug.force && T.player.setMode('walk'); T.player.tool = 'spear'; T.advance(0.5); });
}
if (want('water')) {
  const spot = await R.ev(() => { const r = window.__tw.world.reef; return { x: r.x, z: r.z }; });
  // swimming at the surface: crawl, a few phases, and treading
  await R.ev((p) => { const T = window.__tw; __twTeleport(p.x + 30, p.z + 30, 'swim', null, 0); T.advance(1); }, spot);
  await step([], 1.5); await pr(3.4, 0.7, 0.8, 0.0, 40); await R.shot('swim-tread');
  for (const n of ['swim-crawl-a', 'swim-crawl-b']) { await step(['KeyW'], n.endsWith('a') ? 2 : 0.35); console.log(n, await state()); await pr(3.6, Math.PI / 2, 0.6, 0.0, 40); await R.shot(n); }
  await step(['KeyW', 'ShiftLeft'], 1); await pr(3.6, 0.9, 0.9, 0.0, 40); await R.shot('swim-sprint');
  // under water: fin kick, glide, spear draw
  await R.ev((p) => { const T = window.__tw; __twTeleport(p.x, p.z, 'dive', -3, 0); T.advance(1); }, spot);
  await step(['KeyW'], 1.6); console.log('dive', await state()); await pr(3.4, Math.PI / 2, 0.3, 0.0, 44); await R.shot('dive-kick');
  await step([], 1.2); await pr(3.4, 0.6, 0.6, 0.0, 44); await R.shot('dive-hover');
  await R.ev(() => { const T = window.__tw, st = T.player.debug.st; T.player.tool = 'spear'; st.charging = true; st.wantCharge = true; st.charge = 0.85; T.advance(0.03); st.charging = true; st.charge = 0.85; });
  await pr(2.6, 0.9, 0.3, 0.0, 44); await R.shot('spear-draw');
  await pr(2.2, -0.7, 0.3, 0.0, 44); await R.shot('spear-draw-b');
}
// the scripted moves and the sheet seat, posed by createAnimator on a stand-in rig on the dock
if (want('moves')) {
  await dock();
  const pose = async (name, S, times, cam) => {
    for (const u of times) {
      await R.ev(([S, u, cam]) => {
        const T = window.__tw, d = T.world.dock, CR = window.CR; T.player.model.visible = false;
        CR.lineup([CR.look({})], d.x, d.zroot + 3, 0);
        const r = CR.rigs[0]; const S2 = { ...S }; if (S2.transit) S2.transit = { ...S2.transit, u };
        r.anim.snap(); for (let f = 0; f < 30; f++) r.anim.update(1 / 30, 5 + f / 30, S2); r.rig.root.updateMatrixWorld(true);
        CR.aimRig(r.rig, cam[0], cam[1], cam[2], cam[3], 40);
      }, [S, u, cam]);
      await R.shot(`${name}-${Math.round(u * 100)}`);
    }
  };
  await pose('move-climb', { mode: 'walk', transit: { kind: 'climb', u: 0 } }, [0.2, 0.45, 0.7], [3.4, Math.PI / 2, 0.3, 0.6]);
  await pose('move-hop', { mode: 'walk', transit: { kind: 'hop', u: 0 } }, [0.3, 0.6], [3.4, Math.PI / 2, 0.3, 0.8]);
  await pose('move-sheet', { mode: 'sails', trim: 1, transit: null }, [0], [3.0, 0.6, 0.4, 0.4]);
}
if (want('weather')) {
  await dock(); await R.ev(() => { const T = window.__tw; T.weather.force('storm', { instant: true }); T.advance(3); });
  await pr(3.4, 0.6, 0.3, 1.0, 42); await R.shot('rain-dock');
  await R.ev(() => { const T = window.__tw; T.weather.force('calm', { instant: true }); T.state.g.time = 21.5 / 24 * 1200; T.advance(2); });
  await pr(3.4, 0.6, 0.3, 1.0, 42); await R.shot('night-dock');
  await R.ev(() => { const T = window.__tw; T.player.setMode('helm'); T.advance(1); });
  await R.ev(() => window.CR.aimRig(window.__tw.player.captain.children[0].userData.rig, 3.6, 0.6, 0.6, 0.5, 40)); await R.shot('night-helm');
}
await R.close();
