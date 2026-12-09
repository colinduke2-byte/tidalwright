// Photo mode rules with no page (agent photo): the key is free everywhere, the eyes per mode, the light, landscape keys and
// names, the landscape score, the places, and old albums. Prints PASS or FAIL per check and exits 1 on a failure.
//   node --import ./tests/zone/on-index.mjs tests/photo/rules.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname;
const R = await import('../../photo-rules.js');
const { photoPlaces } = await import('../../photocam.js');
const { wildData, WILD } = await import('../../wildlife.js');
let fails = 0;
const ok = (name, cond, info = '') => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : '')); if (!cond) fails++; };
const { PHOTO } = R;

// 1. the key: nothing else in the game reads it (every game file but the photo files and the tests)
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { if (['tests', 'vendor', 'node_modules', '.git', 'docs'].includes(f) || /shots$/.test(f)) continue; const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.(js|html)$/.test(f)) files.push(p); } })(ROOT);
const users = files.filter((f) => readFileSync(f, 'utf8').includes(`'${PHOTO.key}'`) || readFileSync(f, 'utf8').includes(`"${PHOTO.key}"`));
ok('the camera key is used by the photo rules only', users.length === 1 && users[0].endsWith('photo-rules.js'), users.map((f) => f.slice(ROOT.length)).join(', '));
const menu = readFileSync(ROOT + 'menu.js', 'utf8'), tips = readFileSync(ROOT + 'tips.js', 'utf8');
ok('the controls screen has a Photographs section with the key', /\['Photographs', \[\[kbd\('`'\)/.test(menu));
ok('the controls screen no longer says to open the camera from the pause menu', !/then open it from the pause menu\. The wheel zooms/.test(menu));
ok('the camera tip names the key', /the ` key raises it to your eye/.test(tips));

// 2. the eyes
const p = { x: 10, y: 2, z: -4 };
const e = (m, pos = p, sea = 0, yaw = 0) => R.eyeFor(m, pos, sea, yaw, { x: 0, y: 0, z: 0 });
ok('at the helm the eyes are a seated head above the seat', Math.abs(e('helm').y - (2 + PHOTO.eye.helm)) < 1e-9 && e('helm').x === 10);
ok('standing on deck and ashore the eyes are 1.6 m up', Math.abs(e('walk').y - 3.6) < 1e-9 && Math.abs(e('crew').y - 3.6) < 1e-9);
ok('swimming the eyes are just above the water, even in a trough', e('swim', { x: 0, y: -0.1, z: 0 }, 0.3).y > 0.3 && e('swim', { x: 0, y: -0.1, z: 0 }, -0.5).y > -0.5);
const dv = e('dive', { x: 0, y: -0.2, z: 0 }, 0.1, Math.PI / 2);
ok('diving the eyes are under the surface, even right below it', dv.y < 0.1 - 0.3, JSON.stringify(dv));
ok('diving the mask is ahead of the body, the way you look', dv.x > 0.2 && Math.abs(dv.z) < 1e-9, JSON.stringify(dv));
ok('deep down the eyes follow the diver', Math.abs(e('dive', { x: 0, y: -12, z: 0 }, 0).y - (-12 + 0.12)) < 1e-9);
ok('the look up and down is limited', R.clampPitch(5) === PHOTO.pitch[1] && R.clampPitch(-5) === PHOTO.pitch[0] && R.clampPitch(0.3) === 0.3 && R.clampPitch(NaN) === 0);

// 3. the light
ok('the hours give dawn, day, dusk and night', R.moodAt(6) === 'dawn' && R.moodAt(12) === 'day' && R.moodAt(18) === 'dusk' && R.moodAt(23) === 'night' && R.moodAt(2) === 'night' && R.moodAt(26) === 'night' && R.moodAt(-6) === 'dusk');

// 4. keys and names
const names = { 'isle-cliffs': 'Gullhaven', lighthouse: 'The Lantern Cays lighthouse' };
ok('a landscape key is scene:<place>, with the light when it is not day', R.sceneKey('isle-cliffs') === 'scene:isle-cliffs' && R.sceneKey('isle-cliffs', 'dusk') === 'scene:isle-cliffs@dusk' && R.sceneKey('lighthouse', 'day') === 'scene:lighthouse');
ok('isSceneKey tells landscapes from animals', R.isSceneKey('scene:sea') && !R.isSceneKey('bird:laughing') && !R.isSceneKey('land:crab') && !R.isSceneKey('grouper') && !R.isSceneKey(null));
const nm = (k) => R.sceneName(k, names);
ok('names read as plain sentence-case phrases', nm('scene:isle-cliffs') === 'Gullhaven' && nm('scene:isle-cliffs@dusk') === 'Gullhaven at sunset' && nm('scene:lighthouse@night') === 'The Lantern Cays lighthouse at night'
  && nm('scene:isle-cliffs@dawn') === 'Gullhaven at sunrise' && nm('scene:sunset') === 'Sunset at sea' && nm('scene:sea') === 'The open sea' && nm('scene:underwater') === 'Under the sea' && nm('scene:night') === 'The night sky' && nm('scene:gone') === 'A view');
ok('every open-sea name starts with a capital and has no exclamation', ['sea', 'sunrise', 'sunset', 'night', 'underwater'].every((k) => /^[A-Z][a-z ]+$/.test(nm('scene:' + k))));

// 5. the landscape score
const S = (o) => R.scoreLandscape(o);
const mid = S({ cx: 0, cy: 0, size: 0.4, mood: 'day' }), edge = S({ cx: 0.98, cy: 0.95, size: 0.4, mood: 'day' });
ok('a place in the middle scores more than one at the corner', mid.total > edge.total, `${mid.total} vs ${edge.total}`);
ok('a place on a third scores nearly as well as the middle', S({ cx: 1 / 3, cy: 1 / 3, size: 0.4, mood: 'day' }).total >= mid.total - 3);
ok('golden light scores more than noon', S({ cx: 0, cy: 0, size: 0.4, mood: 'dusk' }).total > mid.total);
ok('a speck on the horizon scores less than a place that fills the frame', S({ cx: 0, cy: 0, size: 0.01, mood: 'day' }).total < mid.total);
ok('the sun low over the sea makes a good picture', S({ cx: 0.1, cy: 0.2, size: 0, mood: 'dusk', sun: true }).stars >= 3);
ok('the open sea at noon is a modest picture', S({ size: 0, mood: 'day' }).stars <= 3 && S({ size: 0, mood: 'day' }).stars >= 1);
let good = true;
for (let i = 0; i < 400; i++) { const r = S({ cx: Math.sin(i) * 1.2, cy: Math.cos(i * 1.7), size: (i % 13) / 6, mood: ['day', 'dawn', 'dusk', 'night'][i % 4], sun: i % 3 === 0, under: i % 7 === 0 }); if (!(r.total >= 0 && r.total <= 100 && r.stars >= 1 && r.stars <= 5 && Array.isArray(r.words))) good = false; }
ok('scores stay 0 to 100, stars 1 to 5, for any framing', good);
ok('the star steps match the animal score', JSON.stringify(PHOTO.scene.stars) === JSON.stringify(WILD.score.stars));
ok('an animal under the animal minimum becomes a landscape at the same line', PHOTO.scene.min === WILD.camera.animalMin);

// 6. the places
const P = photoPlaces();
ok('every island, the Lantern Cays lighthouse and the wrecks are places', P.filter((q) => q.id.startsWith('isle-')).length === 8 && P.some((q) => q.id === 'lighthouse') && P.filter((q) => q.id.startsWith('wreck-') && q.under).length >= 4, P.length + '');
ok('place ids are unique and every place has a name', new Set(P.map((q) => q.id)).size === P.length && P.every((q) => /^[A-Z]/.test(q.name) && Number.isFinite(q.x) && Number.isFinite(q.z) && q.r > 0));
ok('no place id has the light separator in it', P.every((q) => !q.id.includes('@') && !q.id.includes(':')));

// 7. old saves and albums
const old = { wild: { cam: 1, ph: { 'bird:laughing': [50, 3, 2, 1], 'land:anole': [40, 2, 3, 1], grouper: [61, 3, 4, 2] }, paid: 30 } };
const d = wildData(old);
ok('an old album loads with every picture as it was', JSON.stringify(Object.keys(d.ph)) === JSON.stringify(['bird:laughing', 'land:anole', 'grouper']) && d.ph.grouper[0] === 61 && d.paid === 30);
const nw = wildData({ wild: { cam: 1, ph: { 'scene:isle-cliffs@dusk': [80, 5, 9, 1], grouper: [61, 3, 4, 2] } } });
ok('an album with landscapes in it loads', !!nw.ph['scene:isle-cliffs@dusk'] && nw.ph['scene:isle-cliffs@dusk'][1] === 5);
ok('a save with no wildlife record gets an empty album', JSON.stringify(wildData({}).ph) === '{}');
const wsrc = readFileSync(ROOT + 'wildlife.js', 'utf8');
ok('landscapes are never paid and never counted as sightings', /function keepScene\(v\)[\s\S]{0,1200}paid: 0/.test(wsrc) && !/function keepScene\(v\)[\s\S]{0,1200}(pay\(|emit\('sighting')/.test(wsrc.slice(wsrc.indexOf('function keepScene'), wsrc.indexOf('function buyCamera'))));
process.exit(fails ? 1 : 0);
