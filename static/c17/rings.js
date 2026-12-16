// Recupera una banda circular solo si la apoyan dos caras anulares y dos
// superficies cilíndricas coaxiales. No suaviza polígonos aislados.
import {dot, sub, norm, cross, dist, cylinderWithAxis} from './fit.js';

export function recoverRings(mesh, seg) {
  const {reg, prims, tol} = seg, {T,V,adj,nt} = mesh;
  if (prims.length < 20) return 0;
  const point = v => [V[3*v], V[3*v+1], V[3*v+2]];
  const tris = prims.map(()=>[]), nb = prims.map(()=>new Set());
  for (let t=0;t<nt;t++) {
    const i=reg[t];
    tris[i].push(t);
    for(let k=0;k<3;k++) {
      const h=adj[3*t+k];
      if(h<0)return 0;
      const j=reg[Math.floor(h/3)];
      if(i!==j)nb[i].add(j);
    }
  }
  const surface=i=>prims[i].S;
  const plane=i=>surface(i).type==='plane' && !prims[i].facet;
  const cylinder=i=>surface(i).type==='cylinder';
  const caps=[];
  for(let i=0;i<prims.length;i++) {
    if(!plane(i)||nb[i].size<17)continue;
    const around=[...nb[i]], walls=around.filter(plane), axes=around.filter(cylinder);
    if(axes.length!==1 || walls.length!==around.length-1)continue;
    const P=surface(i), C=surface(axes[0]);
    if(Math.abs(dot(P.n,C.a))<1-1e-8)continue;
    caps.push({i,P,C,walls});
  }
  let count=0;
  const used=new Set();
  for(const {i,P,C,walls} of caps) {
    if(used.has(i))continue;
    const other=caps.find(q=>q.i!==i && !used.has(q.i) && q.walls.length===walls.length && walls.every(r=>nb[q.i].has(r)));
    if(!other)continue;
    const {i:j,P:Q,C:D}=other, axis=P.n;
    if(dot(axis,Q.n)>-1+1e-8 || Math.abs(P.d+Q.d)<tol*4)continue;
    const delta=sub(D.p,C.p);
    if(norm(cross(delta,axis))>tol/5)continue;
    // Cada panel debe estar entre los mismos dos planos y compartir dos
    // generatrices con otros paneles. Ignorar puntos intermedios de cuerda.
    const group=new Set(walls), corners=new Set(), links=new Map();
    for(const r of walls) {
      if(nb[r].size!==4 || !nb[r].has(i) || !nb[r].has(j) ||
         Math.abs(dot(surface(r).n,axis))>.005)break;
      const side=[...nb[r]].filter(s=>group.has(s));
      if(side.length!==2)break;
      links.set(r,side);
      for(const t of tris[r])for(let k=0;k<3;k++){
        const h=3*t+k, a=adj[h];
        if(reg[Math.floor(a/3)]!==r && group.has(reg[Math.floor(a/3)])){
          corners.add(T[h]); corners.add(T[a]);
        }
      }
    }
    if(!walls.some(r=>tris[r].length>2))continue; // Sin cortes adicionales puede ser un polígono intencionado.
    if(links.size!==walls.length || corners.size!==2*walls.length)continue;
    const connected=new Set([walls[0]]);
    for(const r of connected)for(const s of links.get(r))connected.add(s);
    if(connected.size!==walls.length)continue;
    const pts=[...corners].map(point);
    const radii=pts.map(p=>norm(cross(sub(p,C.p),axis))).sort((a,b)=>a-b);
    const radius=radii[Math.floor(radii.length/2)];
    const limit=Math.min(.002,tol/5,radius*.001);
    if(!(radius>5*tol) || radii.some(r=>Math.abs(radius-r)>limit))continue;
    const S={type:'cylinder',p:C.p,a:axis,r:radius};
    const sgn=Math.sign(radius-C.r);
    if(sgn*(radius-D.r)<4*tol || sgn*(radius-C.r)<4*tol)continue;
    const step=2*Math.PI/walls.length;
    const valid=walls.every(r=>{
      const side=links.get(r);
      if(side.some(q=>Math.abs(Math.acos(Math.min(1,dot(surface(q).n,surface(r).n)))-step)>.02))return false;
      for(const t of tris[r]){
        const v=point(T[3*t]), n=mesh.N.subarray(3*t,3*t+3);
        if(sgn*dot(n,sub(v,C.p))<.96*radius)return false;
        for(let k=0;k<3;k++){
          const p=point(T[3*t+k]);
          if(Math.min(Math.abs(dist(P,p)),Math.abs(dist(Q,p)))>limit ||
            Math.abs(dist(S,p))>Math.min(.04,radius*(1-Math.cos(step/2))+limit))return false;
        }
      }
      return true;
    });
    if(!valid)continue;
    const id=prims.length;
    prims.push({S,sign:sgn,res:Math.max(radius-radii[0],radii.at(-1)-radius),recovered:true});
    for(const r of walls)for(const t of tris[r])reg[t]=id;
    used.add(i);used.add(j);count++;
  }
  if(count) refineSplitRims(prims,tris,nb,point,T,tol);
  return count;
}

