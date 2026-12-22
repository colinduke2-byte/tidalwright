// Damaged host blocks into every exported decoder a guest runs (decode* of the co-op modules), in node: none throws.
//   node --import ./tests/zone/on-index.mjs tests/coop/fuzz-node.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module'; register('../ship/hooks.mjs', import.meta.url);
const ROOT = new URL('../../', import.meta.url); let fails = 0, seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (a) => a[Math.floor(rnd() * a.length)];
const KEYS = ['x', 'z', 'n', 'p', 'm', 'o', 's', 'l', 'd', 'e', 'c', 'v', 't', 'r', 'id', 'lv', 'kind', 'h'], ATOM = [null, 0, -1, 7, 1e6, -1e6, 0.5, '', 'x', 'house', 'constructor', '__proto__', '999', true, false];
const junk = (n = 0) => (n > 3 || rnd() < 0.35 ? pick(ATOM) : rnd() < 0.55 ? Array.from({ length: Math.floor(rnd() * 9) }, () => junk(n + 1)) : Object.fromEntries(Array.from({ length: Math.floor(rnd() * 7) }, () => [pick(KEYS), junk(n + 1)])));
let n = 0;
for (const f of readdirSync(ROOT).filter((q) => q.endsWith('.js'))) {
  const names = [...readFileSync(new URL(f, ROOT), 'utf8').matchAll(/^export (?:function|const) (decode\w*)/gm)].map((m) => m[1]); if (!names.length) continue;
  const M = await import(new URL(f, ROOT)); for (const k of names) { let bad = null; for (let i = 0; i < 3000 && !bad; i++) { const j = junk(); try { if (k === 'decodeCounts') M[k](['house', 'garden', 'x'], j); else M[k](j, k === 'decodeDeliveries' ? 'me' : () => true, new Set()); } catch (e) { bad = `${JSON.stringify(j)} -> ${String(e.stack).split('\n').slice(0, 2).join(' ')}`; } }
    n++; if (bad) fails++; console.log(`${bad ? 'FAIL' : 'PASS'} ${f} ${k}${bad ? '  ' + bad.slice(0, 400) : ''}`); }
}
if (n < 6) { fails++; console.log('FAIL too few decoders found', n); }
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
