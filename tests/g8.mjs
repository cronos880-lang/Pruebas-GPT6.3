import assert from 'node:assert/strict';
import fs from 'node:fs';
import init from '../static/vendor/replicad_single.js';
import {writeStep} from '../static/c17/step.js';
import {localTorus} from '../static/c17/local-torus.js';
import {auditText} from '../static/c17/quality.js';
import {reexport} from '../static/c17/validate.js';

const oc=await init({wasmBinary:fs.readFileSync('static/vendor/replicad_single.wasm'),print:()=>{},printErr:()=>{}});
const o=[0,0,0],x=[1,0,0],y=[0,1,0],z=[0,0,1],ny=[0,-1,0],nx=[-1,0,0];
const S={type:'torus',c:o,a:z,R:10,r:2};
const vertices=[[12,0,0],[0,12,0],[0,10,2],[10,0,2],[10,0,0],[0,10,0]];
const arc=(v0,v1,c,a,x,r)=>({v0,v1,curve:{type:'circle',c,a,x,r}});
const line=(v0,v1,d)=>({v0,v1,curve:{type:'line',p:vertices[v0],d}});
const edges=[arc(0,1,o,z,x,12),arc(1,2,vertices[5],x,y,2),arc(3,2,[0,0,2],z,x,10),
  arc(0,3,vertices[4],ny,x,2),arc(4,5,o,z,x,10),line(4,0,x),line(5,1,y),line(4,3,z),line(5,2,z)];
const face=(S,...ids)=>({S,sign:1,loops:[ids.map(i=>({edge:Math.abs(i)-1,forward:i>0}))]});
const plane=n=>({type:'plane',n,d:0});
const faces=[face(S,1,2,-3,-4),face(plane([0,0,-1]),-1,-6,5,7),
  face(plane(ny),6,4,-8),face(plane(nx),-2,-7,9),
  {...face({type:'cylinder',p:o,a:z,r:10},-5,8,3,-9),sign:-1}];
const step=writeStep({vertices,edges,faces,shells:[{faces:[0,1,2,3,4],parent:-1}]});
assert.match(step,/RATIONAL_B_SPLINE_SURFACE/);
const analytic=writeStep({vertices,edges,faces,shells:[{faces:[0,1,2,3,4],parent:-1}]},
  'sector',1e-6,{analyticTori:true});
assert.match(analytic,/TOROIDAL_SURFACE/);
assert.doesNotMatch(analytic,/RATIONAL_B_SPLINE_SURFACE/);
const checkAnalytic={};
assert.ok(reexport(oc,analytic,null,checkAnalytic,{fine:true}));
assert.equal(checkAnalytic.audit.types.torus,1);
assert.ok(checkAnalytic.audit.ok && checkAnalytic.fineAudit.ok);
const report={};
const final=reexport(oc,step,null,report,{fine:true});
assert.ok(final && report.audit?.ok);
assert.equal(report.audit.faces,5);
assert.equal(report.audit.triangularPlanes,0);
const fine=auditText(oc,final,.035,.15);
assert.ok(fine.ok && fine.faces===5);
assert.deepEqual(report.fineAudit,fine);
console.log('Sector toroidal reabierto',report.audit,fine);

const point=(u,v)=>[(10+2*Math.cos(v))*Math.cos(u),(10+2*Math.cos(v))*Math.sin(u),2*Math.sin(v)];
const ring=Array.from({length:25},(_,i)=>point(i*Math.PI/12,.3));
assert.equal(localTorus(S,x,ring),null);
const patch=localTorus(S,x,[point(3,3),point(-3,3),point(-3,-3),point(3,-3)]);
assert.equal(patch.grid.length,3);
const basis=t=>[(1-t)**2,2*t*(1-t),t*t];
for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
  const p=[0,0,0];let w=0;
  patch.grid.forEach((row,k)=>row.forEach(({p:q,weight},l)=>{
    const f=basis(i/20)[k]*basis(j/20)[l]*weight;
    w+=f;q.forEach((d,h)=>p[h]+=d*f);
  }));
  assert.ok(Math.abs(Math.hypot(Math.hypot(p[0],p[1])/w-10,p[2]/w)-2)<1e-11);
}

