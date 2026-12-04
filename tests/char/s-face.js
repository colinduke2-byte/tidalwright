const pals=['islander','coral','moss','dusk'];
pals.forEach((p,i)=>{ V.add({palette:p}, (i-1.5)*0.62, 0, (i-1.5)*-0.25); });
V.cam(0,1.6,2.9, 0,1.5,0);
