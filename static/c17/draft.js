import {dot,sub,mul,add,norm,cross} from './fit.js';

// Una B-spline muy alargada puede plegarse al triangularse. Si dos arcos
// paralelos delimitan una pared de desmoldeo, comprobar la hipótesis de
// un cono en todos los vértices de la región y en el contorno final.
export function recoverDraft(brep,mesh,seg){
  const candidates=new Map();
  for(const f of brep.faces){
    if(f.S.type!=='bspline'||f.S.degree===1||f.loops.length!==1||
       seg.prims[f.region]?.S!==f.S)continue;
    const refs=f.loops[0],edges=refs.map(r=>brep.edges[r.edge]);
    const arcs=edges.map(e=>e.curve).filter(c=>c.type==='circle'&&c.sweep>0)
      .sort((a,b)=>b.r*b.sweep-a.r*a.sweep);
    if(arcs.length<2)continue;
    const [u,w]=arcs;
    if(Math.abs(dot(u.a,w.a))<.99999||u.r<10||u.sweep>Math.PI)continue;
    const a=u.a,p=u.c;
    const radius=x=>{const d=sub(x,p);return norm(sub(d,mul(a,dot(d,a))))};
    const q=add(w.c,mul(w.x,w.r)),h=dot(sub(q,p),a);
    if(Math.abs(h)<.1||u.r*u.sweep<10*Math.abs(h))continue;
    const k=(radius(q)-u.r)/h;
    if(!(Math.abs(k)>.001&&Math.abs(k)<.2))continue;
    const v=refs.map((r,j)=>brep.vertices[edges[j][r.forward?'v0':'v1']]);
    const n=v.reduce((r,x,i)=>add(r,cross(sub(x,v[0]),sub(v[(i+1)%v.length],v[0]))),[0,0,0]);
    if(Math.abs(dot(n,u.x))<.35*norm(n)||norm(n)<1e-6)continue;
    let lo=0,hi=0,count=0;
    function sample(x){
      const err=radius(x)-u.r-k*dot(sub(x,p),a);
      lo=Math.min(lo,err);hi=Math.max(hi,err);
    }
    v.forEach(sample);
    candidates.set(f.region,{
      check(x){sample(x);count++},
      replace(){
        if(count<30||!(hi-lo<=.1))return f;
        const apex=sub(p,mul(a,(u.r+(hi+lo)/2)/k));
        return {...f,sign:Math.sign(dot(n,u.x)),S:{type:'cone',apex,
          a:mul(a,Math.sign(k)),alpha:Math.atan(Math.abs(k))}};
      }
    });
  }
  if(!candidates.size)return brep;
  for(let t=0;t<mesh.nt;t++){
    const c=candidates.get(seg.reg[t]);
    if(c)for(let k=0;k<3;k++){
      const i=3*mesh.T[3*t+k];
      c.check(mesh.V.subarray(i,i+3));
    }
  }
  return {...brep,faces:brep.faces.map(f=>candidates.get(f.region)?.replace()??f)};
}
