// Real Pointer Lock: the pause menu and the bag take the mouse back; closing them asks for it again.
import { launch, adv, ev } from './lib.mjs';
const L = await launch();
const p = await L.open('mode=walk');
const S = () => ev(p, () => ({ captured: __tw.cam.captured, lockEl: !!document.pointerLockElement, menu: __tw.menu.isOpen, bag: __tw.inv.isOpen, mode: __tw.cam.mode }));
await adv(p, 1); await p.mouse.click(640, 300); await p.waitForTimeout(700); await adv(p, 0.1);
console.log('clicked', JSON.stringify(await S()));
await p.keyboard.press('KeyP'); await p.waitForTimeout(700); await adv(p, 0.1); await p.waitForTimeout(500);
console.log('P (pause)', JSON.stringify(await S()));
await p.keyboard.press('KeyP'); await p.waitForTimeout(700); await adv(p, 0.1); await p.waitForTimeout(700); await adv(p, 0.1);
console.log('P again (resume)', JSON.stringify(await S()));
await p.keyboard.press('Tab'); await p.waitForTimeout(700); await adv(p, 0.1); await p.waitForTimeout(500);
console.log('Tab (bag)', JSON.stringify(await S()));
await p.keyboard.press('Tab'); await p.waitForTimeout(700); await adv(p, 0.1); await p.waitForTimeout(700); await adv(p, 0.1);
console.log('Tab again', JSON.stringify(await S()));
console.log('errors', JSON.stringify(L.errors));
await L.browser.close();
