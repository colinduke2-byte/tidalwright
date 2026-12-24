// node --import ./tests/zone/on-index.mjs tests/charlook/body-node.mjs
// The character wave's body (charbody): proportions, builds and height, the new clothes, hair styles and hands, the third
// level of detail, and that the rig contract and old look codes still hold. Node only, no browser.
const CH = await import('../../character.js');
const LK = await import('../../looks-char.js');
const THREE = await import('three');

let n = 0; const fails = [];
const ok = (name, cond, info = '') => { n++; if (cond) console.log('ok  ', name); else { fails.push(name); console.log('FAIL', name, typeof info === 'string' ? info : JSON.stringify(info)); } };

// ---- the rig contract: the first 38 bones keep their names and places in the skeleton; the new ones come after them
{
  const OLD = ['pelvis', 'chest', 'neck', 'head', 'eyes', 'brows', 'hat', 'hat-pivot', 'hat-ribbon', 'mask', 'pony-1', 'pony-2', 'hair', 'scarf', 'creel',
    'shoulder', 'elbow', 'hand', 'fingers-1', 'fingers-2', 'thumb', 'shoulder', 'elbow', 'hand', 'fingers-1', 'fingers-2', 'thumb',
    'hip', 'knee', 'foot', 'fin', 'hip', 'knee', 'foot', 'fin', 'iris', 'lids', 'mouth'];
  const r = CH.buildCharacter({});
  const names = r.bones.map((b) => b.name);
  ok('the first 38 bones are the old ones, in the old order', OLD.every((nm, i) => names[i] === nm), names.slice(0, 38));
  ok('new bones only after them', ['index-1', 'index-2', 'pony-3', 'skirt-l', 'skirt-r', 'sash', 'apron'].every((nm) => names.indexOf(nm) >= 38), names.slice(38));
  r.root.updateMatrixWorld(true);
  const y = (b) => b.getWorldPosition(new THREE.Vector3()).y;
  ok('the skeleton keeps its lengths (pelvis 0.86, head bone 1.49)', Math.abs(y(r.pelvis) - 0.86) < 1e-6 && Math.abs(y(r.head) - 1.49) < 1e-6);
  ok('the hands keep their bones at the wrist', Math.abs(y(r.R.hand) - (0.86 + 0.2 + 0.27 - 0.27 - 0.25)) < 1e-6);
  // the top of the head (the highest vertex of a hatless, short-haired figure) stays near 1.8 m
  const g = CH.buildCharacter({ hat: false, hair: 'crop', palette: { skin: '#f0b888' } }).geometries[0], p = g.attributes.position, cl = g.attributes.color, sk = new THREE.Color('#f0b888'); let top = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(cl.getX(i) - sk.r) + Math.abs(cl.getY(i) - sk.g) + Math.abs(cl.getZ(i) - sk.b) < 0.004) top = Math.max(top, p.getY(i));
  ok('the top of the skull is 1.77 to 1.83 m', top > 1.77 && top < 1.83, top);
  // proportions: the head is bigger than before (the old figure was 6.2 heads)
  let chin = 9; for (let i = 0; i < p.count; i++) if (r.bones[g.attributes.skinIndex.getX(i)] === r.head && Math.abs(p.getX(i)) < 0.02 && p.getZ(i) > 0.05) chin = Math.min(chin, p.getY(i));
  const heads = top / (top - chin);
  ok('the figure is 5.2 to 6 heads tall (it was 6.2)', heads > 5.2 && heads < 6, heads.toFixed(2));
}

