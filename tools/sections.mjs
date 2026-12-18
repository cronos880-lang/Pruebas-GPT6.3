// Cortes horizontales independientes del laminador. Paridad de anidamiento
// para distinguir huecos de islas sin depender del sentido del mallado CAD.
function rings(segments){
  const graph=new Map();
  function link([key,p],[other]){
    if(!graph.has(key))graph.set(key,{p,next:[]});
    graph.get(key).next.push(other);
  }
  for(const [a,b] of segments){
    if(a[0]===b[0])continue;
    link(a,b);link(b,a);
  }
  const loops=[],visited=new Set();
  for(const key of graph.keys()){
    if(visited.has(key))continue;
    const loop=[];
    let k=key,last;
    do{
      const {p,next}=graph.get(k);
      if(next.length!==2||visited.has(k))return null;
      visited.add(k);loop.push(p);
      const n=next[0]===last?next[1]:next[0];
      last=k;k=n;
    }while(k!==key);
    if(loop.length<3)return null;
    loops.push(loop);
  }
  function inside([x,y],loop){
    let parity=false;
    for(let i=0,j=loop.length-1;i<loop.length;j=i++){
      const [a,b]=loop[i],[c,d]=loop[j];
      if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))parity=!parity;
    }
    return parity;
  }
  let holes=0,area=0;
  for(const loop of loops){
    const hole=loops.filter(other=>other!==loop&&inside(loop[0],other)).length%2;
    holes+=hole;
    let sum=0;
    for(let i=0;i<loop.length;i++){
      const [x,y]=loop[i],[a,b]=loop[(i+1)%loop.length];
      sum+=x*b-y*a;
    }
    area+=(hole?-1:1)*Math.abs(sum)/2;
  }
  return {islands:loops.length-holes,holes,area};
}
function sweep({V,T},origin,dz){
  const start=new Map(),end=new Map(),active=new Set();
  function put(map,k,t){
    if(!map.has(k))map.set(k,[]);
    map.get(k).push(t);
  }
  for(let t=0;t<T.length;t+=3){
    const h=[0,1,2].map(j=>V[3*T[t+j]+2]);
    const a=Math.ceil((Math.min(...h)-origin)/dz),b=Math.ceil((Math.max(...h)-origin)/dz);
    if(a<b&&b>0){put(start,Math.max(0,a),t);put(end,b,t)}
  }
  return k=>{
    const z=origin+k*dz,segments=[];
    for(const t of end.get(k)||[])active.delete(t);
    for(const t of start.get(k)||[])active.add(t);
    for(const t of active){
      const pair=[];
      for(let j=0;j<3;j++){
        const a=3*T[t+j],b=3*T[t+(j+1)%3];
        if((V[a+2]>z)===(V[b+2]>z))continue;
        const f=(z-V[a+2])/(V[b+2]-V[a+2]);
        const p=[0,1].map(i=>V[a+i]+f*(V[b+i]-V[a+i]));
        pair.push([p.map(n=>Math.round(n*1e5)).join(','),p]);
      }
      if(pair.length===2)segments.push(pair);
    }
    return rings(segments);
  };
}
export function compareSections(a,b,dz=.08){
  let low=Infinity,high=-Infinity;
  for(const {V} of [a,b])for(let i=2;i<V.length;i+=3){low=Math.min(low,V[i]);high=Math.max(high,V[i])}
  const origin=low+dz/2,fa=sweep(a,origin,dz),fb=sweep(b,origin,dz);
  let layers=0,broken=0,changed=0,maxAreaDelta=0;
  for(let k=0;origin+k*dz<high;k++){
    const x=fa(k),y=fb(k);
    layers++;
    if(!x||!y){broken++;continue}
    if(x.holes!==y.holes||x.islands!==y.islands)changed++;
    maxAreaDelta=Math.max(maxAreaDelta,Math.abs(x.area-y.area));
  }
  return {layers,broken,changed,maxAreaDelta};
}

// Comparar siempre sobre las mismas alturas del STL. Si se abre un
// contorno antes medible, la discrepancia no cuenta como corregida.
export function compareVariants(source,previous,candidate,dz=.08){
  if(!(dz>0&&Number.isFinite(dz)))throw Error('Altura de capa inválida.');
  let low=Infinity,high=-Infinity;
  for(let i=2;i<source.V.length;i+=3){
    low=Math.min(low,source.V[i]);
    high=Math.max(high,source.V[i]);
  }
  const origin=low+dz/2;
  const [ref,old,next]=[source,previous,candidate].map(m=>sweep(m,origin,dz));
  const result={layers:0,sourceBroken:0,common:0,opened:[],closed:[],fixed:[],lost:[],introduced:[],remaining:[]};
  for(let k=0;origin+k*dz<high;k++){
    const x=ref(k),a=old(k),b=next(k),z=origin+k*dz;
    result.layers++;
    if(!x){result.sourceBroken++;continue}
    const differs=r=>r.islands!==x.islands||r.holes!==x.holes;
    if(a&&!b){
      result.opened.push(z);
      if(differs(a))result.lost.push(z);
    }
    if(!a&&b)result.closed.push(z);
    if(b&&differs(b))result.remaining.push(z);
    if(!a||!b)continue;
    result.common++;
    if(differs(a)&&!differs(b))result.fixed.push(z);
    if(!differs(a)&&differs(b))result.introduced.push(z);
  }
  return result;
}
