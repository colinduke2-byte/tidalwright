// "Restore a backup" on the title screen (menu.js): which backups there are, how each is described, and the restore itself.
// The store (save-store.js) keeps the rolling backups; this only reads them and asks it to restore one.
// A backup's date is the `savedAt` that state.js stamps on every save (the desktop app's files also carry their modified time).
import { BACKUP_KEYS } from './save-store.js';

const KEY_NAMES = { 'tidewright.save.v1': '', 'tidewright.save.creative.v1': 'Creative sandbox, ' };

/** "5 Mar 2026, 14:07" in the player's own locale and time zone, or 'date not kept'. */
export function dateText(at) {
  if (!Number.isFinite(at) || at <= 0) return 'date not kept';
  try { return new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return 'date not kept'; }
}

/** The backups the player can restore, newest first within each save: [{ id, key, slot, at, day, label, usable }].
 *  A backup whose text is not a readable save is listed as damaged and cannot be picked. */
export function listBackups(store, keys = BACKUP_KEYS) {
  const out = [];
  if (!store || typeof store.backupList !== 'function') return out;
  for (const key of keys) {
    let list = []; try { list = store.backupList(key) || []; } catch (e) { list = []; }
    for (const b of list) {
      let day = null, usable = false, at = Number.isFinite(b.at) ? b.at : null;
      try { const g = JSON.parse(b.text); usable = !!g && typeof g === 'object' && !Array.isArray(g); day = usable && Number.isFinite(g.day) ? g.day : null; if (usable && Number.isFinite(g.savedAt) && g.savedAt > 0) at = g.savedAt; } catch (e) { usable = false; }
      const what = !usable ? 'Damaged backup' : day != null ? `Day ${day}` : 'Saved game';
      out.push({ id: `${out.length}`, key, slot: b.slot, at, day, usable, label: `${KEY_NAMES[key] || ''}${what}`, sub: b.slot === 'before-new' ? `Before you started a new game, ${dateText(at)}` : dateText(at) });
    }
  }
  return out;
}

/** Restore one entry from listBackups. The current save becomes the newest backup first (the store does that), then the
 *  backup's text is the save. Returns { ok: true } or { ok: false, error } in plain words. Never restores a damaged backup. */
export function restoreEntry(store, entry) {
  if (!entry || !entry.usable) return { ok: false, error: 'that backup is damaged and cannot be loaded' };
  if (!store || typeof store.restoreBackup !== 'function') return { ok: false, error: 'this storage cannot restore backups' };
  let r; try { r = store.restoreBackup(entry.key, entry.slot); } catch (e) { r = { ok: false, error: e && e.message ? e.message : 'the backup could not be restored' }; }
  return r && r.ok ? { ok: true } : { ok: false, error: (r && r.error) || 'the backup could not be restored' };
}
