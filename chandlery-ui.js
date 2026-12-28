// Tidewright: the one row every table-style shop panel uses (Phase 14, shops review SH-11, SH-15, SH-06): Elowen's chandlery in
// Gullhaven (town.js and the sections home.js, fly.js, birding.js, nightfish.js and damage.js write into it) and the workshop bench's
// supplies (crafting.js). A row is: the name with "You have N" after it and a line about it, the price (dim, with "You need N more"
// when it cannot be paid) and a Buy button that waits for a second press on a big purchase (shop-ui.js). The words are the market's.
import { priceCell, buyButton, fmtCoins } from './shop-ui.js';
import { toolPic, goodPic } from './shop-pics.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const CH_CSS = `
.ch-val{color:#ffd27a;font-weight:600;white-space:nowrap}.ch-val.dim{color:#a9cbe0}.ch-val small{color:#a9cbe0;font-weight:400}
.ch-p{width:2.9em}.twt-body td.ch-p{padding-right:2px;vertical-align:top}.ch-have{color:#9cf0b4;font-weight:400;margin-left:.4em}`;

// the picture for a row, by the start of its key: Elowen's kits, lamps, bucket and lamp oil (a table is all pictures or none)
const PIC = { dk: () => toolPic('kit'), nl: () => toolPic('lamp'), bucket: () => toolPic('bucket'), oil: () => goodPic('lampoil') };
/** One <tr>. o = { pic (html, else by the key), name, text, have (a short phrase, 'You have 3'), owned (true: no price or button, the word 'Yours'), price, unit
 *  ('coins' or 'coins for 8'), money, cls (extra button class), key (unique, for focus and the second press), data ({ act, ...}), label ('Buy'), off (true: not for sale now) }.
 *  ui = { confirm } from the panel (a shop-ui.js createConfirm), or nothing for a plain row. */
export function chandRow(o, ui = {}) {
  const pic = o.pic ?? PIC[String(o.key).split('-')[0]]?.() ?? '';
  const left = `${pic ? `<td class="ch-p">${pic}</td>` : ''}<td><b>${esc(o.name)}</b>${o.have ? ` <small class="ch-have">${esc(o.have)}</small>` : ''}${o.text ? `<br><small>${esc(o.text)}</small>` : ''}</td>`;
  if (o.owned) return `<tr>${left}<td class="n" colspan="2"><small class="ch-have">${esc(o.ownedWord || 'Yours')}</small></td></tr>`;
  const price = priceCell(o.price, o.money, { cls: 'ch-val', unit: o.unit || 'coins' });
  const btn = buyButton({ price: o.price, money: o.money, key: o.key, data: { ...(o.data || {}), price: o.price }, label: o.label || 'Buy', confirm: ui.confirm || null, cls: o.cls || '' });
  return `<tr>${left}<td class="n">${price}</td><td class="n">${o.off ? '' : btn}</td></tr>`;
}
export { fmtCoins };
