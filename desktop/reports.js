// Tidewright desktop app: feedback reports as files, and the end of the game log for a bug report (docs/BETA.md).
// The game's "Send feedback" panel (beta.js) asks for these through preload.js; main.js answers only the game window.
//   reports.save(text)  -> { ok, file } writes <userData>/reports/tidewright-report-<time>.txt (the newest 20 are kept)
//   reports.logTail(n)  -> the last n lines of logs/tidewright.log, with the Windows user folder shown as ~
//   reports.pathOf(file) the full path of a saved report (for "show it in its folder"), or null for any other name
'use strict';
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 200 * 1024;   // a report is a few kB; anything far bigger is not one
const KEEP = 20;
const NAME = /^tidewright-report-\d{8}-\d{6}(?:-\d+)?\.txt$/;

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** The user's home folder (and anything under it) as ~, so a shared log does not carry the Windows user name. */
function hideHome(line, home) {
  let s = String(line);
  if (home) {
    const variants = new Set([home, home.replace(/\\/g, '/'), home.replace(/\//g, '\\')]);
    for (const v of variants) if (v.length > 2) s = s.split(v).join('~');
  }
  return s.replace(/\b[A-Za-z]:\\{1,2}(?:Users|Documents and Settings)\\{1,2}[^\\\r\n"'<>|:]+/gi, '~').replace(/\/(?:Users|home)\/[^/\s"']+/g, '~')
    // co-op room codes and Steam IDs / lobby ids (steam.js logs them): never in a report
    .replace(/\btw-[a-z0-9]{4}\b/gi, 'tw-****').replace(/\b\d{15,20}\b/g, '[id]');
}

function createReports({ dir, logFile, home = '', now = () => new Date() }) {
  function save(text) {
    try {
      if (typeof text !== 'string' || !text.trim()) return { ok: false, error: 'the report is empty' };
      if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) return { ok: false, error: 'the report is too large' };
      fs.mkdirSync(dir, { recursive: true });
      let base = `tidewright-report-${stamp(now())}`, file = `${base}.txt`, n = 1;
      while (fs.existsSync(path.join(dir, file))) file = `${base}-${n++}.txt`;
      fs.writeFileSync(path.join(dir, file), text.replace(/\r?\n/g, '\r\n'), 'utf8');   // Notepad-friendly line ends
      prune();
      return { ok: true, file };
    } catch (e) {
      return { ok: false, error: e && e.code === 'ENOSPC' ? 'the disk is full' : e && (e.code === 'EACCES' || e.code === 'EPERM') ? 'Windows refused access to the reports folder' : 'the file could not be written' };
    }
  }
  function prune() {
    try {
      const all = fs.readdirSync(dir).filter((f) => NAME.test(f)).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
        .sort((a, b) => b.t - a.t || (a.f < b.f ? 1 : -1));
      for (const x of all.slice(KEEP)) fs.unlinkSync(path.join(dir, x.f));
    } catch (e) { /* keeping old reports is harmless */ }
  }
  function logTail(n = 60) {
    try {
      const st = fs.statSync(logFile), len = Math.min(st.size, 64 * 1024);
      const fd = fs.openSync(logFile, 'r'); const buf = Buffer.alloc(len);
      try { fs.readSync(fd, buf, 0, len, st.size - len); } finally { fs.closeSync(fd); }
      const lines = buf.toString('utf8').split(/\r?\n/).filter((l) => l.trim());
      if (len < st.size) lines.shift();   // the first line may be cut in half
      return lines.slice(-Math.max(1, Math.min(200, n | 0))).map((l) => hideHome(l, home));
    } catch (e) { return []; }
  }
  function pathOf(file) { return typeof file === 'string' && NAME.test(file) && fs.existsSync(path.join(dir, file)) ? path.join(dir, file) : null; }
  return { save, logTail, pathOf, dir };
}

module.exports = { createReports, hideHome };
