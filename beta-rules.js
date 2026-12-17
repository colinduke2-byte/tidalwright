// Tidewright closed beta: the version, the error log and the feedback report, as plain data (docs/BETA.md).
// No DOM and no game state here, so node can test it (tests/beta/beta-node.mjs). beta.js is the part on screen.
//
// One version for the whole game: the web link shows it, the desktop app's package.json carries the same string
// (tests/desktop/check.mjs and tests/beta/beta-node.mjs fail if the two drift apart), and every report names it.

export const VERSION = '0.9.8-beta.1';                // semver: desktop/package.json "version" must equal this
export const CHANNEL = 'beta';                         // 'beta' while testers play it; 'release' turns the beta labels off
export const VERSION_LABEL = 'Closed beta 0.9.8 (beta 1)';
export const SHORT_LABEL = 'Tidewright beta 0.9.8';

// ===================================================================================================================
// SETTING FOR COLIN: the private GitHub repository that beta reports go to (Colin's pick, 14 December 2026).
// 1. On GitHub, make a PRIVATE repository with exactly this owner and name (docs/beta-repo/README.md has the steps).
// 2. Copy docs/beta-repo/.github into it and invite each tester as a collaborator.
// 3. Change ready to true here. Until then "Send report" stays hidden and testers copy or save the report instead.
export const BETA_REPO = { owner: 'colinduke2-byte', repo: 'tidewright-beta', ready: false };
// ===================================================================================================================

// Where reports go (docs/BETA.md, "Where reports go"):
//   github: { owner, repo }  "Send report" opens a new GitHub issue on that repository, filled in, in the player's browser
//   link:   'https://...'    "Send report" copies the report and opens that page (a form) for the player to paste it in
// With neither set, players copy the report or save it as a file and send it to Colin themselves.
export const FEEDBACK = { github: BETA_REPO.ready ? { owner: BETA_REPO.owner, repo: BETA_REPO.repo } : null, link: null };
/** The issue template in the beta repository that the game's reports fill (docs/beta-repo/.github/ISSUE_TEMPLATE). */
export const ISSUE_TEMPLATE = 'beta-report.md';

export const KINDS = [
  { id: 'bug', label: 'Something is wrong', title: 'Bug' },
  { id: 'idea', label: 'An idea or a wish', title: 'Idea' },
  { id: 'other', label: 'Something else', title: 'Feedback' },
];
export const LIMITS = { summary: 120, text: 4000, errors: 30, errorText: 400, logLines: 60, url: 7500, report: 60000 };