// ---- builds and height
{
  const width = (o) => { const g = CH.buildCharacter({ hat: false, ...o }).geometries[0], p = g.attributes.position; let w = 0, d = 0;
    for (let i = 0; i < p.count; i++) { const yy = p.getY(i); if (yy > 1.0 && yy < 1.38) { w = Math.max(w, Math.abs(p.getX(i))); d = Math.max(d, p.getZ(i)); } } return { w, d }; };
  const sl = width({ build: 'slight' }), av = width({ build: 'average' }), st = width({ build: 'stout' }), br = width({ build: 'broad' });
  ok('builds change the silhouette: slight < average < broad across the chest', sl.w < av.w && av.w < br.w, { sl, av, br });
  ok('the stout build has a belly', st.d > av.d + 0.04, { st: st.d, av: av.d });
  ok('every build is in the maker\'s table', Object.keys(CH.BUILDS).every((b) => LK.LOOK_TABLE.builds.some((x) => x[0] === b)));
  const r = CH.buildCharacter({ height: 1.06 });
  ok('height scales the figure', Math.abs(r.root.scale.y - 1.06) < 1e-9 && r.height === 1.06);
  r.root.scale.setScalar(0.62 * 1.06);       // a caller's own scale on top (a child in town)
  r.restyle({ height: 0.93 }); ok('a restyle to another height keeps the caller\'s scale on top', Math.abs(r.root.scale.y - 0.62 * 0.93) < 1e-9, r.root.scale.y);
  ok('an odd height falls back to 1', CH.buildCharacter({ height: 'tall' }).height === 1 && CH.buildCharacter({ height: 3 }).height === 1);
}

// ---- look codes: c1 still reads, c2 carries the height, average height is still sent as c1
{
  const d = LK.defaultLook(), c1 = LK.encodeLook(d);
  ok('an average look is still a c1 code', c1.startsWith('c1') && LK.isLookCode(c1) && LK.decodeLook(c1).height === 'average');
  const tall = { ...d, height: 'tall', build: 'stout', hair: 'plait' }, c2 = LK.encodeLook(tall), back = LK.decodeLook(c2);
  ok('a tall look goes as c2 and comes back whole', c2.startsWith('c2') && LK.isLookCode(c2) && JSON.stringify(back) === JSON.stringify(LK.cleanLook(tall)), c2);
  ok('lookOpts carries the height', LK.lookOpts(tall).height === 1.06);
  for (const bad of ['c2' + '0'.repeat(23), 'c2' + '!'.repeat(24), 'c3' + '0'.repeat(24)]) ok('a broken code is no look: ' + bad.slice(0, 6), LK.decodeLook(bad) === null && !LK.isLookCode(bad));
}

// ---- every option builds within the budgets, near, far and crowd; the crowd model is under 1,200 triangles
{
  const BUD = { near: 8500, far: 3800, crowd: 1200 };
  let mx = [0, 0, 0], worst = '';
  const tops = ['camp', 'jersey', 'vest', 'jacket', 'coat', 'oilskin', 'smock', 'waistcoat'], legs = ['shorts', 'trousers', 'slops'], feet = ['sandal', 'boot', 'bare', 'shoe', 'moc'];
  for (const [i, h] of CH.HAIR_STYLES.entries()) for (const t of tops) {
    const o = { hair: h, top: t, legs: legs[i % 3], feet: feet[i % 5], build: Object.keys(CH.BUILDS)[i % 5], hat: [true, false, 'cap', 'watch', 'souwester', 'bandana'][i % 6],
      face: { beard: ['none', 'full', 'stubble'][i % 3], freckles: true, lashes: true }, sash: i % 2 ? '#8a3a2a' : false, apron: i % 3 === 0, pipe: i % 2 === 0, specs: i % 4 === 1, fade: ['#cccccc', 0.5], patch: 'elbows', knees: true, salt: 0.5 };
    const s = CH.buildCharacter(o).stats;
    if (s.triangles > mx[0]) worst = JSON.stringify(o);
    mx = [Math.max(mx[0], s.triangles), Math.max(mx[1], s.trianglesFar), Math.max(mx[2], s.trianglesCrowd)];
  }
  ok(`every style and top within ${BUD.near} near`, mx[0] <= BUD.near, { max: mx[0], worst });
  ok(`and within ${BUD.far} far`, mx[1] <= BUD.far, mx[1]);
  ok(`and within ${BUD.crowd} in the crowd model`, mx[2] <= BUD.crowd, mx[2]);
  console.log(`budgets: at most ${mx[0]} near, ${mx[1]} far, ${mx[2]} crowd`);
  ok('every hair style is in the maker\'s table', CH.HAIR_STYLES.every((h) => LK.LOOK_TABLE.hairStyles.some((x) => x[0] === h)));
}

