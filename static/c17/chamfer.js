import {add,sub,dot,mul,norm,normalAt} from './fit.js';

// Varias circunferencias permiten ajustar un toro aunque el perfil sea en
// realidad una pared con chaflán. Exigir dos bandas y normales coherentes.
export function recoverChamfers(mesh,seg){
  const {V,T,N,nt}=mesh,{reg,prims}=seg,groups=new Map();
  for(let t=0;t<nt;t++){
    const r=reg[t];
    if(prims[r].S.type!=='torus')continue;
    if(!groups.has(r))groups.set(r,[]);
    groups.get(r).push(t);
  }
  let changed=0;
  for(const [r,ts] of groups){
    if(ts.length<32)continue;
    const {c,a}=prims[r].S,bands=[],levels=new Map();
    for(const t of ts){
      for(let j=0;j<3;j++){
        const i=T[3*t+j];
        if(levels.has(i))continue;
        const d=sub(V.subarray(3*i,3*i+3),c),z=dot(d,a),rho=norm(sub(d,mul(a,z)));
        let b=bands.find(b=>Math.abs(b.z-z)<.002);
        if(!b){b={z,rs:[]};bands.push(b)}
        levels.set(i,b);b.rs.push(rho);
      }
      if(bands.length>32)break;
    }
    if(bands.length<3||bands.length>32||bands.some(b=>b.rs.length<8))continue;
    bands.sort((p,q)=>p.z-q.z);
    for(const b of bands){b.rs.sort((a,b)=>a-b);b.r=b.rs[b.rs.length>>1]}
    if(Math.abs(bands[0].r-bands[1].r)>.003)bands.reverse();
    const [base,middle]=bands,end=bands.at(-1);
    const dr=end.r-middle.r,dz=end.z-middle.z;
    if(Math.abs(base.r-middle.r)>.003||Math.abs(dr)<.05||Math.abs(dz)<.05||
      Math.abs(dr/dz)<.2||Math.abs(dr/dz)>5||Math.abs(base.z-middle.z)<Math.abs(dz))continue;
    if(bands.some(b=>b.rs.some(x=>Math.abs(x-b.r)>.075)))continue;
    // Las subdivisiones adicionales del chaflán deben caer sobre la
    // misma generatriz. Rechazar cualquier arco o escalón intermedio.
    if(bands.length>3 && bands.slice(1).some(b=>b.rs.some(x=>
      Math.abs(x-middle.r-(b.z-middle.z)*dr/dz)>.003)))continue;
    const surfaces=[{type:'cylinder',p:c,a,r:(base.r+middle.r)/2},
      {type:'cone',apex:add(c,mul(a,middle.z-middle.r*dz/dr)),a:mul(a,Math.sign(dr/dz)),alpha:Math.atan(Math.abs(dr/dz))}];
    const parts=[[],[]],signs=[0,0];
    let ok=true;
    for(const t of ts){
      const ids=[T[3*t],T[3*t+1],T[3*t+2]],rings=new Set(ids.map(i=>levels.get(i)));
      if(rings.size<2 || (rings.has(base)&&(rings.size!==2||!rings.has(middle)))){ok=false;break}
      const h=rings.has(base)?0:1;
      const p=V.subarray(3*ids[0],3*ids[0]+3);
      const test=dot(normalAt(surfaces[h],p),N.subarray(3*t,3*t+3));
      if(Math.abs(test)<.95||test*signs[h]<0){ok=false;break}
      signs[h]=Math.sign(test);parts[h].push(t);
    }
    if(!ok||parts.some(p=>p.length<8))continue;
    if(bands.length>3){
      // La unión debe pasar por una arista compartida en la cota del
      // cambio de pendiente. No unir franjas desconectadas.
      const wall=new Set(parts[0]);
      if(!mesh.adj || !parts[1].some(t=>[0,1,2].some(j=>{
        const h=mesh.adj[3*t+j];
        return h>=0 && wall.has(Math.floor(h/3));
      })))continue;
    }
    for(let i=0;i<2;i++){
      const id=i?prims.length:r;
      prims[id]={S:surfaces[i],sign:signs[i],res:Math.max(...bands.flatMap(b=>b.rs.map(x=>Math.abs(x-b.r))))};
      for(const t of parts[i])reg[t]=id;
    }
    changed++;
  }
  return changed;
}
