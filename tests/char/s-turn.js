const pal = window.PAL || 'islander';
for (let i=0;i<8;i++){ V.add({palette:pal}, (i%4-1.5)*1.25, -Math.floor(i/4)*0.0, i*Math.PI/4); V.rigs[i].root.position.y = i<4 ? 2.05 : 0; }
V.ground.visible=false; V.scene.background.set('#b7dced');
V.cam(0,2.0,10.5, 0,2.0,0);
