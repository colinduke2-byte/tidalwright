// node tests/shore/survey.mjs [label] [ids=a,b] [step=10] : swim at every island's shore from every bearing and report
// where the player walks out and where they get stuck. Writes p4shots/shore/survey-<label>.json.
import { open } from '../zone/harness.mjs';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { ISLANDS } from '../../atlas.js';
const label = process.argv[2] || 'now';
const opt = Object.fromEntries(process.argv.slice(3).map((a) => a.split('=')));
const ids = opt.ids ? opt.ids.split(',') : null, step = +(opt.step || 10), only = opt.only ? opt.only.split(',').map(Number) : null;
const OUT = new URL('../../p4shots/shore/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const h = await open(process.env.PAGE || 'index-shore.html', 'play=1', {});
await h.page.waitForTimeout(1500);
const body = readFileSync(new URL('./survey-page.js', import.meta.url), 'utf8');
const t0 = Date.now();
const rows = await h.page.evaluate(`(${body})(${JSON.stringify({ ATLAS: ISLANDS, ids, step, only })})`);
writeFileSync(OUT + `survey-${label}.json`, JSON.stringify(rows, null, 1));
const by = {};
for (const r of rows) {
  const b = by[r.id] ??= { ok: 0, round: 0, stuck: 0, none: 0, cliff: 0, rock: 0, lip: 0, bad: [] };
  if (r.res === 'ok') b.ok++; else if (r.res === 'ok-round-rock') { b.ok++; b.round++; } else if (r.res === 'no-shore') b.none++; else { b.stuck++; b[r.why]++; b.bad.push(r); }
}
const tot = { n: 0, stuck: 0, lip: 0, beachN: 0 };
for (const [id, b] of Object.entries(by)) {
  const n = b.ok + b.stuck, beach = n - b.cliff;
  tot.n += n; tot.stuck += b.stuck; tot.lip += b.lip + b.rock; tot.beachN += beach;
  console.log(`${id.padEnd(10)} bearings ${String(n).padStart(2)}  out ${String(b.ok).padStart(2)} (${b.round} round a rock)  stuck ${String(b.stuck).padStart(2)} (${(100 * b.stuck / Math.max(1, n)).toFixed(0)}%): cliff ${b.cliff}, rock ${b.rock}, lip ${b.lip}  -> stuck where it is not a cliff ${b.rock + b.lip}/${beach} (${(100 * (b.rock + b.lip) / Math.max(1, beach)).toFixed(0)}%)`);
  if (!process.env.QUIET) for (const r of b.bad) console.log(`   ${String(r.deg).padStart(3)} deg ${r.res}/${r.why} ${r.mode} at (${r.x}, ${r.z}) y ${r.y} ground ${r.g} inland ${r.prog} rise3 ${r.rise3} steep ${r.steep} props ${r.props}${r.said ? ' said "' + r.said + '"' : ''} prof ${r.prof.join(' ')}`);
}
console.log(`all       bearings ${tot.n}  stuck ${tot.stuck} (${(100 * tot.stuck / tot.n).toFixed(0)}%)  stuck where it is not a cliff ${tot.lip}/${tot.beachN} (${(100 * tot.lip / tot.beachN).toFixed(1)}%)`);
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s; ${h.errors.length ? h.errors.slice(0, 10).join('\n') : 'no console errors'}`);
await h.close();
