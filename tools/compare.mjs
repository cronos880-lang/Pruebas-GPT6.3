// node tools/compare.mjs directorio_motor_original archivo.stl [otro.stl ...]
// Cada medición arranca en un proceso nuevo. Solo se imprimen índices y métricas.
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {parseSTL} from '../static/c17/mesh.js';
import init from '../static/vendor/replicad_single.js';

const [reference,...files]=process.argv.slice(2);
if (!files.length) throw Error('Se requiere una ruta de referencia y algún STL.');
const local=fileURLToPath(new URL('../static/c17/',import.meta.url));
if (process.env.COMPARE_CHILD==='yes') {
  const {convertValidated}=await import(pathToFileURL(join(reference,'convert.js')));
  const wasm=await WebAssembly.compile(fs.readFileSync(new URL('../static/vendor/replicad_single.wasm',import.meta.url)));
  const make=()=>init({instantiateWasm:(imports,cb)=>{
    WebAssembly.instantiate(wasm,imports).then(i=>cb(i,wasm)); return {};
  }, print:()=>{}, printErr:()=>{}});
  const data=fs.readFileSync(files[0]);
  const pos=parseSTL(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength));
  const cpu=process.cpuUsage(), start=performance.now();
  const result=await convertValidated(pos,make,{name:'pieza'});
  const ms=Math.round(performance.now()-start), elapsed=process.cpuUsage(cpu);
  const step=result.step.replace(/(FILE_NAME\('[^']*',')\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d'/,"$1'");
  const hash=createHash('sha256').update(step).digest('hex');
  console.log(JSON.stringify({ms,cpuMs: Math.round((elapsed.user+elapsed.system)/1000),hash}));
} else {
  for(const [index,file] of files.entries()) {
    const pair={};
    for (const key of index%2 ? ['new','base'] : ['base','new']) {
      const job=spawnSync(process.execPath,[process.argv[1],key==='base'?reference:local,file],
        {encoding:'utf8',env:{...process.env,COMPARE_CHILD:'yes'}});
      if(job.status!==0) throw Error('Conversión fallida en entrada '+(index+1)+' ('+key+')');
      pair[key]=JSON.parse(job.stdout.trim().split('\n').at(-1));
    }
    const identical=pair.base.hash===pair.new.hash;
    console.log(JSON.stringify({index:index+1,identical,...pair}));
    if (!identical) process.exitCode=1;
  }
}
