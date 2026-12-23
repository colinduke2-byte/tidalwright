// Every journal page has its own id: journal.js addPage keeps the first page of an id and drops the next, without a word. Node, no browser:
//   node tests/ui/journal-ids-node.mjs
import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '../..'), seen = new Map(); let bad = 0, n = 0;
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(d, e.name)) : e.name.endsWith('.js') ? [path.join(d, e.name)] : []));
const all = [...fs.readdirSync(ROOT).filter((f) => f.endsWith('.js')).map((f) => path.join(ROOT, f)), ...files(path.join(ROOT, 'regions'))];
for (const f of all) for (const m of fs.readFileSync(f, 'utf8').matchAll(/addPage\(\{\s*id: '([\w-]+)'/g)) { n++; if (seen.has(m[1])) { bad++; console.log(`FAIL page '${m[1]}' is added by ${seen.get(m[1])} and by ${path.basename(f)}`); } seen.set(m[1], path.basename(f)); }
if (n < 8) { bad++; console.log(`FAIL only ${n} pages found: the pattern no longer fits`); }
console.log(bad ? `${bad} FAILED` : `ALL PASS: ${n} pages, each with its own id`); process.exit(bad ? 1 : 0);
