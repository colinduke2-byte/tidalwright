const tw = window.__tw, p = tw.player, out = [];
const snap = (label) => out.push([label, p.mode, p.position.toArray().map(v=>+v.toFixed(2)), JSON.stringify(p.near), +tw.boat.speed.toFixed(2)]);
tw.advance(0.5); snap('start');
tw.pressed.add('KeyE'); tw.advance(1.0); snap('after E at dock');
tw.keys.add('KeyS'); tw.advance(1.5); tw.keys.delete('KeyS'); snap('walked S');
tw.advance(0.3); snap('settle');
tw.pressed.add('KeyE'); tw.advance(1.0); snap('after E (board)');
// sail away from the dock a bit
tw.boat.position.set(-20, 0, -90); tw.advance(0.5); snap('moved boat');
tw.pressed.add('KeyE'); tw.advance(1.0); snap('after E at sea');
tw.keys.add('KeyC'); tw.advance(1.5); tw.keys.delete('KeyC'); snap('dived');
tw.keys.add('Space'); tw.advance(3); tw.keys.delete('Space'); snap('surfaced');
// swim to boat
for (let i = 0; i < 40 && !p.near.boat; i++) { const dx = tw.boat.position.x - p.position.x, dz = tw.boat.position.z - p.position.z; p.position.x += dx*0.1; p.position.z += dz*0.1; tw.advance(0.25); }
snap('near boat');
tw.pressed.add('KeyE'); tw.advance(1.0); snap('after E (climb aboard)');
return out;
