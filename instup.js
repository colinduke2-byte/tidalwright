// Tidewright: instance buffer uploads (perf review 2, P2-05). Two helpers for a writer that fills the first n items of an
// instanced attribute each frame:
//   upTo(a, n)       flag only the first n items for upload (three r160 update ranges); nothing at n = 0.
//   upChanged(a, n)  the same, but only when those items differ (bit for bit) from what was last sent, so a still animal, a
//                    standing bird's shape or a post that never moves is not sent again. Returns true when it flagged.
// upChanged keeps a copy of what it last flagged. It sends again whenever it cannot be sure the GPU holds that copy: its last
// range is still waiting (three clears the ranges once it uploads), or another writer flagged the attribute since (its
// version moved), or more items are in use than it last sent. Use it only where the writer rewrites all of the first n items
// before calling it (the draw then reads exactly what was compared). tests/perf/instup-node.mjs checks it against three's
// upload rules.
export const upTo = (a, n) => { if (n > 0) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; } };

const ST = new WeakMap();
export const UPSTATS = { flagged: 0, skipped: 0 };
export function upChanged(a, n) {
  if (!(n > 0)) return false;
  const arr = a.array;
  if (arr.BYTES_PER_ELEMENT !== 4) { upTo(a, n); UPSTATS.flagged++; return true; }
  let s = ST.get(a);
  if (!s || s.arr !== arr) { s = { arr, u: new Uint32Array(arr.buffer, arr.byteOffset, arr.length), copy: new Uint32Array(arr.length), sent: 0, ver: -1 }; ST.set(a, s); }
  const len = n * a.itemSize, u = s.u, c = s.copy, R = a.updateRanges;
  let pend = 0; for (let i = 0; i < R.length; i++) pend = Math.max(pend, R[i].start + R[i].count);
  if (pend === 0 && a.version === s.ver && len <= s.sent) {
    let i = 0; while (i < len && u[i] === c[i]) i++;
    if (i === len) { UPSTATS.skipped++; return false; }
  }
  const hi = Math.min(arr.length, Math.max(len, pend));
  for (let i = 0; i < hi; i++) c[i] = u[i];
  a.clearUpdateRanges(); a.addUpdateRange(0, hi); a.needsUpdate = true;
  s.sent = hi; s.ver = a.version; UPSTATS.flagged++;
  return true;
}
