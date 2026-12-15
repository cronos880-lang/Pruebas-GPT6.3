// Caja subdividida sin triángulos repetidos. node tests/dense.mjs [nx ny nz]
import fs from 'node:fs';
import {convertValidated} from '../static/core/convert.js';
import init from '../static/vendor/replicad_single.js';
const [nx=250,ny=250,nz=375]=process.argv.slice(2).map(Number);
const dims=[nx,ny,nz];
const v=new Float32Array(36*(nx*ny+ny*nz+nx*nz));
let offset=0;
for(let a=0;a<3;a++)for(let side=0;side<=1;side++){
  const b=(a+1)%3,c=(a+2)%3;
  for(let i=0;i<dims[b];i++)for(let j=0;j<dims[c];j++){
    for(const k of (side?[0,1,3,0,3,2]:[0,3,1,0,2,3])){
      v[offset+a]=side*dims[a];v[offset+b]=i+(k&1);v[offset+c]=j+(k>>1);offset+=3;
    }
  }
}
const binary=fs.readFileSync(new URL('../static/vendor/replicad_single.wasm',import.meta.url));
const initKernel=()=>init({wasmBinary:binary,print:()=>{},printErr:()=>{}});
let t=performance.now();
const result=await convertValidated(v,initKernel,{onStatus:s=>console.log(s,Math.round(performance.now()-t),Math.round(process.memoryUsage().rss/1048576))});
const r=result.report;
if(r.faces!==6||Math.abs(r.checkedVolume-nx*ny*nz)>1e-4||r.solids!==1)throw Error('Error en caja densa');
console.log(JSON.stringify({triangles:v.length/9,faces:r.faces,volume:r.checkedVolume,max:r.deviation.max,seconds:(performance.now()-t)/1000,peakKiB:process.resourceUsage().maxRSS}));