import {recoverSkin} from '../static/c17/skin.js';
import {finishMesh} from '../static/c17/mesh.js';
function grid(fn){
  const V=[],T=[];
  for(let i=0;i<=8;i++)for(let j=0;j<=8;j++){
    V.push(i,j,fn(i,j));
    const a=9*i+j;
    if(i<8&&j<8)T.push(a,a+9,a+1,a+1,a+9,a+10);
  }
  const mesh=finishMesh(Float64Array.from(V),Uint32Array.from(T));
  const reg=Int32Array.from({length:mesh.nt},(_,i)=>i);
  const seg={reg,prims:Array.from(reg,()=>({S:{type:'plane'}})),tol:.03};
  return [recoverSkin(mesh,seg),new Set(reg).size];
}
assert.deepEqual(grid((i,j)=>.007*i*j),[128,1]);
assert.deepEqual(grid((i,j)=>Math.abs(i-4)),[0,128]);
assert.deepEqual(grid(()=>0),[0,128]);
console.log('Disco curvo de 128 triángulos, pliegue y plano correctos');

import {joinTriangles} from '../static/c17/quads.js';
import {recoverChamfers} from '../static/c17/chamfer.js';
const square={
  vertices:[o,x,[1,1,0],y],
  edges:[[0,1],[1,2],[2,3],[3,0],[2,0]].map(([v0,v1])=>({v0,v1,curve:{type:'line'}})),
  faces:[face(plane(z),1,2,5),face(plane(z),-5,3,4)],shells:[{faces:[0,1]}]
};
const pair=joinTriangles(square);
assert.equal(pair.joined,1);
assert.equal(pair.shells[0].faces.length,1);
assert.equal(pair.faces.find(f=>f.loops.length).loops[0].length,4);
assert.equal(joinTriangles({...square,vertices:[o,x,[1,1,0],[0,1,1]]}),null);
function bevel(radius,extra=[]){
  const v=[],t=[];
  for(const [h,r] of [[0,10],[3,radius],...extra,[4,9]]){
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16;
      v.push(r*Math.cos(a),r*Math.sin(a),h);
      if(h===4)continue;
      const j=v.length/3-1,k=i===31?j-31:j+1;
      t.push(j,k,k+32,j,k+32,j+32);
    }
  }
  const mesh=finishMesh(Float64Array.from(v),Uint32Array.from(t));
  const seg={reg:new Int32Array(mesh.nt),prims:[{S}]};
  recoverChamfers(mesh,seg);
  return seg.prims.map(p=>p.S.type);
}
assert.deepEqual(bevel(10),['cylinder','cone']);
assert.deepEqual(bevel(10.5),['torus']);
assert.deepEqual(bevel(10,[[3.25,9.75],[3.5,9.5],[3.75,9.25]]),['cylinder','cone']);
assert.deepEqual(bevel(10,[[3.25,9.75],[3.5,9.56],[3.75,9.25]]),['torus']);

import {recoverDraft} from '../static/c17/draft.js';
function taperedWall(offset){
  const pt=(r,h,t)=>[r*Math.cos(t),r*Math.sin(t),h];
  const vertices=[pt(50,0,0),pt(50,0,.7),pt(50.2,2,.7),pt(50.2,2,0)];
  const edges=[[0,1],[1,2],[2,3],[3,0]].map(([v0,v1],i)=>({v0,v1,
    curve:i%2?{type:'line'}:{type:'circle',c:[0,0,i],x,a:z,r:50+i*.1,sweep:.7}}));
  const S={type:'bspline',degree:3};
  const faces=[{...face(S,1,2,3,4),region:0}];
  const samples=Array.from({length:12},(_,i)=>pt(50.1+(i===5?offset:0),1,i*.06));
  const mesh={V:Float64Array.from(samples.flat()),T:Uint32Array.from({length:36},(_,i)=>i%12),nt:12};
  const result=recoverDraft({faces,vertices,edges},mesh,{prims:[{S}],reg:new Int32Array(12)});
  assert.equal(faces[0].S.type,'bspline');
  return result.faces[0].S.type;
}
assert.equal(taperedWall(0),'cone');
assert.equal(taperedWall(.4),'bspline');

