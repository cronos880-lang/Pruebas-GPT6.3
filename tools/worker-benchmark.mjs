// Banco local. Cada Worker obtiene su propio contexto JS, como en la interfaz.
// Uso: node tools/worker-benchmark.mjs raizC17 entradas salida
// Se excluyen el disco, la descarga y la compilación inicial del WASM en
// ambas versiones. No se concede tiempo previo al reconocimiento de G8.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

if(!isMainThread){
  globalThis.self=globalThis;
  globalThis.postMessage=(data,transfer)=>parentPort.postMessage(data,transfer);
  // C17 solicita el módulo dentro del Worker. Entregar la misma caché
  // de compilación que se proporciona explícitamente a G8.
  globalThis.fetch=async()=>new Response();
  WebAssembly.compileStreaming=async()=>workerData.wasm;
  await import(workerData.workerURL);
  parentPort.on('message',data=>self.onmessage({data}));
}else{
  const [reference,input,output]=process.argv.slice(2);
  if(!output)throw Error('Indica la raíz C17 y las carpetas de entrada y salida.');
  const roots={C17:path.resolve(reference),G8:fileURLToPath(new URL('../',import.meta.url))};
  const files=fs.readdirSync(input).filter(f=>/\.stl$/i.test(f)).sort();
  assert.ok(files.length);
  const versions={};
  for(const [name,root] of Object.entries(roots)){
    const wasm=await WebAssembly.compile(fs.readFileSync(path.join(root,'static/vendor/replicad_single.wasm')));
    const workerURL=pathToFileURL(path.join(root,'static/convert-worker.js')).href;
    versions[name]={wasm,workerURL};
  }
  fs.mkdirSync(output,{recursive:true});
  const rows=[];
  for(let round=0;round<3;round++){
    for(const name of round===1?['G8','C17']:['C17','G8']){
      let worker,uses=0;
      const dir=path.join(output,name+'-'+round);
      fs.mkdirSync(dir);
      try{
        for(let i=0;i<files.length;i++){
          // Rotar la pieza que soporta el arranque en cada ronda.
          const f=files[(i+Math.floor(files.length*round/3))%files.length];
          const buffer=fs.readFileSync(path.join(input,f));
          const stl=buffer.buffer.slice(buffer.byteOffset,buffer.byteOffset+buffer.byteLength);
          const preview=name==='G8'&&stl.byteLength<=8*1024*1024?stl.slice(0):null;
          const start=performance.now();
          if(!worker)worker=new Worker(new URL(import.meta.url),{workerData:versions[name]});
          const result=await new Promise((resolve,reject)=>{
            function done(data){
              if(data.status)return;
              worker.off('message',done);
              worker.off('error',reject);
              if(data.error)reject(Error(data.error));
              else resolve(data);
            }
            worker.once('error',reject);
            worker.on('message',done);
            const wasm=versions[name].wasm;
            if(preview&&preview.byteLength>=84){
              const triangles=new DataView(preview).getUint32(80,true);
              if(triangles>=32&&triangles<=20000&&84+triangles*50===preview.byteLength)
                worker.postMessage({prepare:true,triangles,stl:preview},[preview]);
            }
            if(name==='G8'&&!uses)worker.postMessage({prepare:true,wasm});
            worker.postMessage({stl,wasm,name:'pieza',units:'mm'},[stl]);
          });
          const ms=Math.round(performance.now()-start);
          assert.ok(result.result?.byteLength);
          if(name==='G8')assert.equal(result.report.audit.ok,true);
          fs.writeFileSync(path.join(dir,f+'.step'),new Uint8Array(result.result));
          const row={round,name,f,ms,uses,faces:result.report.faces,preview:!!result.recognized};
          console.log(JSON.stringify(row));
          rows.push(row);
          if(name==='C17'||!result.reusable||++uses>=16){
            await worker.terminate();
            worker=null;
            uses=0;
          }
        }
      }finally{if(worker)await worker.terminate()}
    }
  }
  const median=a=>{const b=a.slice().sort((x,y)=>x-y);return (b[Math.floor(b.length/2)]+b[Math.floor((b.length-1)/2)])/2};
  const gains=files.map(f=>{
    const time=name=>median(rows.filter(r=>r.f===f&&r.name===name).map(r=>r.ms));
    const c=time('C17'),g=time('G8');
    return {f,c,g,saving:100*(1-g/c)};
  });
  fs.writeFileSync(path.join(output,'timings.json'),JSON.stringify({rows,gains,median:median(gains.map(g=>g.saving))},null,2));
}
