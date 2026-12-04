// Events smoke test: page loads with no console errors, the schedule, spots and hooks respond.
import { open } from '../zone/harness.mjs';
const T = await open('index-events.html', 'play=1');
try {
  await T.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  await T.ev(() => window.__tw.advance(2));
  const s = await T.ev(() => window.__tw.events.status());
  console.log(JSON.stringify(s, null, 1).slice(0, 1500));
  console.log('errors', T.errors);
} finally { await T.close(); }