import {repairTrims} from '../static/c17/trim.js';
const foldedEdge={vertices:[o,x],edges:[{v0:0,v1:1,curve:{type:'bspline',degree:3,
  ctrl:[0,.8,1.1,1.3,1.5,.9,1].map(t=>[t,0,0]),mults:[4,3,4],knots:[0,1,2]}}],
  faces:[face(plane(z),1),face(plane(y),-1)]};
const straight=repairTrims(foldedEdge);
assert.equal(straight.edges[0].curve.type,'line');
assert.equal(foldedEdge.edges[0].curve.type,'bspline');
assert.equal(repairTrims({...foldedEdge,faces:[face(plane(z),1),face(plane(z),-1)]}),null);

// Octante esférico. Los polos y la costura no deben impedir que se
// triangule el parche ni cambiar su volumen al reabrir el sólido.
const octant={
  vertices:[x,y,z,o],
  edges:[arc(0,1,o,z,x,1),arc(1,2,o,x,y,1),arc(2,0,o,y,z,1),
    ...[x,y,z].map((d,i)=>({v0:3,v1:i,curve:{type:'line',p:o,d}}))],
  faces:[face({type:'sphere',c:o,r:1},1,2,3),face(plane([0,0,-1]),5,-1,-4),
    face(plane(nx),6,-2,-5),face(plane(ny),4,-3,-6)],
  shells:[{faces:[0,1,2,3],parent:-1}],equator:true
};
const octantStep=writeStep(octant);
assert.notEqual(octantStep,writeStep({...octant,equator:false}));
const ball=auditText(oc,octantStep,.035,.15);
assert.ok(ball.ok&&ball.faces===4&&Math.abs(ball.volume-Math.PI/6)<1e-5);

import {rebuildContours} from '../static/c17/contour.js';
import {shareRims} from '../static/c17/rim.js';
const doubled={
  vertices:[o,x,y,z],
  edges:[line(0,1,x),{v0:1,v1:0,curve:{type:'bspline',degree:3,
    ctrl:[x,[.66,0,0],[.33,0,0],o],knots:[0,1],mults:[4,4]}},
    line(0,2,y),line(2,1,x),line(1,3,z),line(3,0,z)],
  faces:[face(plane(z),1,2),face(plane(z),-1,3,4),face(plane(y),-2,5,6)],
  shells:[{faces:[0,1,2]}]
};
const snapshot=structuredClone(doubled),fixed=rebuildContours(doubled,true);
assert.deepEqual(doubled,snapshot);
assert.equal(fixed.recovery.removed,1);
assert.deepEqual(fixed.shells[0].faces,[1,2]);
assert.deepEqual(fixed.faces[2].loops[0][0],{edge:0,forward:true});
// Una reparación local no debe poligonizar curvas largas de otras caras.
const remote=structuredClone(snapshot);
remote.vertices.push([20,0,0],[20,5,0]);
remote.edges.push({v0:0,v1:4,curve:{type:'bspline',degree:3,
  ctrl:[o,[5,3,0],[15,3,0],[20,0,0]],knots:[0,1],mults:[4,4]}},
  line(4,5,y),line(5,2,x));
remote.faces.push(face(plane(z),7,8,9,-3));
remote.shells[0].faces.push(3);
assert.deepEqual(rebuildContours(remote,true).edges[6].curve,remote.edges[6].curve);
doubled.edges[1].curve.ctrl[1]=[.66,.01,0];
assert.equal(rebuildContours(doubled,true),null);

