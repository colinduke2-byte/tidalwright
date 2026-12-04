// The jib and the mainsail on every point of sail, from several angles (p3shots/ship/jib-*.png).
//   node tests/ship/shot.mjs 8785 tests/ship/scenes-jib.mjs
const pre = `
const { boat, camera, ocean, state, advance, player } = __tw;
const look = (dx, dy, dz, tx = 0, ty = 2.5, tz = 0, fov = 40) => {
  const h = boat.heading, c = Math.cos(h), s = Math.sin(h), p = boat.position;
  const W = (x, y, z) => [p.x + x * c + z * s, p.y + y, p.z - x * s + z * c];
  camera.position.set(...W(dx, dy, dz)); camera.fov = fov; camera.updateProjectionMatrix(); camera.lookAt(...W(tx, ty, tz)); boat.viewFade(camera.position, null, false, 0.016);
};
// Hold her at a true wind angle (degrees, + = wind from port) for some seconds.
const sail = (twa, secs = 10) => { for (let k = 0; k < secs * 5; k++) { boat.heading = ocean.wind.dir + Math.PI - twa * Math.PI / 180; advance(0.2); } };
const info = () => { const j = boat.debug.model.jib.userData.jibState; return { twa: +(boat.twa * 57.3).toFixed(0), boom: +boat.boomAngle.toFixed(2), luff: +boat.luffing.toFixed(2), jibAngle: +j.angle.toFixed(2), wanted: +j.want.toFixed(2), slack: +j.slack.toFixed(2) }; };
const above = () => look(0.01, 19, 0.4, 0, 1, 0.9, 40), ahead = () => look(3.5, 3.2, 13, 0, 3.6, 1, 40), astern = () => look(-1.2, 3.4, -9, 0, 4.2, 2.5, 42), slot = (sx) => look(sx * 5.5, 5.5, 5.5, 0, 4.2, 1.6, 40), side = (sx) => look(sx * 14, 3, 2, 0, 3.8, 0.6, 38);
`;
export default [
  { name: 'jib-00-setup', shot: false, js: pre + `boat.position.set(160, 0, -260); boat.autoTrim = true; boat.reef = 0; ocean.setWeather({ windSpeed: 7, wave: 1, chop: 1 }); sail(60, 15); return { speed: boat.speed, wind: ocean.wind };` },
  { name: 'jib-01-close-hauled-port-above', js: pre + `sail(48, 12); above(); return info();` },
  { name: 'jib-02-close-hauled-port-slot', js: pre + `slot(-1); return info();` },
  { name: 'jib-03-close-hauled-port-astern', js: pre + `astern(); return info();` },
  { name: 'jib-04-close-hauled-port-lee-side', js: pre + `side(-1); return info();` },
  { name: 'jib-05-close-hauled-starboard-above', js: pre + `sail(-48, 12); above(); return info();` },
  { name: 'jib-06-close-hauled-starboard-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-07-mid-tack-above', js: pre + `sail(-48, 4); for (let k = 0; k < 9; k++) { boat.heading = ocean.wind.dir + Math.PI - (-48 + k * 6) * Math.PI / 180; advance(0.12); } above(); return info();` },
  { name: 'jib-08-mid-tack-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-09-luffing-head-to-wind-above', js: pre + `sail(15, 5); above(); return info();` },
  { name: 'jib-10-luffing-head-to-wind-slot', js: pre + `slot(-1); return info();` },
  { name: 'jib-11-beam-reach-above', js: pre + `sail(90, 12); above(); return info();` },
  { name: 'jib-12-beam-reach-slot', js: pre + `slot(-1); return info();` },
  { name: 'jib-13-beam-reach-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-14-broad-reach-above', js: pre + `sail(135, 12); above(); return info();` },
  { name: 'jib-15-broad-reach-slot', js: pre + `slot(-1); return info();` },
  { name: 'jib-16-broad-reach-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-17-broad-reach-sheet-right-out-above', js: pre + `boat.autoTrim = false; for (let k = 0; k < 50; k++) { boat.sheet = 1.5; boat.heading = ocean.wind.dir + Math.PI - 150 * Math.PI / 180; advance(0.2); } above(); return info();` },
  { name: 'jib-18-broad-reach-sheet-right-out-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-19-dead-run-goosewing-above', js: pre + `boat.autoTrim = true; sail(178, 14); above(); return info();` },
  { name: 'jib-20-dead-run-goosewing-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-21-dead-run-goosewing-astern', js: pre + `astern(); return info();` },
  { name: 'jib-22-mid-gybe-above', js: pre + `for (let k = 0; k < 12; k++) { boat.heading = ocean.wind.dir + Math.PI - (178 + k * 4) * Math.PI / 180; advance(0.1); } above(); return info();` },
  { name: 'jib-23-mid-gybe-ahead', js: pre + `ahead(); return info();` },
  { name: 'jib-24-after-gybe-above', js: pre + `sail(-150, 1.2); above(); return info();` },
  { name: 'jib-25-reef1-close-hauled-slot', js: pre + `boat.reef = 1; sail(-50, 14); slot(1); return info();` },
  { name: 'jib-26-reef2-close-hauled-slot', js: pre + `boat.reef = 2; sail(-50, 14); slot(1); return info();` },
  { name: 'jib-27-reef2-broad-reach-above', js: pre + `sail(-140, 12); above(); return info();` },
  { name: 'jib-28-reef2-run-ahead', js: pre + `sail(-178, 12); ahead(); return info();` },
  { name: 'jib-29-reef3-side', js: pre + `boat.reef = 3; sail(-60, 12); side(1); return { visible: boat.debug.model.jib.visible };` },
  { name: 'jib-30-full-sail-side', js: pre + `boat.reef = 0; sail(-60, 14); side(1); return info();` },
];