// ---- shorts and trousers are one garment: each leg keeps to its own side of the middle, the bare leg stays well inside the
// cloth above the hem, and cloth that meets at the middle does so on the pelvis alone (or the fork would tear in a stride)
{
  const near = (c, h) => Math.abs(c[0] - h.r) + Math.abs(c[1] - h.g) + Math.abs(c[2] - h.b) < 0.12, SK = new THREE.Color('#f0b888'), bad = [];
  for (const legs of ['shorts', 'trousers', 'slops']) for (const roll of [true, false]) for (const build of Object.keys(CH.BUILDS)) for (const lod of [0, 1]) {
    const r = CH.buildCharacter({ legs, roll, build, feet: 'bare', kit: false, hat: false, palette: { skin: '#f0b888', shorts: '#2040c0' } }), g = r.geometries[lod], p = g.attributes.position, c = g.attributes.color, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const limb = CH.BUILDS[build].limb; let cross = 0, poke = 0, tear = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), b = r.bones[si.getX(i)].name, side = r.bones[si.getY(i)].name, w = sw.getY(i), hip = b === 'hip' || (b === 'pelvis' && side === 'hip');
      if ((b === 'hip' || b === 'knee') && y < 0.7 && y > 0.28) { const s = Math.sign(r.bones[si.getX(i)].getWorldPosition(new THREE.Vector3()).x); if (x * s < 0.0005) cross++; if (y > 0.54 && near([c.getX(i), c.getY(i), c.getZ(i)], SK) && Math.abs(Math.abs(x) - 0.095) > 0.056 * limb) poke++; }
      if (hip && Math.abs(x) < 1e-5 && w > 0) tear++;
    }
    if (cross || poke || tear) bad.push([legs, roll, build, lod, cross, poke, tear]);
  }
  ok('shorts and trousers: legs apart, no skin through, whole at the fork', !bad.length, bad.slice(0, 6));
}

// ---- the wardrobe: each coat is its own cut, and the item text's wear is painted
{
  const tri = (id) => CH.buildCharacter(LK.lookOpts({ ...LK.defaultLook(), top: id })).stats.triangles;
  const t = ['oilskin', 'wooljacket', 'smock', 'bluecoat'].map(tri);
  ok('the four coats are four different meshes', new Set(t).size === 4, t);
  ok('the pilot\'s coat, the oilskin and the smock have their own shapes', LK.ITEM.bluecoat.look.top === 'coat' && LK.ITEM.oilskin.look.top === 'oilskin' && LK.ITEM.smock.look.top === 'smock');
  const shoulders = (o) => { const g = CH.buildCharacter({ hat: false, scarf: false, top: 'camp', tuck: true, palette: { shirt: '#3f6f9a' }, ...o }).geometries[0], p = g.attributes.position, c = g.attributes.color; let s = 0, k = 0;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.34 && p.getY(i) < 1.4 && Math.abs(p.getX(i)) > 0.12 && c.getZ(i) > c.getX(i)) { s += c.getX(i) + c.getY(i) + c.getZ(i); k++; } return s / Math.max(1, k); };
  ok('a faded shirt is paler at the shoulders', shoulders({ fade: ['#e0e8ee', 0.7] }) > shoulders({}) + 0.1, [shoulders({}), shoulders({ fade: ['#e0e8ee', 0.7] })]);
  ok('the vest is buttoned', CH.buildCharacter({ top: 'vest' }).stats.triangles > CH.buildCharacter({ top: 'camp', collar: false }).stats.triangles - 400);
}