// Las intersecciones de una ranura con las cuerdas del STL no son
// muestras de la circunferencia. Ajustar sus dos labios conjuntamente.
function refineSplitRims(prims,tris,nb,point,T,tol) {
  const rims=[];
  for(let i=0;i<tris.length;i++){
    const {S,sign}=prims[i];
    if(S.type!=='cylinder'||sign!==1||nb[i].size!==4)continue;
    const around=[...nb[i]].map(j=>prims[j].S);
    if(!around.every(p=>p.type==='plane'))continue;
    const cuts=around.filter(p=>Math.abs(dot(p.n,S.a))<1e-8);
    const caps=around.filter(p=>Math.abs(dot(p.n,S.a))>1-1e-8);
    if(cuts.length!==2||caps.length!==2||dot(cuts[0].n,cuts[1].n)<1-1e-8||
       Math.abs(cuts[0].d-cuts[1].d)>1e-5)continue;
    const vs=new Set();
    for(const t of tris[i])for(let k=0;k<3;k++)vs.add(T[3*t+k]);
    const pts=[...vs].map(point);
    const free=pts.filter(p=>Math.abs(dist(cuts[0],p))>tol);
    if(free.length<12 || pts.length-free.length!==4)continue;
    rims.push({i,S,cut:cuts[0],caps,pts,free});
  }
  for(const [k,a] of rims.entries())for(const b of rims.slice(k+1)){
    if(dot(a.cut.n,b.cut.n)>-1+1e-8 || Math.abs(dot(a.S.a,b.S.a))<1-1e-8 ||
       Math.abs(a.S.r-b.S.r)>tol || norm(cross(sub(a.S.p,b.S.p),a.S.a))>tol)continue;
    if(!a.caps.every(p=>b.caps.some(q=>dot(p.n,q.n)>1-1e-8 && Math.abs(p.d-q.d)<1e-5)))continue;
    const samples=a.free.concat(b.free), fit=cylinderWithAxis(samples,a.S.a);
    if(!fit || !(fit.r>0) || Math.abs(dist(a.cut,fit.p))>.8*fit.r ||
       Math.abs(dist(b.cut,fit.p))>.8*fit.r || dist(a.cut,fit.p)<tol || dist(b.cut,fit.p)<tol)continue;
    if(![a,b].every(r=>Math.abs(r.S.r-fit.r)<=tol && norm(cross(sub(fit.p,r.S.p),fit.a))<=tol &&
       r.pts.every(p=>Math.abs(dist(fit,p))<3*tol) &&
       r.free.every(p=>Math.abs(dist(fit,p))<.1*tol) &&
       r.free.reduce((sum,p)=>sum+dist(fit,p)**2,0)<.5*r.free.reduce((sum,p)=>sum+dist(r.S,p)**2,0)))continue;
    for(const r of [a,b])prims[r.i]={...prims[r.i],S:{...fit,a:r.S.a},res:Math.max(...r.pts.map(p=>Math.abs(dist(fit,p))))};
  }
}
