// TW_BASE=1: serve the committed (HEAD) versions of the water files instead of the working copies, for before/after shots.
// Must be called before the page navigates; the harness already navigated, so this reloads the page.
import { execFileSync } from 'child_process';
const FILES = ['ocean.js', 'horizon.js', 'sky.js', 'ship.js'];
export async function useBaseline(h) {
  if (!process.env.TW_BASE) return;
  const ROOT = new URL('../../', import.meta.url).pathname;
  for (const f of FILES) {
    const body = execFileSync('git', ['show', `HEAD:${f}`], { cwd: ROOT });
    await h.page.route(`http://tw.test/${f}`, (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body }));
  }
  await h.page.reload();
  await h.page.waitForFunction(() => window.__tw && window.__tw.player, null, { timeout: 120000 });
  await h.ev(() => { const s = document.createElement('style'); s.textContent = 'body > *:not(canvas) { visibility: hidden !important; }'; document.head.appendChild(s); window.__tw.freeze = true; });
}
