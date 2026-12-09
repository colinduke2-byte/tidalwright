// Glowing bays, screenshots on a fresh page: node --import ./tests/zone/on-index.mjs tests/glow/shots.mjs [oar|sand] [day] [zoom]
// Day 21 is a moonless night, day 6 a full moon (stars.js calendar). Rows into the bay at 22:00 in calm weather and writes
// p4shots/glow/<bay>-day<day>.png from the helm camera; prints the glow level, its parts and the points alive.
import { open, ROOT } from '../zone/harness.mjs';
import { mkdirSync } from 'fs';
const OUT = ROOT + 'p4shots/glow/'; mkdirSync(OUT, { recursive: true });
const [bayId = 'oar', day = '21', zoom = '0.7'] = process.argv.slice(2);
const h = await open('index.html', 'play=1', { width: 960, height: 600 });
const info = await h.ev(async ([bayId, day, zoom]) => {
  const tw = window.__tw; tw.freeze = true; tw.noRender = true;
  tw.weather.force('calm', { instant: true });
  const B = tw.glow.bays.find((b) => b.id === bayId);
  tw.state.g.day = +day; tw.state.g.time = 22 * 50;
  tw.player.setMode('helm'); tw.boat.position.set(B.wx + 8, 0, B.wz - 6); tw.boat.heading = -0.9; tw.boat.speed = 0;
  for (let i = 0; i < 40; i++) { tw.advance(0.5); await new Promise((r) => setTimeout(r, 20)); }   // the island streams in
  tw.rowing.toggle(0); tw.advance(1.2); tw.keys.add('KeyW'); tw.advance(8);
  tw.cam.zoom = +zoom; tw.cam.reset(tw.boat.heading + 0.5, 0.25); tw.advance(1.5);
  tw.noRender = false;
  return { level: +tw.glow.level.toFixed(2), live: tw.glow.live, parts: tw.glow.debug.parts, speed: +tw.boat.speed.toFixed(2) };
}, [bayId, day, zoom]);
console.log(JSON.stringify(info));
await h.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
await h.page.screenshot({ path: `${OUT}${bayId}-day${day}.png`, timeout: 600000 });
console.log(`wrote p4shots/glow/${bayId}-day${day}.png`);
console.log(h.errors.length ? h.errors.slice(0, 5).join('\n') : 'no console errors');
await h.close();