function tab(gap){
  const vertices=[0,2,4,5,3].map(t=>[10*Math.cos(t),10*Math.sin(t),0]);
  vertices.push([14,-1,0]);
  const edges=[arc(0,1,o,z,x,10),arc(1,2,o,z,x,10),line(2,5,x),line(5,0,y),
    arc(3,4,o,z,x,10-gap),arc(4,3,o,z,x,10-gap)];
  const top=face(plane(z),1,2,3,4);
  top.loops.push(face(plane(z),-5,-6).loops[0]);
  const b={edges,vertices,faces:[top,face(S,-2,-1),face(S,5),face(S,6)]};
  return [shareRims(b),b];
}
const [count,shared]=tab(.002);
assert.equal(count,1);
assert.equal(shared.faces[0].loops.length,1);
assert.equal(tab(.02)[0],0);
for(const l of shared.faces[0].loops)l.forEach((r,j)=>{
  const t=l[(j+1)%l.length];
  assert.equal(shared.edges[r.edge][r.forward?'v1':'v0'],shared.edges[t.edge][t.forward?'v0':'v1']);
});

// Una curva de ajuste puede pasar al otro lado de un borde del cilindro.
function tinyArc(r,sweep,neighbor='bspline'){
  const t=(2*Math.PI-sweep)/2,c=[1-r*Math.cos(t),0,0];
  const vertices=[1,-1].map(s=>[1,s*r*Math.sin(t),0]);
  const e=arc(0,1,c,z,[Math.cos(t),Math.sin(t),0],r);
  e.curve.sweep=sweep;
  return {vertices,edges:[e],faces:[face({type:'cylinder',p:o,a:z,r:1},1),
    face({type:neighbor},-1)]};
}
const tiny=tinyArc(.025,4),replacement=repairTrims(tiny);
assert.equal(replacement.arcs,1);
assert.equal(replacement.edges[0].curve.type,'line');
assert.equal(tiny.edges[0].curve.type,'circle');
assert.equal(repairTrims(tinyArc(.025,2)),null);
assert.equal(repairTrims(tinyArc(.04,4)),null);
assert.equal(repairTrims(tinyArc(.025,4,'plane')),null);
tiny.vertices[0][2]=.002;
assert.equal(repairTrims(tiny),null);

// Malla larga con bordes compartidos. El índice y la caché deben conservar
// las distancias y el número de muestras de cada triángulo.
import {directed as measure,spatialIndex} from '../static/core/distance.js';
{
  const V=[],T=[];
  for(let i=0;i<=80;i++){
    V.push(i,0,0,i,500,0);
    if(i<80){
      const a=i*2;
      T.push(a,a+1,a+2,a+1,a+3,a+2);
    }
  }
  const target={V,T},query=spatialIndex(target);
  for(const [x,y,z] of [[.5,10,2],[0,0,0],[100,515,3],[-1,500,0],[71,40,-5]]){
    const dx=Math.max(0,-x,x-80),dy=Math.max(0,-y,y-500);
    assert.ok(Math.abs(query(x,y,z)[0]-Math.hypot(dx,dy,z))<1e-8);
  }
  const source={V:V.map((v,i)=>i%3===2?v+.25:v),T};
  const d=measure(source,target);
  assert.equal(d.n,160*7);
  assert.equal(d.above,d.n);
  assert.equal(d.affected.length,160);
  assert.equal(d.vertexMax,.25);
  assert.equal(d.max,.25);
}

// Prisma oblicuo de gran diagonal. La primera solución debe conservar
// las seis caras y el volumen sin necesitar una segunda segmentación.
import {convertValidated as convertLarge} from '../static/c17/convert.js';
let prism;
{
  const path=[[0,0],[220,0],[230,50],[10,50]],triangles=[];
  const point=(i,h)=>[...path[i],h];
  for(let i=0;i<4;i++){
    const j=(i+1)%4;
    triangles.push(point(i,0),point(j,0),point(j,8),point(i,0),point(j,8),point(i,8));
  }
  for(const [i,j,k] of [[0,1,2],[0,2,3]])
    triangles.push(point(i,8),point(j,8),point(k,8),point(k,0),point(j,0),point(i,0));
  const split=[];
  for(let i=0;i<triangles.length;i+=3){
    const a=triangles.slice(i,i+3);
    const mid=a[0].map((x,k)=>(x+a[1][k]+a[2][k])/3);
    for(let j=0;j<3;j++)split.push(a[j],a[(j+1)%3],mid);
  }
  let calls=0;
  prism=new Float32Array(split.flat());
  const result=await convertLarge(prism,async()=>{calls++;return oc});
  assert.equal(result.report.refined,true);
  assert.equal(calls,1);
  assert.equal(result.report.audit.faces,6);
  assert.ok(Math.abs(result.report.audit.volume-88000)<.01);
}

