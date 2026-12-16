import assert from 'node:assert/strict';
import {buildMesh} from '../static/c17/mesh.js';
import {recoverRings} from '../static/c17/rings.js';
import {revolve} from '../tools/synth.mjs';

// Cilindro escalonado de diámetro 5. Se subdivide una cuerda común a
// la banda y al anillo inferior, como puede ocurrir al aplicar un corte.
function fixture(n,split=true,offset=0,distortion=0) {
  const profile=[[0,0],[1,0],[1,1],[2.5,1],[2.5,2],[1,2],[1,3],[0,3]];
  const tris=revolve(profile,n).map(([a,b,c])=>[a,c,b]);
  const out=[],reg=[];
  const prims=[
    {type:'plane',n:[0,0,-1],d:0},
    {type:'cylinder',p:[0,0,0],a:[0,0,1],r:1},
    {type:'plane',n:[0,0,-1],d:-1},
    {type:'plane',n:[0,0,1],d:2},
    {type:'cylinder',p:[offset,0,0],a:[0,0,1],r:1},
    {type:'plane',n:[0,0,1],d:3}
  ];
  for(let i=0;i<n;i++) {
    const angle=(i+.5)*2*Math.PI/n;
    prims.push({type:'plane',n:[Math.cos(angle),Math.sin(angle),0],d:2.5*Math.cos(Math.PI/n)});
  }
  for(const tri of tris) {
    const min=Math.min(...tri.map(p=>p[2])),max=Math.max(...tri.map(p=>p[2]));
    const angle=Math.atan2(tri.reduce((s,p)=>s+p[1],0),tri.reduce((s,p)=>s+p[0],0));
    const side=Math.floor((angle+2*Math.PI)*n/(2*Math.PI))%n;
    const r=min===max?[0,2,3,5][min]:[1,6+side,4][min];
    const emit=(a,b,c)=>{out.push(...a,...b,...c);reg.push(r);};
    const edge=tri.findIndex((a,k)=>[a,tri[(k+1)%3]].every(p=>p[2]===1 && Math.hypot(p[0],p[1])>2));
    if(split && side===0 && edge>=0) {
      const a=tri[edge],b=tri[(edge+1)%3],c=tri[(edge+2)%3];
      const mid=a.map((v,j)=>(v+b[j])/2);
      emit(a,mid,c);emit(mid,b,c);
    } else emit(...tri);
  }
  const mesh=buildMesh(new Float32Array(out),1);
  assert.equal(mesh.nt,reg.length);
  for(let i=0;i<mesh.V.length;i+=3)if(mesh.V[i]===2.5)mesh.V[i]+=distortion;
  return {mesh,seg:{reg:Int32Array.from(reg),prims:prims.map(S=>({S,sign:1})),tol:.01}};
}
for (const n of [20,32,48]) {
  const {mesh,seg}=fixture(n);
  assert.equal(recoverRings(mesh,seg),1);
  assert.equal(new Set(seg.reg).size,7);
  assert.ok(Math.abs(seg.prims.at(-1).S.r-2.5)<1e-6);
}
for (const args of [[12],[20,false],[20,true,.1],[20,true,0,.03]]) {
  const {mesh,seg}=fixture(...args), before=seg.reg.slice();
  assert.equal(recoverRings(mesh,seg),0);
  assert.deepEqual(seg.reg,before);
}
console.log('Bandas circulares y controles negativos correctos');
