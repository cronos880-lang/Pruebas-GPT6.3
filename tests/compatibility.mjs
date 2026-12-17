import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {engineFor,route} from '../static/engine.js';
import {convertValidated as reference} from '../static/c17/convert.js';
import {convertValidated as experimental} from '../static/core/convert.js';
import init from '../static/vendor/replicad_single.js';
import {boss,revolve} from '../tools/synth.mjs';

for (const n of [1,128,400000])assert.equal(route(n),'G8');
for (const n of [400001,1000000])assert.equal(route(n),'G5');
for (const n of [-1,0,1.5,NaN,1000001])assert.throws(()=>route(n));
assert.equal((await engineFor(100,true)).convert,experimental);
const binary=fs.readFileSync(new URL('../static/vendor/replicad_single.wasm',import.meta.url));
assert.equal(createHash('sha256').update(binary).digest('hex'),'4c9f22e9f3828dca6f3c95405934cdbe624e593c35266f47f392ab337478dbde');
const kernel=()=>init({wasmBinary:binary,print:()=>{},printErr:()=>{}});
const triangles=revolve(boss(1.5,6),64).map(([a,b,c])=>[a,c,b]);
const candidate=await engineFor(triangles.length);
assert.equal(candidate.convert,reference);
const result=await candidate.convert(new Float32Array(triangles.flat(2)),kernel);
assert.equal(result.report.types.cylinder,2);
assert.ok(result.report.types.torus>=1);
assert.ok(result.step.includes('CYLINDRICAL_SURFACE'));
assert.ok(!result.step.includes('G5_RECIPE_V1'));
console.log('Compatibilidad, selección y conservación de cilindros y redondeos correctas');

assert.ok(result.report.audit.ok);
console.log(result.report.audit);
