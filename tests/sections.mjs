import assert from 'node:assert/strict';
import fs from 'node:fs';
import init from '../static/vendor/replicad_single.js';
import {parseSTL,buildMesh} from '../static/c17/mesh.js';
import {readFinal} from '../static/core/inspection.js';
import {compareSections} from '../tools/sections.mjs';
import {auditText} from '../static/c17/quality.js';
const oc=await init({wasmBinary:fs.readFileSync('static/vendor/replicad_single.wasm'),print:()=>{},printErr:()=>{}});
const [, ,input='fixtures',output='salida']=process.argv;
let failures=0;
for(const file of fs.readdirSync(input).filter(n=>/\.stl$/i.test(n))){
  const bytes=fs.readFileSync(input+'/'+file);
  const mesh=buildMesh(parseSTL(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length)));
  const text=fs.readFileSync(output+'/'+file.replace(/\.stl$/i,'.step'),'utf8');
  const normal=auditText(oc,text),fine=auditText(oc,text,.035,.15);
  const {cad}=readFinal(oc,text);
  const result=compareSections(mesh,cad);
  console.log('CORTES',file,JSON.stringify(result),normal.triangularPlanes,normal.missing.length,fine.missing.length);
  if(!normal.ok||!fine.ok||!result.layers||result.changed||result.broken)failures++;
}
assert.equal(failures,0);
