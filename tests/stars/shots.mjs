// Screenshots into p4shots/stars/. TW_KEEP_PAGE=1 node --import ./tests/zone/on-index.mjs tests/stars/shots.mjs [only-prefix]
import { openGame, setSky, shoot } from './lib.mjs';
const only = process.argv[2] || '';
const { browser, page, errors } = await openGame();
const want = (n) => n.startsWith(only);
const moonAim = () => page.evaluate(() => { const d = __tw.stars.moonDir; return { az: (Math.atan2(d.x, -d.z) * 180 / Math.PI + 360) % 360, alt: Math.asin(d.y) * 180 / Math.PI }; });
const take = async (name, sky, view) => { if (!want(name)) return; await setSky(page, sky); console.log(await shoot(page, name, view)); };
await take('01-north-midnight', { hour: 0 }, { az: 0, alt: 18, fov: 75 });
await take('02-south-midnight', { hour: 0 }, { az: 180, alt: 28, fov: 75 });
await take('03-milky-way-summer', { hour: 23, day: 200 }, { az: 180, alt: 30, fov: 80 });
await take('04-milky-way-high', { hour: 23, day: 200 }, { az: 150, alt: 62, fov: 85 });
await take('05-orion-evening', { hour: 21.5, day: 1 }, { az: 110, alt: 35, fov: 60 });
if (want('06-constellations')) {
  await setSky(page, { hour: 21.5, day: 1 }); await page.evaluate(() => __tw.stars.setConstellations(true));
  console.log(await shoot(page, '06-constellations-east', { az: 100, alt: 40, fov: 75 }));
  console.log(await shoot(page, '06-constellations-north', { az: 0, alt: 35, fov: 75 }));
  await page.evaluate(() => __tw.stars.setConstellations(false));
}
// moon phases: day number chosen so the age is about 2, 5, 7.4, 11, 14.8, 19, 22, 26 days
if (want('07-moon')) for (const age of [2.2, 5, 7.4, 11, 14.8, 19, 22.2, 26.5]) {
  await setSky(page, { hour: 22.5, day: 1 + age - 7.5 + 0.0 });
  const m = await moonAim(); console.log('age', age, JSON.stringify(m));
  console.log(await shoot(page, `07-moon-age${String(age).replace('.', '_')}`, { az: m.az, alt: Math.min(m.alt, 70), fov: 14, w: 1280, h: 720 }));
}
if (want('08-moon-wide')) { await setSky(page, { hour: 22.5, day: 8 }); const m = await moonAim(); console.log(await shoot(page, '08-moon-wide', { az: m.az, alt: Math.max(15, m.alt - 12), fov: 75 })); }
if (want('09-dusk')) for (const h of [20.2, 20.6, 21.0, 21.5]) { await setSky(page, { hour: h, day: 1 }); console.log(await shoot(page, '09-dusk-' + h, { az: 90, alt: 30, fov: 75 })); }
if (want('10-dawn')) { await setSky(page, { hour: 5.6, day: 1 }); console.log(await shoot(page, '10-dawn-5.6', { az: 90, alt: 25, fov: 75 })); }
await take('11-cloud-0.5', { hour: 0, cloud: 0.5 }, { az: 180, alt: 28, fov: 75 });
await take('12-cloud-1', { hour: 0, cloud: 1 }, { az: 180, alt: 28, fov: 75 });
await take('13-fog', { hour: 0, fog: 0.5 }, { az: 180, alt: 28, fov: 75 });
await take('14-noon', { hour: 12 }, { az: 180, alt: 28, fov: 75 });
console.log(errors.length ? 'ERRORS ' + errors.join('|') : 'no console errors');
await browser.close();
