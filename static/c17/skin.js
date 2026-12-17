import {fitBspline} from './bspline.js';

// Buscar discos suaves entre las caras planas aisladas. No incluir planos
// de varias caras, agujeros, bandas periódicas ni aristas de pliegue.
export function recoverSkin(mesh,seg){
  const {nt,N,adj}=mesh,{prims,reg}=seg;
  const count=new Uint32Array(prims.length),seen=new Uint8Array(nt);
  for(const r of reg)count[r]++;
  const eligible=t=>count[reg[t]]===1 && prims[reg[t]].S.type==='plane';
  const limit=Math.cos(15*Math.PI/180);
  const cosine=(t,u)=>N[t*3]*N[u*3]+N[t*3+1]*N[u*3+1]+N[t*3+2]*N[u*3+2];
  let recovered=0;
  for(let seed=0;seed<nt;seed++){
    if(seen[seed]||!eligible(seed))continue;
    const zone=[seed];
    seen[seed]=1;
    let minCos=1;
    for(let i=0;i<zone.length;i++){
      const t=zone[i];
      for(let h=3*t;h<3*t+3;h++){
        const u=Math.floor(adj[h]/3);
        if(u<0 || !eligible(u))continue;
        const c=cosine(t,u);
        if(c<limit)continue;
        minCos=Math.min(c,minCos);
        if(!seen[u]){zone.push(u);seen[u]=1}
      }
    }
    if(zone.length<16||zone.length>4096||minCos>.9999999)continue;
    const members=new Set(zone);
    let crease=false;
    for(const t of zone)for(let h=3*t;h<3*t+3;h++){
      const u=Math.floor(adj[h]/3);
      if(members.has(u)&&cosine(t,u)<limit)crease=true;
    }
    if(crease)continue;
    const tol=Math.min(.035,seg.tol);
    const fit=fitBspline(mesh,zone,tol,{accept:tol});
    if(!fit || !(fit.res<=tol))continue;
    const {S,sign,res,alt}=fit;
    const id=prims.push({S,sign,res,alt,bspline:true,from:['plane']})-1;
    for(const t of zone)reg[t]=id;
    recovered+=zone.length;
  }
  return recovered;
}
