const mk=(x,yaw,grip)=>{ const r=V.add({palette:'islander'},x,0,yaw); r.R.sh.rotation.set(-1.2,0,-0.2); r.R.el.rotation.x=-0.6; r.L.sh.rotation.set(-1.2,0,0.2); r.L.el.rotation.x=-0.6; r.setGrip('R',grip); r.setGrip('L',grip);
 const m=new V.THREE.Mesh(new V.THREE.CylinderGeometry(0.022,0.022,1.2,8).rotateX(Math.PI/2), new V.THREE.MeshToonMaterial({color:'#c99a62'})); if(grip) r.hand.add(m); return r; };
mk(-0.75,0.9,0); mk(-0.25,-0.9,0); mk(0.25,0.9,1); mk(0.75,-0.9,1);
V.cam(0,1.35,2.3, 0,1.12,0.2);
