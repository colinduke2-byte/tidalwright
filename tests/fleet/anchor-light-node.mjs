// The anchored ship's light (while you row her boat), headless: sky.js gives her lantern a halo and a pool of light in the
// shared lamp slot 5 at night, leaves the slot alone while another module has it, and lets it go by day or when she is gone.
//   node --import ./tests/zone/on-index.mjs tests/fleet/anchor-light-node.mjs
import { register } from 'node:module';
register('../ship/hooks.mjs', import.meta.url);
await import('../flags/canvas-stub.mjs');   // (the halo's texture is drawn on a canvas)
const THREE = await import('three');
const { SHARED } = await import('../../shared.js');
const { createSky } = await import('../../sky.js');
let fails = 0;
const check = (c, msg) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${msg}`); if (!c) fails++; };

let hour = 0;
const scene = new THREE.Scene(), lantern = new THREE.Object3D(); lantern.position.set(3, 1.6, -2); scene.add(lantern);
const boat = { lantern: { anchor: lantern, glass: { color: new THREE.Color() } }, position: new THREE.Vector3(3, 0, -2), speed: 0 };
const renderer = { toneMappingExposure: 1, setClearColor() {}, domElement: {} };
const sky = createSky({ scene, renderer, camera: new THREE.PerspectiveCamera(), sun: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight(), ocean: null, world: null, state: { hour: () => hour }, boat });
const group = scene.getObjectByName('tw-sky'), halos = () => group.children.filter((o) => o.isSprite);
const P5 = SHARED.lampPos.value[5], C5 = SHARED.lampCol.value[5];
const at = new THREE.Vector3(40, 4.2, 25);
const run = (h, k, n = 2) => { hour = h; SHARED.anchorLamp = k == null ? null : { pos: at.clone(), k }; for (let i = 0; i < n; i++) sky.update(1 / 30, new THREE.Vector3()); };

check(halos().length === 1, `the anchored ship's halo is in the scene (${halos().length} halo: the others wait for a look by night)`);
run(12, 0);
check(halos().every((s) => s.material.opacity < 0.01) && P5.w === 0, 'at noon: no halo and slot 5 is free');
run(0, 1);
const own = halos().find((s) => s.position.distanceTo(at) < 1e-6);
check(SHARED.lamp.value > 0.9 && P5.w > 6 && Math.hypot(P5.x - at.x, P5.y - at.y, P5.z - at.z) < 1e-6 && C5.x > 0.5, `at midnight her lantern lights a pool around it (reach ${P5.w}, colour ${C5.x.toFixed(2)})`);
check(own && own.material.opacity > 0.8, `and has a halo of its own (${own && own.material.opacity.toFixed(2)})`);
run(0, 0);
check(P5.w === 0 && C5.x === 0 && own.material.opacity === 0, 'gone when she is (her boat hoisted): the slot is let go, no halo');
run(0, null);
check(P5.w === 0, 'with no anchored ship at all nothing happens');
// slot 5 in use by another module (boatlooks.js's deck lanterns, the shipyard's): she does not take it from them
P5.set(1, 2, 3, 7); C5.set(0.3, 0.2, 0.1); run(0, 1);
check(P5.x === 1 && P5.w === 7 && C5.x === 0.3, 'slot 5 already lit by another module: left alone');
P5.w = 0; C5.set(0, 0, 0); SHARED.lampHold[5] = true; run(0, 1);
check(P5.w === 0, 'slot 5 held (SHARED.lampHold): left alone');
SHARED.lampHold[5] = false; run(0, 1);
check(P5.w > 6, 'free again: she takes it');
run(0, 0);
console.log(fails ? `${fails} FAILED` : 'all anchored-ship light checks pass');
process.exit(fails ? 1 : 0);
