import fs from 'fs';
const ROOT = new URL('../../../', import.meta.url).pathname;
export function parse() {
  const out = new Map();
  for (const n of [1, 2, 3]) {
    const L = fs.readFileSync(`${ROOT}/docs/drafts/fishing-behaviour-${n}.md`, 'utf8').split('\n');
    let cur = null, started = false;
    for (let i = 0; i < L.length; i++) {
      const s = L[i];
      if (s.startsWith('* ')) { if (cur) { const k = s.slice(2, s.indexOf(':')); cur[k] = s.slice(s.indexOf(':') + 1).trim(); } continue; }
      if (s.trim() && !s.startsWith('-') && !s.startsWith('#') && !s.startsWith(' ') && (L[i + 1] ?? '').trim() === '' && (L[i + 2] ?? '').startsWith('* ')) {
        const name = s.trim(); cur = out.get(name) ?? { name }; cur['src' + n] = true; out.set(name, cur);
      }
    }
  }
  return out;
}
if (process.argv[2] === 'dump') { const m = parse(); let n = 0; for (const e of m.values()) { if (!e['The fight']) continue; n++; console.log([e.name, e.Method ?? e.Catchable, e.Release ?? '', e['Takes the bait'], e['The fight'], e.Landing].join(' | ')); } console.error(n, m.size); }
