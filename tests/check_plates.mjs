import fs from 'node:fs';
import assert from 'node:assert/strict';
import init from '../static/vendor/replicad_single.js';
import {convertValidated} from '../static/core/convert.js';
import {parseSTL} from '../static/core/mesh.js';
import {readRecipe} from '../static/core/recipe.js';
const binary=fs.readFileSync(new URL('../static/vendor/replicad_single.wasm',import.meta.url));
const kernel=()=>init({wasmBinary:binary,print:()=>{},printErr:()=>{}});
const cases={borde15:[36,11923.7692],borde45:[36,11923.7692],soporte15:[23,11940.1346],soporte45:[23,11940.1346],ranura15:[27,11624.7364],ranura45:[27,11624.7364],ciego:[8,15921.4602],chaflan:[10,15911.3333],avellanado:[8,15803.1269],lineal:[9,15528.7611],circular:[12,15396.8142],inclinado:[12,15569.7443],ejeX:[12,15569.7443]};
for(const [name,[faces,volume]] of Object.entries(cases)){
  const b=fs.readFileSync('cases/'+name+'.stl');
  const r=await convertValidated(parseSTL(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)),kernel,{name});
  const p=r.report,o=readRecipe(r.step);
  assert.equal(p.faces,faces,name);
  assert.ok(Math.abs(p.checkedVolume-volume)<.02,name);
  assert.ok(p.deviation.max<.05,name);
  if(name.startsWith('borde')){assert.equal(p.types.torus,9);assert.equal(o.finish.radius,.5)}
  if(name==='lineal'||name==='circular')assert.equal(o.patterns[0].type,name);
  if(name==='avellanado'||name==='ciego')assert.equal(o.cuts[0].operation,name);
  console.log(name,faces,p.checkedVolume,p.deviation.max);
}
