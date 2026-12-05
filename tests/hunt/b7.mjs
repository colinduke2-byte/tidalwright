import { pre as p0 } from './b3.mjs';
export const pre = p0;
export const scenes = [
 { name: 'dockhit', js: `own(0); sea('calm', 11, 2); const D = world.dock; const gs = []; for (let z = D.zend - 6; z <= D.zroot + 2; z += 3) gs.push([Math.round(z), +world.groundAt(D.x, z).toFixed(2), +world.groundAt(D.x + 1.2, z).toFixed(2)]);
   boat.position.set(D.x + 1.5, 0, D.zend - 14); boat.heading = 0; boat.speed = 4; boat.anchorState; const tr = []; for (let i = 0; i < 12; i++) { advance(1); tr.push([+boat.position.z.toFixed(1), +boat.speed.toFixed(2)]); } look(-10, 5, 8, 0, 1, 14, 50); return { D, gs, tr, ob: world.obstacles.filter(o => Math.abs(o.x - D.x) < 4 && o.z < D.zroot && o.z > D.zend).length }; ` },
 { name: 'row', js: `own(0); sea('calm', 11, 2); boat.reef = 3; boat.speed = 0; const r = __tw.rowing.toggle(__tw.clock.t); __tw.keys.add('KeyW'); advance(10); const o = { r, out: __tw.rowing.out, kn: boat.speed * 1.944 }; look(-8, 4, -9, 0, 1.2, 0, 50); return o;` },
 { name: 'weigh-trace', js: `own(0); weather.force('breezy'); player.setMode('helm'); shallow(9); boat.heading = 1; boat.speed = 0; advance(2); boat.setAnchor(true); advance(25); const p0 = boat.position.clone(); boat.setAnchor(false); const tr = []; for (let i = 0; i < 14; i++) { advance(0.5); tr.push([+boat.speed.toFixed(2), +boat.position.distanceTo(p0).toFixed(1), boat.anchorState, +boat.anchorPoint.scope.toFixed(1)]); } return tr;` },
];
