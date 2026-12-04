import { openGame, setSky, shoot } from './lib.mjs';
const { browser, page, errors } = await openGame();
await setSky(page, { hour: 0 });
console.log(await shoot(page, 'x-north', { az: 0, alt: 15 }));
console.log(await shoot(page, 'x-south', { az: 180, alt: 25 }));
console.log(errors);
await browser.close();
