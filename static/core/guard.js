import {components,finishMesh} from './mesh.js';
import {demote} from './segment.js';
// La orientación de una envolvente interior depende de la de su cuerpo exterior.
// Solo se invierten grupos completos, conservando el signo relativo de los huecos.
export function orient(mesh) {
  const {comp,count}=components(mesh),{V,T,N,A,min}=mesh;
  const boxes=Array.from({length:count},()=>({lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity],vol:0}));
  for(let t=0;t<mesh.nt;t++){
    const b=boxes[comp[t]];
    for(let i=0;i<3;i++){
      const v=V[T[3*t]*3+i];b.vol+=(v-min[i])*N[t*3+i]*A[t]/3;
      b.lo[i]=Math.min(b.lo[i],v);b.hi[i]=Math.max(b.hi[i],v);
    }
  }
  if(count>4096)throw Error('Demasiados cuerpos. Divide el conjunto para verificar sus cavidades.');
  const roots=boxes.map((b,i)=>{
    let root=i;
    for(let j=0;j<count;j++){
      const o=boxes[j];
      if(Math.abs(o.vol)>Math.abs(boxes[root].vol)&&b.lo.every((v,k)=>v>=o.lo[k]&&b.hi[k]<=o.hi[k]))root=j;
    }
    return root;
  });
  const flip=roots.map(r=>boxes[r].vol<0);
  let checkAssembly=!!mesh.shared;
  for(let i=0;i<count;i++)for(let j=0;j<i;j++){
    const a=boxes[i],b=boxes[j];
    if(a.vol*b.vol>0&&a.lo.every((v,k)=>v<b.hi[k]&&a.hi[k]>b.lo[k]))checkAssembly=true;
  }
  if(flip.some(Boolean)){
    const U=T.slice();
    for(let t=0;t<mesh.nt;t++)if(flip[comp[t]]){const k=3*t;U[k+1]=T[k+2];U[k+2]=T[k+1]}
    const m=finishMesh(V,U,mesh.dropped);
    m.repairs={...mesh.repairs,flipped:flip.filter(Boolean).length};mesh=m;
  }
  mesh.checkAssembly=checkAssembly;
  return {mesh,comp:{comp,count}};
}
// Si hay una esquina marcada entre planos consecutivos de un supuesto cilindro,
// conservar esos planos. Una subdivisión coplanaria no cambia el ángulo diedro.
export function preserveCorners(mesh,seg){
  const guard=new Set(),{N,adj}=mesh,{prims,reg}=seg;
  const limit=Math.cos(26*Math.PI/180);
  for(let h=0;h<adj.length;h++){
    if(adj[h]<h)continue;
    const i=Math.floor(h/3),j=Math.floor(adj[h]/3),r=reg[i];
    if(r!==reg[j]||prims[r].S.type!=='cylinder')continue;
    const d=N[i*3]*N[j*3]+N[i*3+1]*N[j*3+1]+N[i*3+2]*N[j*3+2];
    if(d<limit)guard.add(r);
  }
  if(guard.size){
    const first=prims.length;demote(mesh,seg,guard);
    for(let i=first;i<prims.length;i++){prims[i].facet=false;prims[i].protected=true}
  }
  return guard.size;
}

// Para STL densos de piezas prismáticas, crecer los planos por adyacencia,
// sin pasar por el ajuste no lineal de curvas. Una transición suave cancela la vía rápida.
export function planarRegions(mesh,originTol,minTriangles=5000,angle=28){
  if(mesh.nt<minTriangles)return null;
  const {nt,N,adj,V,T}=mesh;
  const reg=new Int32Array(nt).fill(-1),queue=new Int32Array(nt),prims=[];
  const gate=Math.cos(angle*Math.PI/180);
  for(let t=0;t<nt;t++){
    if(reg[t]>=0)continue;
    if(prims.length>=512)return null;
    const k=3*t,n=[N[k],N[k+1],N[k+2]],v=T[k]*3,d=V[v]*n[0]+V[v+1]*n[1]+V[v+2]*n[2];
    let end=1;queue[0]=t;reg[t]=prims.length;
    for(let i=0;i<end;i++){
      const a=3*queue[i];
      for(let j=0;j<3;j++){
        const f=3*Math.floor(adj[a+j]/3),p=T[a+j]*3;
        if(Math.abs(V[p]*n[0]+V[p+1]*n[1]+V[p+2]*n[2]-d)>1e-5)return null;
        const dot=N[f]*n[0]+N[f+1]*n[1]+N[f+2]*n[2];
        if(dot<gate)continue;
        if(dot<1-1e-10)return null;
        if(reg[f/3]<0){queue[end++]=f/3;reg[f/3]=prims.length}
      }
    }
    prims.push({S:{type:'plane',n,d},sign:1,res:0});
  }
  return {prims,reg,tol:originTol};
}