// ---- hands: four poses; setGrip still drives them
{
  const r = CH.buildCharacter({});
  r.setGrip('R', 1); const closed = r.R.i1.rotation.z;
  r.setHandPose('R', 'point'); ok('point: the index finger is out while the rest close', Math.abs(r.R.i1.rotation.z) < 0.1 && Math.abs(r.R.f1.rotation.z) > 1, [r.R.i1.rotation.z, r.R.f1.rotation.z]);
  r.setGrip('R', 0.3); ok('point holds while the animator calls setGrip', Math.abs(r.R.i1.rotation.z) < 0.1);
  r.setHandPose('R', 'open'); ok('open: the fingers are straight', Math.abs(r.R.f1.rotation.z) < 0.1 && Math.abs(r.R.i1.rotation.z) < 0.1);
  r.setHandPose('R', 'grip'); ok('grip: closed round a shaft, the index with them', Math.abs(r.R.i1.rotation.z - closed) < 1e-6);
  r.setHandPose('R', 'rest'); r.setGrip('R', 0); ok('rest: back to setGrip', Math.abs(r.R.i1.rotation.z) < 0.4 && Math.abs(r.R.i1.rotation.z) > 0.1);
}

// ---- levels of detail: setLOD(2) is the crowd model; true/false still work
{
  const r = CH.buildCharacter(LK.lookOpts({ ...LK.defaultLook(), dive: 'woolcostume' }));
  r.setLOD(2); ok('setLOD(2) shows the crowd model', r.lod === 2 && r.mesh.geometry.attributes.position.count / 3 === r.stats.trianglesCrowd);
  r.setSuit(true); ok('the costume has a crowd model too', r.mesh.geometry.attributes.position.count / 3 < 1200 && r.suit);
  r.setSuit(false); r.setLOD(true); ok('setLOD(true) is the far model', r.lod === 1); r.setLOD(false); ok('setLOD(false) is the near model', r.lod === 0);
  ok('geometries still lists near, far and the costume pair', r.geometries.length === 4);
  // the camera's distance picks the level, with a margin each way
  const cam = new THREE.PerspectiveCamera(), at = (d) => { cam.position.set(0, 1, d); cam.updateMatrixWorld(true); r.mesh.updateMatrixWorld(true); r.mesh.onBeforeRender({ getRenderTarget: () => null }, null, cam); return r.lod; };
  ok('near, far and crowd by distance', at(10) === 0 && at(40) === 1 && at(80) === 2 && at(60) === 2 && at(50) === 1 && at(24) === 1 && at(20) === 0, [at(10), at(40), at(80), at(60), at(50)]);
  r.setWet(1); ok('the wet look reaches every level', r.wet === 1);
}

// ---- cloth and hair springs run without allocations and stay bounded
{
  const r = CH.buildCharacter({ top: 'coat', sash: true, apron: true, hair: 'long' });
  for (let i = 0; i < 400; i++) { r.LL.hip.rotation.x = Math.sin(i * 0.2) * 0.6; r.RL.hip.rotation.x = -r.LL.hip.rotation.x; r.updateSecondary(1 / 60, { t: i / 60, speed: 3.3, yawRate: Math.sin(i * 0.05) * 2, mode: i > 300 ? 'swim' : 'walk' }); }
  const b = (nm) => r.bones.find((x) => x.name === nm).rotation;
  ok('the coat skirts swing and stay in range', Math.abs(b('skirt-l').x) > 0.02 && Math.abs(b('skirt-l').x) < 1.6, b('skirt-l').x);
  ok('the sash end and the apron move', Math.abs(b('sash').x) > 0.01 && Math.abs(b('apron').x) > 0.01);
  ok('long hair hangs on its three links', Math.abs(b('pony-1').x) > 0.01 && Math.abs(b('pony-3').x) > 0.01);
}

console.log(`${n - fails.length} of ${n} passed`);
console.log(fails.length ? `FAILED ${fails.length}` : 'ALL PASS');
process.exit(fails.length ? 1 : 0);
