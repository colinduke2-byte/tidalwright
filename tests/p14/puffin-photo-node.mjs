// Node check: a photograph at Puffin Stack carries its own name, not the Skerries' (Phase 14 leftovers).
// Run from the repo root: node --import ./tests/zone/on-index.mjs tests/p14/puffin-photo-node.mjs
const PC = await import('../../photocam.js');
const north = (await import('../../regions/north/region.js')).default;
let bad = 0; const ck = (ok, m) => { console.log(ok ? 'PASS' : 'FAIL', m); if (!ok) { bad++; process.exitCode = 1; } };
const P = PC.regionPlaces(north), stack = P.find((q) => q.name === 'Puffin Stack'), isle = P.find((q) => q.name === 'The Skerries');
ck(!!stack && !!isle, 'north has both places');
ck(stack.sight === true && stack.ground > 0 && !isle.sight, 'the stack is a sight with a shore of its own');
const sc = (t) => ({ total: t });
ck(PC.prefersSight(stack, sc(70), isle, sc(75)) === true, 'a stack picture nearly as good as the Skerries one is the stack');
ck(PC.prefersSight(stack, sc(40), isle, sc(75)) === false, 'a much worse stack picture is not');
ck(PC.prefersSight(isle, sc(90), stack, sc(10)) === false, 'an island never takes over from a sight');
ck(Math.hypot(stack.x - isle.x, stack.z - isle.z) <= isle.r + (isle.ground || 0), 'the stack lies inside the Skerries');
process.exit(bad ? 1 : 0);