// El clic puede llegar mientras se inicia el módulo. No debe crear otro
// motor ni emitir una respuesta de conversión durante la precarga.
{
  const wasm=await WebAssembly.compile(fs.readFileSync('static/vendor/replicad_single.wasm'));
  const instantiate=WebAssembly.instantiate;
  let calls=0;
  const messages=[];
  globalThis.self={postMessage:m=>messages.push(m)};
  WebAssembly.instantiate=(...args)=>{calls++;return instantiate(...args)};
  try{
    await import('../static/convert-worker.js');
    const send=data=>self.onmessage({data});
    await send({prepare:true,triangles:12});
    await send({prepare:true,wasm});
    assert.equal(messages.length,0);
    await send({wasm,positions:prism});
    assert.ok(messages.at(-1).result,messages.at(-1).error);
    assert.equal(calls,1);
    // Mismo tamaño y distinto contenido. Un cambio de fichero no debe
    // reutilizar la geometría anterior aunque la lectura siga pendiente.
    function binary(height){
      const triangles=prism.length/9,buf=new ArrayBuffer(84+50*triangles),v=new DataView(buf);
      v.setUint32(80,triangles,true);
      for(let i=0;i<triangles;i++)for(let j=0;j<9;j++)
        v.setFloat32(96+i*50+j*4,prism[i*9+j]*(j%3===2?height/8:1),true);
      return buf;
    }
    const a=binary(8),b=binary(4),triangles=prism.length/9;
    await send({prepare:true,triangles,stl:a});
    await send({wasm,stl:b});
    assert.equal(messages.at(-1).recognized,false);
    assert.ok(Math.abs(messages.at(-1).report.audit.volume-44000)<.01);
    await send({prepare:true,triangles,stl:b});
    await send({prepare:true,triangles,stl:a});
    await send({wasm,stl:a.slice(0)});
    assert.equal(messages.at(-1).recognized,true);
    assert.ok(Math.abs(messages.at(-1).report.audit.volume-88000)<.01);
  }finally{
    WebAssembly.instantiate=instantiate;
    delete globalThis.self;
  }
}

// El reconocimiento de extrusiones reemplaza primitivas entre pasadas.
// La clave numérica por sí sola no identifica las dos superficies.
import {mergeSameSurfaces} from '../static/c17/segment.js';
{
  const mesh={V:[0,0,0,1,0,0,1,1,0,0,1,0],T:[0,1,2,0,2,3],N:[...z,...z],
    A:[.5,.5],adj:[-1,-1,3,2,-1,-1],nt:2,diag:Math.SQRT2};
  const extrusion=()=>({S:{type:'extrusion'},sign:1});
  const seg={reg:[0,1],prims:[extrusion(),extrusion()],tol:.001};
  const rejected=new Map();
  assert.equal(mergeSameSurfaces(mesh,seg,rejected),0);
  assert.equal(rejected.size,1);
  const old=rejected.get(1);
  assert.equal(mergeSameSurfaces(mesh,seg,rejected),0);
  assert.equal(rejected.get(1),old);
  seg.prims[1]=extrusion();
  assert.equal(mergeSameSurfaces(mesh,seg,rejected),0);
  assert.equal(rejected.get(1)[1],seg.prims[1]);
  seg.prims=[{S:plane(z)},{S:plane(z)}];
  assert.equal(mergeSameSurfaces(mesh,seg,rejected),1);
  assert.equal(seg.reg[0],seg.reg[1]);
}

