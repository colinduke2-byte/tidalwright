const tw = window.__tw, out = [];
const btn = (txt) => [...document.querySelectorAll('button')].find(b => b.offsetParent && b.textContent.trim().startsWith(txt));
const S = () => tw.state;
btn('New game')?.click(); document.querySelector('.twk [data-act="done"]')?.click(); tw.advance(0.5);   // Set sail: the sailor maker (char-ui.js) pauses play on a new game
out.push(['after new game paused', S().paused, S().g.money]);
// catch three fish into the bag
for (const [id, name, L, W] of [['snapper','Red snapper',0.6,2.8],['sardine','Sardine',0.2,0.1],['tuna','Bluefin tuna',2.1,120]]) out.push(['catch', id, tw.log.add({ speciesId: id, name, length: L, weight: W, method: 'rod' })]);
// go to the market
const it = S().interactables.find(i => /market/.test(i.label));
tw.player.setMode('walk', { x: it.x + 0.5, z: it.z + 0.5 }); tw.advance(0.3);
tw.pressed.add('KeyE'); tw.advance(0.3);
out.push(['market open', tw.market?.isOpen]);
const sellAll = document.querySelector('[data-act="sell-all"]'); sellAll?.click(); tw.advance(0.1); btn('Confirm')?.click(); tw.advance(0.2);
out.push(['after sell', S().g.money, S().g.bag.length]);
out.push(['buy rod', JSON.stringify(S().buyUpgrade('rod')), S().g.money, S().stat('castRange')]);
document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' })); tw.advance(0.2);
// night and sleep
S().g.time = 21 / 24 * 1200; const bed = S().interactables.find(i => /sleep/.test(i.label));
out.push(['bed enabled at 21:00', bed.enabled ? bed.enabled() : 'n/a']);
bed.use(); for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 200)); if (!S().paused) break; }
out.push(['after sleep', S().clockText(), S().hasSave()]);
const saved = JSON.parse(localStorage.getItem('tidewright.save.v1'));
out.push(['save money/day/upgrades', saved.money, saved.day, JSON.stringify(saved.upgrades)]);
return out;
