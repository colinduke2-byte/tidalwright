// Real Pointer Lock in the browser: capture on click, Esc releases without opening the menu, second Esc opens it.
// Then the same page inside a sandboxed iframe (no allow-pointer-lock), as in a claude.ai artifact: falls back to edge-pan.
import { launch, adv, ev, shot } from './lib.mjs';
const L = await launch();
const S = (p) => ev(p, () => { const c = __tw.cam, s = c.debug.state; return { mode: c.mode, captured: c.captured, lockEl: !!document.pointerLockElement, menu: __tw.menu.isOpen, paused: __tw.state.paused, hint: s.hint, cross: s.cross, yaw: +c.yaw.toFixed(4), pitch: +c.pitch.toFixed(4), charge: __tw.player.charge, blocks: c.escGuard }; });
{
  const p = await L.open('mode=walk');
  await adv(p, 1);
  console.log('before click', JSON.stringify(await S(p)));
  await p.mouse.click(640, 300); await p.waitForTimeout(600); await adv(p, 0.1);
  console.log('after click ', JSON.stringify(await S(p)));
  const a = await S(p);
  if (a.captured) {
    await p.mouse.move(740, 300); await p.mouse.move(840, 330); await p.waitForTimeout(300); await adv(p, 0.1);
    console.log('after real mouse move (+200, +30 px)', JSON.stringify(await S(p)));
    await p.mouse.down(); await adv(p, 0.3); console.log('held 0.3 s: charge', (await S(p)).charge); await p.mouse.up(); await adv(p, 1.5);
    await shot(p, 'lock-captured');
    await p.keyboard.press('Escape'); await p.waitForTimeout(500); await adv(p, 0.1);
    console.log('after Esc #1', JSON.stringify(await S(p)));
    if ((await S(p)).captured) { console.log('(headless did not release on Esc; simulating the release)'); await ev(p, () => { document.exitPointerLock(); }); await p.waitForTimeout(300); await ev(p, () => __tw.cam.debug.escRelease()); }
    await p.waitForTimeout(500);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500); await adv(p, 0.1);
    console.log('after Esc #2', JSON.stringify(await S(p)));
  }
  // Esc delivered to the page together with the release (browsers that pass it on): must not open the menu
  await ev(p, () => { if (__tw.menu.isOpen) __tw.menu.close?.(); });
  await p.close();
}
{
  // The Esc press that frees the mouse must do nothing else, whether or not the browser passes it to the page.
  const p = await L.open('mode=walk');
  await adv(p, 1);
  const r = await ev(p, async () => {
    const tw = __tw, c = tw.cam, out = {}; const esc = () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true })); document.body.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape', bubbles: true })); };
    c.debug.forceCapture(true); tw.advance(0.1);
    tw.pressed.clear(); esc(); out['Esc while captured: menu open, game saw Esc'] = [tw.menu.isOpen, tw.pressed.has('Escape')];
    c.debug.escRelease(); esc(); out['Esc 0 ms after the release (same press): menu open, game saw Esc'] = [tw.menu.isOpen, tw.pressed.has('Escape')]; out.captured = c.captured;
    await new Promise((r) => setTimeout(r, 400)); tw.advance(0.1);
    esc(); out['Esc 400 ms later (second press): menu open'] = tw.menu.isOpen;
    return out;
  });
  console.log(JSON.stringify(r));
  await shot(p, 'esc-second-opens-menu');
  // pause menu and panels take the mouse back; closing them asks for it again
  await p.close();
}
{
  const before = L.errors.length;
  const p = await L.ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') L.errors.push('[sandbox] ' + m.text()); });
  p.on('pageerror', (e) => L.errors.push('[sandbox] ' + e));
  await p.goto('http://localhost:8775/index-cam-sandbox.html');
  const f = p.frames().find((x) => x.url().includes('index-cam.html')) ?? p.frames()[1];
  await f.waitForFunction(() => window.__tw && window.__tw.fishing, null, { timeout: 120000 });
  await f.evaluate(() => { __tw.freeze = true; __tw.advance(1); });
  console.log('sandbox before click', JSON.stringify(await S(f)));
  await p.mouse.click(640, 300); await p.waitForTimeout(800); await f.evaluate(() => __tw.advance(0.1));
  console.log('sandbox after click ', JSON.stringify(await S(f)));
  await p.mouse.move(1260, 360); await p.waitForTimeout(200);
  const y0 = (await S(f)).yaw; await f.evaluate(() => __tw.advance(1));
  const s1 = await S(f);
  console.log('sandbox cursor at right edge for 1 s: yaw', y0, '->', s1.yaw, JSON.stringify(s1));
  await p.screenshot({ path: new URL('../../p2shots/cam/sandbox-fallback.png', import.meta.url).pathname });
  await p.mouse.move(640, 360); await p.waitForTimeout(200); await f.evaluate(() => __tw.advance(1));
  console.log('sandbox cursor at centre for 1 s: yaw', (await S(f)).yaw);
  await p.mouse.click(640, 300); await p.waitForTimeout(300);
  await p.mouse.down(); await f.evaluate(() => __tw.advance(0.3)); console.log('sandbox: second click is an action, charge', (await S(f)).charge); await p.mouse.up();
  console.log('sandbox console errors:', JSON.stringify(L.errors.slice(before)));
  L.errors.length = before;
}
console.log('errors:', JSON.stringify(L.errors));
await L.browser.close();