// Un hueco que deja de poder medirse no es una corrección.
import {compareVariants} from '../tools/sections.mjs';
{
  function walls(inner=false,open=false,z0=0){
    const V=[],T=[];
    for(const a of inner?[0,1]:[0]){
      const b=4-a,k=V.length/3;
      for(const h of [z0,.16])V.push(a,a,h,b,a,h,b,b,h,a,b,h);
      for(let i=0;i<(open?3:4);i++){
        const s=k+i,t=k+(i+1)%4;
        T.push(s,t,t+4,s,t+4,s+4);
      }
    }
    return {V,T};
  }
  const ref=walls(),wrong=walls(true),broken=walls(false,true);
  const masked=compareVariants(ref,wrong,broken);
  assert.equal(masked.lost.length,2);
  assert.equal(masked.opened.length,2);
  assert.equal(masked.fixed.length,0);
  assert.equal(compareVariants(ref,wrong,walls(false,false,-.2)).fixed.length,2);
  assert.equal(compareVariants(ref,ref,wrong).introduced.length,2);
  assert.throws(()=>compareVariants(ref,ref,ref,0));
}

// Los dos contornos deben conservar orientaciones opuestas. Los nudos
// reproducen los vértices originales y no se absorben ramificaciones.
import {chainEdges} from '../static/c17/chains.js';
{
  const path=[[0,0,0],[1,.04,0],[2,0,0],[3,.04,0],[4,0,0],[2,2,0],[2,-2,0]];
  const edges=[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[0,6],[6,4]].map(([v0,v1])=>
    ({v0,v1,poly:true,curve:{type:'line'}}));
  const pair={vertices:path,edges,faces:[face({type:"cylinder"},1,2,3,4,5,6),face({type:"cone"},-4,-3,-2,-1,7,8)]};
  const branch=structuredClone(pair);
  branch.faces.push(face(plane(x),2,3,4));
  assert.equal(chainEdges(branch),0);
  assert.equal(chainEdges(pair),3);
  assert.deepEqual(pair.faces.map(f=>f.loops[0][0]),[{edge:8,forward:true},{edge:8,forward:false}]);
  const {ctrl,mults}=edges[8].curve;
  assert.deepEqual(mults,[4,3,3,3,4]);
  assert.deepEqual(ctrl.filter((_,i)=>!(i%3)),path.slice(0,5));
  assert.equal(chainEdges(pair),0);
}

// Un perfil subdividido debe conservar todos los polos y el contorno
// exterior. Ni un pliegue pronunciado ni una arista curva se eliminan.
import {joinStrips} from '../static/c17/strips.js';
{
  const vertices=[[0,0,0],[1,0,0],[2,0,.03],[0,1,0],[1,1,.01],[2,1,.04]];
  const edges=[[0,1],[1,4],[4,3],[3,0],[1,2],[2,5],[5,4]].map(([v0,v1])=>
    ({v0,v1,curve:{type:'line'}}));
  function input(){
    const surface=ids=>({type:'bspline',degree:1,nu:2,nv:2,ctrl:ids.flatMap(k=>vertices[k])});
    const faces=[face(surface([0,3,1,4]),1,2,3,4),face(surface([1,4,2,5]),5,6,7,-2)];
    return {faces,vertices,edges,shells:[{faces:[0,1]}]};
  }
  const raw=input(),prior=structuredClone(raw),joined=joinStrips(raw);
  assert.deepEqual(raw,prior);
  assert.equal(joined.strips,1);
  assert.equal(joined.shells[0].faces.length,1);
  const surface=joined.faces.find(f=>f.loops.length);
  assert.deepEqual(surface.loops[0].map(x=>x.edge).sort(),[0,2,3,4,5,6]);
  assert.equal(surface.S.nu,3);
  assert.deepEqual(surface.S.ctrl,[0,3,1,4,2,5].flatMap(k=>vertices[k]));
  edges[2].curve.type='circle';
  assert.equal(joinStrips(input()),null);
  edges[2].curve.type='line';
  vertices[2][2]=vertices[5][2]=1;
  assert.equal(joinStrips(input()),null);
}
