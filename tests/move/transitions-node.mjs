// Moves between land, water, docks and boats (Phase 14, "move"), in node with the real player.js, camera.js and crew.js on the
// game's whole ground. Runs tests/move/probe.mjs (every frame through each move) and checks what it measured.
//   node --import ./tests/zone/on-index.mjs tests/move/transitions-node.mjs
// Before the fixes (main at Phase 14 start): camera jerk wading in 0.069, out 0.054, climbing the Key's dock 0.107, sitting at a
// sloop's helm after her ladder 0.69; swimming under the Key's dock lifted you 1.3 m onto its deck; 1 of 4 island piers could be
// climbed from the water; ladder hands 0.20-0.30 m off their holds (mean), barque 1.35 m at worst.
import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../', import.meta.url).pathname;
const dir = mkdtempSync(join(tmpdir(), 'move-')), out = join(dir, 'probe.json');
const scenes = 'beachIn,beachOut,beachOutRun,dockClimb,underDock,dockRunJump,piers,ladder_sloop,ladder_smack,ladder_barque,ladder_dinghy,helmStand,overboard,overboardSmack,ladder_schooner,ladder_yacht,ladder_ketch,ladder_catamaran,ladder_junk,ladder_brig';
const r = spawnSync(process.execPath, ['--import', './tests/zone/on-index.mjs', 'tests/move/probe.mjs', out, scenes], { cwd: ROOT, encoding: 'utf8', timeout: 900000 });
let M = {};
try { M = JSON.parse(readFileSync(out, 'utf8')); } catch (e) { console.log(r.stdout, r.stderr); }
rmSync(dir, { recursive: true, force: true });

let fails = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${info !== '' ? '  ' + info : ''}`); if (!cond) fails++; };
const g = (k) => M[k] || {};
for (const k of scenes.split(',')) ok(`${k}: ran`, M[k] && !M[k].error, M[k] ? M[k].error || '' : 'missing');

// the camera rides through wading in and out and up onto a dock (a steady walk is about 0.003)
for (const [k, lim] of [['beachIn', 0.02], ['beachOut', 0.02], ['beachOutRun', 0.03], ['dockClimb', 0.02], ['underDock', 0.02], ['dockRunJump', 0.03]])
  ok(`${k}: camera jerk under ${lim}`, g(k).cam?.jerk < lim, g(k).cam?.jerk);
ok('beachIn: into the water and swimming', /swim/.test(g('beachIn').modes || ''), g('beachIn').modes);
ok('beachOut: out of the water on foot', g('beachOut').end?.mode === 'walk', g('beachOut').end?.mode);

// swimming under the Key's dock: stand on the seabed under it, never lifted onto its deck
const wa = g('underDock').walkAt;
ok('underDock: standing up under the dock stays on the seabed', wa && wa.y < wa.deck - 1, JSON.stringify(wa));
ok('underDock: the body moves under 0.2 m a frame', g('underDock').pel?.step < 0.2, g('underDock').pel?.step);

// wading out of your depth: the drawn body carries over the switch to swimming (was 9 cm in one frame, pelvis jerk 0.082)
ok('beachIn: pelvis jerk wading out of your depth under 0.04', g('beachIn').pel?.jerk < 0.04, g('beachIn').pel?.jerk);
// standing up from the helm: the view comes in from far astern without a lurch (was jerk 0.21, 150 m/s at its fastest)
ok('helmStand: camera jerk standing up from the helm under 0.1', g('helmStand').cam?.jerk < 0.1, g('helmStand').cam?.jerk);

// over the side with Space: the hips do not drop as the crouch's blend ends (smack 0.092 before), and off the sloop's rail
// the body carries its fall into the water (jerk 0.195 before, when it went from 11 to 3.2 m/s in one frame)
ok('overboardSmack: pelvis jerk going over the rail under 0.04', g('overboardSmack').pel?.jerk < 0.04, g('overboardSmack').pel?.jerk);
ok('overboard: pelvis jerk into the water off the sloop under 0.17', g('overboard').pel?.jerk < 0.17, g('overboard').pel?.jerk);

// jumping off the dock: the body runs on into the water
ok('dockRunJump: pelvis jerk under 0.12', g('dockRunJump').pel?.jerk < 0.12, g('dockRunJump').pel?.jerk);

// every island pier, jetty and quay can be climbed from the water beside it
ok('piers: some found', g('piers').n >= 4, g('piers').n);
ok('piers: every one climbable from the water', g('piers').n > 0 && g('piers').climbed === g('piers').n, `${g('piers').climbed} of ${g('piers').n}`);

// boarding ladders: each hand on its own hold (0.07 m is the palm's own offset), and the camera on into the helm
for (const [k, lim] of [['ladder_sloop', 0.12], ['ladder_smack', 0.12], ['ladder_barque', 0.18]])
  ok(`${k}: hands on their holds, mean under ${lim} m`, g(k).handHold?.mean < lim, JSON.stringify(g(k).handHold));
for (const k of ['ladder_sloop', 'ladder_smack', 'ladder_dinghy'])
  ok(`${k}: climbs aboard`, g(k).dur > 0, g(k).dur);
for (const k of ['ladder_sloop', 'ladder_smack', 'ladder_dinghy'])
  ok(`${k}: camera jerk sitting down at the helm under 0.35`, g(k).cam?.jerk < 0.35, g(k).cam?.jerk);
ok('ladder_barque: camera jerk on and off her ladder under 0.02', g('ladder_barque').cam?.jerk < 0.02 && g('ladder_barque').down?.cam?.jerk < 0.02, `${g('ladder_barque').cam?.jerk} ${g('ladder_barque').down?.cam?.jerk}`);

// nothing thrown about on the way: turning round on deck, or letting go of a hold behind him, once jerked the head 0.13-0.18 m in a frame
for (const k of ['ladder_sloop', 'ladder_smack', 'ladder_barque', 'ladder_schooner', 'ladder_yacht', 'ladder_ketch', 'ladder_catamaran', 'ladder_junk', 'ladder_brig'])
  ok(`${k}: head jerk under 0.06, up and down`, g(k).head?.jerk < 0.06 && !(g(k).down?.head?.jerk > 0.06), `${g(k).head?.jerk} ${g(k).down?.head?.jerk ?? ''}`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exitCode = fails ? 1 : 0;
