import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
const data={};
const median=a=>{const b=[...a].sort((a,b)=>a-b);return (b[Math.floor(b.length/2)]+b[Math.floor((b.length-1)/2)])/2};
for(let i=0;i<3;i++){
  for(const name of (i%2?['G8','G7']:['G7','G8'])){
    const file='times-'+name+'.json';
    execFileSync(process.execPath,['tests/browser_real.mjs','fixtures','timed-'+name],{
      stdio:'inherit',env:{...process.env,TIMINGS:file,EXPECT_ENGINE:name,
        URL:'http://127.0.0.1:'+(name==='G8'?8011:8012)+'/'}
    });
    for(const [part,ms] of Object.entries(JSON.parse(fs.readFileSync(file)))){
      (data[part]??={G7:[],G8:[]})[name].push(ms);
    }
  }
}
const gains=[];
for(const [part,{G7,G8}] of Object.entries(data)){
  const gain=100*(1-median(G8)/median(G7));
  console.log('PAR',part,JSON.stringify(G7),JSON.stringify(G8),gain.toFixed(1));
  gains.push(gain);
}
console.log('MEDIANA G7 a G8 (%)',median(gains).toFixed(1));
