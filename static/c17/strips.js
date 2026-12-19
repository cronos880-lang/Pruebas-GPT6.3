import {dot,cross,sub,unit,norm} from './fit.js';

// Una tira de parches bilineales comparte una fila de polos en cada
// unión. Mantener todos los polos y aristas exteriores, sin promediar.
export function joinStrips(brep){
  const {edges,vertices,faces}=brep,owner=new Map(),quads=new Map();
  const id=r=>edges[r.edge][r.forward?'v0':'v1'];
  const point=r=>vertices[id(r)];
  faces.forEach((f,i)=>{
    const l=f.loops[0],s=f.S;
    if(f.loops.length!==1||l.length!==4||s.type!=='bspline'||s.degree!==1||
      s.nu!==2||s.nv!==2||f.sign!==1||l.some(r=>edges[r.edge].curve.type!=='line'))return;
    if([0,3,1,2].some((k,j)=>point(l[k]).some((v,h)=>v!==s.ctrl[3*j+h])))return;
    quads.set(i,l);
    for(const r of l){
      if(!owner.has(r.edge))owner.set(r.edge,[]);
      owner.get(r.edge).push(i);
    }
  });
  const result=faces.slice(),removed=new Set(),used=new Set();
  const options=[];
  for(const [seed,l] of quads)for(let k=0;k<4;k++){
    const seen=new Set(),rows=[],knots=[0];
    let i=seed,j=k,last;
    while(rows.length<32){
      const loop=quads.get(i),[left,u,right,v]=[0,1,2,3].map(h=>loop[(j+h)%4]);
      const p=point(u),q=point(left),x=point(right),y=point(v);
      if(seen.has(id(right))||seen.has(id(v)))break;
      const du=sub(x,p),dv=sub(y,q),axis=sub(q,p),end=sub(y,x);
      if(Math.min(norm(du),norm(dv),norm(axis),norm(end))<1e-6)break;
      if(last){
        if(left.forward===last.right.forward||id(left)!==id(last.v)||id(u)!==id(last.right))break;
        const aligned=(m,n)=>dot(unit(m),unit(n));
        if(aligned(last.du,du)<.65||aligned(last.dv,dv)<.65||
           aligned(cross(last.du,axis),cross(du,axis))<.96||
           aligned(cross(last.dv,axis),cross(dv,axis))<.96)break;
      }else{
        seen.add(id(left));seen.add(id(u));
      }
      seen.add(id(right));seen.add(id(v));
      rows.push({i,left,u,right,v});knots.push(knots.at(-1)+(norm(du)+norm(dv))/2);
      last={right,v,du,dv};
      const pair=owner.get(right.edge);
      if(pair.length!==2)break;
      i=pair.find(x=>x!==i);
      if(i===undefined||faces[i].shell!==faces[seed].shell)break;
      j=quads.get(i).findIndex(r=>r.edge===right.edge);
    }
    if(rows.length>=2)options.push({rows,knots});
  }
  options.sort((a,b)=>b.rows.length-a.rows.length);
  for(const {rows,knots} of options){
    if(rows.some(r=>used.has(r.i)))continue;
    const {i,left}=rows[0],end=rows.at(-1),nu=knots.length;
    const loop=[...rows.map(r=>r.u),end.right,...rows.map(r=>r.v).reverse(),left];
    const ctrl=rows.flatMap(r=>[...point(r.u),...point(r.left)]);
    ctrl.push(...point(end.right),...point(end.v));
    const S={type:'bspline',degree:1,nu,nv:2,ku:knots,kv:[0,1],
      mu:knots.map((_,j)=>j===0||j===nu-1?2:1),mv:[2,2],ctrl};
    result[i]={...faces[i],loops:[loop],S};
    for(const r of rows){
      used.add(r.i);
      if(r.i!==i){removed.add(r.i);result[r.i]={...faces[r.i],loops:[]}}
    }
  }
  return removed.size?{...brep,faces:result,strips:removed.size,
    shells:brep.shells.map(s=>({...s,faces:s.faces.filter(i=>!removed.has(i))}))}:null;
}
