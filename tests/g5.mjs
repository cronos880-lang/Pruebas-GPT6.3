import assert from 'node:assert/strict';
import fs from 'node:fs';
import init from '../static/vendor/replicad_single.js';
import {convertValidated} from '../static/core/convert.js';
import {parseSTL,buildMesh} from '../static/core/mesh.js';
import {directed} from '../static/core/distance.js';
import {readRecipe} from '../static/core/recipe.js';
import {revolve,toSTL} from '../tools/synth.mjs';
const binary=fs.readFileSync(new URL('../static/vendor/replicad_single.wasm',import.meta.url));
const kernel=()=>init({wasmBinary:binary,print:()=>{},printErr:()=>{}});
function ring(n,plate=false){
  const point=(i,r,z)=>{
    const a=2*Math.PI*i/n,c=Math.cos(a),s=Math.sin(a);
    if(plate)r=r===20?20/Math.max(Math.abs(c),Math.abs(s)):3.5/Math.cos(Math.PI/n);
    return [c*r,s*r,z];
  };
  const out=[];
  for(let i=0;i<n;i++){
    const layer=k=>[[20,0],[20,5],[10,5],[10,0]].map(([r,z])=>point(k,r,z));
    const a=layer(i),b=layer((i+1)%n);
    for(let j=0;j<4;j++){
      const k=(j+1)%4;out.push([a[j],b[j],b[k]],[a[j],b[k],a[k]]);
    }
  }
  return out;
}
async function run(name,tris){
  const b=toSTL(tris);
  if(process.env.FIXTURES){fs.mkdirSync(process.env.FIXTURES,{recursive:true});fs.writeFileSync(process.env.FIXTURES+'/'+name+'.stl',b)}
  const r=await convertValidated(parseSTL(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),kernel,{name});
  assert.equal(r.report.solids,1);
  assert.ok(Number.isFinite(r.report.deviation.max));
  console.log(name,r.report.types,r.report.deviation.max);
  return r;
}
const original=ring(8,true);
for(const [n,tris] of [['octogono',original],['subdividido',original.flatMap(([a,b,c])=>{
  const m=a.map((x,i)=>(x+b[i]+c[i])/3);return [[a,b,m],[b,c,m],[c,a,m]];
})]]){
  const r=await run(n,tris);
  assert.equal(r.report.types.plane,14);
  assert.ok(r.report.deviation.max<1e-4);
}
for(const n of [16,18,64]){
  const r=await run('tubo'+n,ring(n));
  assert.equal(r.report.types.cylinder,2);
  assert.equal(r.report.faces,4);
  assert.equal(readRecipe(r.step).tube,true);
  assert.ok(Math.abs(r.report.checkedVolume-1500*Math.PI)<.001);
  assert.equal(r.report.warnings.length>0,n<64);
}
const lathe=revolve([[0,0],[13,0],[13,4],[8,4],[8,8],[6,10],[0,10]],72).map(([a,b,c])=>[a,c,b]);
const part=await run('torneado',lathe);
assert.equal(readRecipe(part.step).operation,'revolution');
assert.equal(part.report.types.cone,1);
assert.ok(part.report.deviation.max<.05);
assert.throws(()=>buildMesh(new Float32Array([0,0,0,1,1,1,NaN,0,0])));
const src={T:[0,1,2],V:[0,0,0,1,0,0,0,1,0]};
const dest={T:src.T,V:[0,0,1,1,0,1,0,1,1]};
assert.equal(directed(src,dest).max,1);
assert.equal(directed(dest,src).max,1);
// Malla densa con avellanado: también ejercita el segundo Worker en Chrome.
const turned=revolve([[2,0],[12,0],[12,5],[4,5],[2,3],[2,0]],96).map(([a,b,c])=>[a,c,b]);
const sink=await run('avellanado',turned);
assert.equal(sink.report.types.cone,1);
assert.equal(readRecipe(sink.step).cuts[0].operation,'avellanado');
const dense=await run('denso',ring(2100));
assert.equal(dense.report.faces,4);
console.log('Pruebas G5 correctas');