// ---- scrubbing: nothing that names the player's computer goes into a report ---------------------------------------
/** Paths and links shortened to a file name, home folders and e-mail addresses taken out. */
export function scrub(s) {
  let t = String(s == null ? '' : s);
  // a URL to one of the game's files: keep the file name (and line) only. app://, http(s)://, blob:, file:
  t = t.replace(/\b(?:https?|app|file|blob:https?|blob:app):\/\/[^\s"'()<>]*?\/([\w.-]+\.(?:m?js|html|json))(?=[:)\s"'?#]|$)(?:\?[^\s"'()<>:]*)?/gi, '$1');
  t = t.replace(/\b(?:https?|app|file|blob):\/\/[^\s"'()<>]+/gi, '[link]');                    // any other link
  t = t.replace(/\b[A-Za-z]:\\{1,2}(?:Users|Documents and Settings)\\{1,2}[^\\\r\n"'<>|:]+/gi, '~');   // C:\Users\<name> (a name may have spaces; also JSON-escaped)
  t = t.replace(/(?:\/(?:Users|home)\/)[^/\s"']+/g, '~');                                          // /Users/<name>, /home/<name>
  t = t.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]');
  t = maskIds(t);
  return t;
}
/** Co-op room codes (tw-abcd) and long numbers such as Steam IDs and lobby ids: never in a report. */
export function maskIds(s) {
  return String(s).replace(/\btw-[a-z0-9]{4}\b/gi, 'tw-****').replace(/\b\d{15,20}\b/g, '[id]');
}
const clip = (s, n) => { const t = String(s); return t.length > n ? t.slice(0, Math.max(0, n - 1)) + '…' : t; };

// ---- the error log: the last few errors of this run, for a bug report ---------------------------------------------
/**
 * A small ring of the errors the page has seen: uncaught errors, failed promises and console.error lines.
 * The same message again only raises its count. Nothing is sent anywhere; a report includes it only if the player keeps
 * "Include game details" on.
 */
export function createErrorLog({ max = LIMITS.errors, now = () => 0 } = {}) {
  const list = [];
  let total = 0, uncaught = 0;   // uncaught: errors nothing in the game caught ('error', 'promise'); console lines were handled
  return {
    add(kind, message, where = '') {
      const msg = clip(scrub(message), LIMITS.errorText), at = where ? clip(scrub(where), 120) : '';
      if (!msg) return;
      total++; if (kind === 'error' || kind === 'promise') uncaught++;
      const same = list.find((e) => e.kind === kind && e.msg === msg && e.at === at);
      if (same) { same.count++; same.last = now(); return; }
      list.push({ kind, msg, at, count: 1, first: now(), last: now() });
      if (list.length > max) list.shift();
    },
    get entries() { return list.slice(); },
    get total() { return total; },
    get uncaught() { return uncaught; },
    clear() { list.length = 0; total = 0; uncaught = 0; },
  };
}
/** The text of an Error, an event's error or anything else thrown, in one line. */
export function errorText(x) {
  if (x == null) return '';
  if (typeof x === 'string') return x;
  if (x instanceof Error || (typeof x === 'object' && 'message' in x)) {
    const name = x.name && x.name !== 'Error' ? `${x.name}: ` : '';
    const top = typeof x.stack === 'string' ? (x.stack.split('\n').find((l) => /\bat\b|@/.test(l)) || '').trim() : '';
    return `${name}${x.message}${top ? ` (${top.replace(/^at\s+/, '')})` : ''}`;
  }
  try { return JSON.stringify(x); } catch (e) { return String(x); }
}
const fmtSecs = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m ? `${m} min ${s % 60} s` : `${s} s`; };

// ---- the report ----------------------------------------------------------------------------------------------------
/**
 * The report as text. `details` is what the game knows (see beta.js gatherDetails): only used when `include` is true.
 * Returns { title, body, text } where text = title + body, for copying or saving.
 */
export function composeReport({ kind = 'bug', summary = '', text = '', include = true, details = {}, errors = [], logTail = [] } = {}) {
  const K = KINDS.find((k) => k.id === kind) || KINDS[0];
  const sum = clip(String(summary).replace(/\s+/g, ' ').trim(), LIMITS.summary) || '(no summary)';
  const title = `[${K.title}] ${sum}`;
  const lines = [];
  lines.push(String(text).trim().slice(0, LIMITS.text) || '(no description)');
  lines.push('');
  if (include) {
    lines.push('### Game details');
    for (const [k, v] of Object.entries(details)) if (v != null && v !== '') lines.push(`- ${k}: ${clip(scrub(v), 300)}`);
    if (errors.length) {
      lines.push('', `### Errors this run (${errors.length})`);
      for (const e of errors) lines.push(`- ${e.kind}${e.count > 1 ? ` x${e.count}` : ''} at ${fmtSecs(e.first)}: ${e.msg}${e.at ? ` (${e.at})` : ''}`);
    } else lines.push('', '### Errors this run', '- none');
    if (logTail.length) {
      lines.push('', '### Desktop log (last lines)', '```');
      for (const l of logTail.slice(-LIMITS.logLines)) lines.push(clip(scrub(l), 400));
      lines.push('```');
    }
  } else lines.push(`(Game details left out by the player. Version ${VERSION}.)`);
  const body = lines.join('\n').slice(0, LIMITS.report);
  return { title, body, text: `${title}\n\n${body}\n` };
}

/** The issue page on GitHub, filled in, or null when no repository is set or the names look wrong. */
export function githubIssueUrl(report, gh = FEEDBACK.github) {
  if (!gh || !/^[A-Za-z0-9-]{1,39}$/.test(gh.owner || '') || !/^[\w.-]{1,100}$/.test(gh.repo || '')) return null;
  const base = `https://github.com/${gh.owner}/${gh.repo}/issues/new`;
  const enc = (s) => encodeURIComponent(s);
  const label = report.title.startsWith('[Bug]') ? 'bug' : report.title.startsWith('[Idea]') ? 'idea' : 'feedback';
  let body = report.body;
  // GitHub (and browsers) turn away very long addresses: drop the desktop log first, then cut the body.
  const make = (b) => `${base}?template=${enc(ISSUE_TEMPLATE)}&title=${enc(report.title)}&labels=${enc(`beta,${label}`)}&body=${enc(b)}`;
  if (make(body).length > LIMITS.url) body = body.replace(/\n### Desktop log[\s\S]*?```\n[\s\S]*?```/, '\n(The desktop log is in the saved or copied report.)');
  while (make(body).length > LIMITS.url && body.length > 200) body = body.slice(0, Math.floor(body.length * 0.85)) + '\n…(cut to fit; the full report is in the saved or copied text)';
  return make(body);
}

/** An https page set as FEEDBACK.link, or null. */
export function feedbackLink(link = FEEDBACK.link) {
  try { const u = new URL(String(link)); return u.protocol === 'https:' ? u.href : null; } catch (e) { return null; }
}

/** A file name for a saved report: tidewright-report-20261214-193000.txt (local time). */
export function reportFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `tidewright-report-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}
