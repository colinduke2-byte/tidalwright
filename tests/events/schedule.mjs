// Events: the schedule over 60 days, spot depths, effects on bites and spawns. Numbers only.
import { open } from '../zone/harness.mjs';
const T = await open('index-events.html', 'play=1');
try {
  await T.ev(() => { window.__tw.freeze = true; window.__tw.noRender = true; });
  const r = await T.ev(async () => {
    const E = await import('./events.js');
    const out = { weeks: [], sky: [], counts: {}, spots: [] };
    const all = E.fishEventsBetween(0, 60 * 24, false, []);
    for (const e of all) { out.counts[e.kind] = (out.counts[e.kind] ?? 0) + 1; out.weeks.push(`${e.kind}@${E.whenText(e.start)}-${(e.end - e.start).toFixed(1)}h ${e.place}`); }
    for (let d = 1; d <= 60; d++) { const N = E.skyNight(d); if (N && (N.aurora || N.meteors || N.eclipse)) out.sky.push(`night ${d}: ${['aurora', 'meteors', 'eclipse'].filter((k) => N[k]).join('+')}${N.peak ? ' (peak)' : ''} fireballs ${N.fireballs.length}`); }
    const w = window.__tw.world;
    for (const S of E.SPOTS) { const g = w.groundAt(S.x, S.z); out.spots.push(`${S.id} ${S.kind} depth ${(-g).toFixed(1)} m zone ${(await import('./atlas.js')).zoneAt(S.x, S.z).kind}`); }
    // overlap: more than 2 fishing events live at once?
    let maxLive = 0; for (let G = 0; G < 60 * 24; G += 0.5) { const n = all.filter((e) => G >= e.start && G < e.end).length; maxLive = Math.max(maxLive, n); }
    out.maxLive = maxLive; out.perWeek = (all.length / (60 / 7)).toFixed(2);
    return out;
  });
  console.log(r.weeks.join('\n')); console.log(r.sky.join('\n')); console.log(JSON.stringify(r.counts), 'per week', r.perWeek, 'max live', r.maxLive); console.log(r.spots.join('\n'));
  console.log('errors', T.errors);
} finally { await T.close(); }
