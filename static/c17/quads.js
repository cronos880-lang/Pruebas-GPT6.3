import {sub,cross,dot,norm,unit} from './fit.js';

// Sustituir la diagonal de dos facetas por una superficie bilineal.
// Las cuatro aristas del contorno se mantienen exactamente rectas.
export function joinTriangles(brep){
  const {vertices,edges,faces,shells}=brep,byEdge=new Map(),options=[];
  const vertex=r=>vertices[edges[r.edge][r.forward?'v0':'v1']];
  function propose(i,j,k){
    if(faces[i].shell!==faces[j].shell)return;
    const turn=f=>{
      const loop=faces[f].loops[0],p=loop.findIndex(r=>r.edge===k);
      return [loop[(p+1)%3],loop[(p+2)%3]];
    };
    const loop=[...turn(i),...turn(j)],v=loop.map(vertex);
    if(loop.some((r,h)=>vertices[edges[r.edge][r.forward?'v1':'v0']]!==v[(h+1)%4]))return;
    const ns=v.map((p,h)=>cross(sub(v[(h+1)%4],p),sub(v[(h+3)%4],p)));
    if(ns.some(n=>norm(n)<1e-8))return;
    const axes=ns.map(unit), min=Math.min(...axes.flatMap(a=>axes.map(b=>dot(a,b))));
    if(min<.18 || dot(axes[1],axes[3])<.90)return;
    const error=Math.abs(dot(axes[1],sub(v[3],v[1])));
    const reverse=Math.abs(dot(axes[3],sub(v[1],v[3])));
    if(Math.max(error,reverse)>.20)return;
    const len=norm(sub(v[0],v[2])),other=norm(sub(v[1],v[3]));
    const score=min+Math.min(len,other)/Math.max(len,other);
    options.push({i,j,loop,v,score});
  }
  faces.forEach((f,i)=>{
    if(f.S.type!=='plane'||f.loops.length!==1||f.loops[0].length!==3||
       f.loops[0].some(r=>edges[r.edge].curve.type!=='line'))return;
    for(const {edge} of f.loops[0]){
      if(byEdge.has(edge))propose(i,byEdge.get(edge),edge);
      else byEdge.set(edge,i);
    }
  });
  // Prioridad a los extremos de una banda para no aislar facetas interiores.
  const neighbors=new Map(),pairs=new Map();
  for(const opt of options.sort((a,b)=>b.score-a.score)){
    for(const a of [opt.i,opt.j]){
      if(!neighbors.has(a))neighbors.set(a,[]);
      neighbors.get(a).push(opt);
    }
  }
  function augment(a,seen,depth){
    if(depth>10||seen.has(a))return false;
    seen.add(a);
    for(const opt of neighbors.get(a)){
      const b=opt.i===a?opt.j:opt.i;
      if(seen.has(b))continue;
      const prev=pairs.get(b);
      seen.add(b);
      if(!prev||augment(prev.i===b?prev.j:prev.i,seen,depth+1)){
        pairs.set(a,opt);pairs.set(b,opt);return true;
      }
    }
    return false;
  }
  for(const [a] of [...neighbors].sort((a,b)=>a[1].length-b[1].length)){
    if(!pairs.has(a))augment(a,new Set(),0);
  }
  const result=faces.slice(),removed=new Set(),used=new Set();
  for(const {i,j,loop,v} of new Set(pairs.values())){
    if(used.has(i)||used.has(j))continue;
    const S={type:'bspline',degree:1,nu:2,nv:2,mu:[2,2],mv:[2,2],ku:[0,1],kv:[0,1],
      ctrl:[...v[0],...v[3],...v[1],...v[2]]};
    result[i]={...faces[i],loops:[loop],sign:1,S};
    result[j]={...faces[j],loops:[]};
    removed.add(j);used.add(i);used.add(j);
  }
  if(!removed.size)return null;
  return {...brep,joined:removed.size,faces:result,
    shells:shells.map(s=>({...s,faces:s.faces.filter(i=>!removed.has(i))}))};
}
