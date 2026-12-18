// Distancia de un punto al triángulo recortado, incluyendo el borde y los vértices.
function triangle2(x,y,z,V,T,t) {
  const i=T[3*t]*3,j=T[3*t+1]*3,k=T[3*t+2]*3;
  const px=x-V[i],py=y-V[i+1],pz=z-V[i+2];
  const ax=V[j]-V[i],ay=V[j+1]-V[i+1],az=V[j+2]-V[i+2];
  const bx=V[k]-V[i],by=V[k+1]-V[i+1],bz=V[k+2]-V[i+2];
  const aa=ax*ax+ay*ay+az*az, ab=ax*bx+ay*by+az*bz, bb=bx*bx+by*by+bz*bz;
  const u=px*ax+py*ay+pz*az, v=px*bx+py*by+pz*bz;
  const D=aa*bb-ab*ab, m=u*bb-v*ab,n=v*aa-u*ab;
  if(D>0 && m>=0 && n>=0 && m+n<=D) {
    const X=px-m/D*ax-n/D*bx,Y=py-m/D*ay-n/D*by,Z=pz-m/D*az-n/D*bz;
    return X*X+Y*Y+Z*Z;
  }
  return Math.min(segment2(px,py,pz,ax,ay,az),segment2(px,py,pz,bx,by,bz),
    segment2(px-ax,py-ay,pz-az,bx-ax,by-ay,bz-az));
}
function segment2(x,y,z,a,b,c) {
  const t=Math.max(0,Math.min(1,(x*a+y*b+z*c)/(a*a+b*b+c*c||1)));
  x-=t*a;y-=t*b;z-=t*c;return x*x+y*y+z*z;
}
function box2(n,x,y,z) {
  const a=Math.max(0,n.lo[0]-x,x-n.hi[0]),b=Math.max(0,n.lo[1]-y,y-n.hi[1]),c=Math.max(0,n.lo[2]-z,z-n.hi[2]);
  return a*a+b*b+c*c;
}
// Jerarquía de cajas con partición in situ. Una consulta no crea listas de candidatos.
export function spatialIndex({V,T}) {
  const ids=Uint32Array.from({length:T.length/3},(_,i)=>i);
  // Separar por los centros de los triángulos. La dimensión más larga
  // de la caja puede ser igual en todas las paredes de un tubo.
  const centers=new Float64Array(T.length);
  for(let i=0;i<T.length;i+=3)for(let a=0;a<3;a++)
    centers[i+a]=V[3*T[i]+a]+V[3*T[i+1]+a]+V[3*T[i+2]+a];
  function node(start,end,depth) {
    const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
    for(let i=start;i<end;i++) for(let j=ids[i]*3;j<ids[i]*3+3;j++){
      const p=3*T[j];for(let a=0;a<3;a++){const v=V[p+a];if(v<lo[a])lo[a]=v;if(v>hi[a])hi[a]=v}
    }
    const b={lo,hi,start,end};
    if(end-start<=10)return b;
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(let i=start;i<end;i++)for(let a=0;a<3;a++){
      const v=centers[3*ids[i]+a];
      if(v<low[a])low[a]=v;
      if(v>high[a])high[a]=v;
    }
    let axis=0;
    for(let a=1;a<3;a++)if(high[a]-low[a]>high[axis]-low[axis])axis=a;
    const cut=.5*(low[axis]+high[axis]);
    let mid=start;
    for(let i=start;i<end;i++){
      const t=ids[i]*3;
      if(centers[t+axis]<cut){
        const id=ids[i];ids[i]=ids[mid];ids[mid++]=id;
      }
    }
    if(mid===start||mid===end||depth>32)mid=(start+end)>>>1;
    b.left=node(start,mid,depth+1);b.right=node(mid,end,depth+1);return b;
  }
  const root=node(0,ids.length,0);
  let nearest=-1,best=Infinity;
  function search(b,x,y,z) {
    if(!b.left){
      for(let i=b.start;i<b.end;i++){
        const d=triangle2(x,y,z,V,T,ids[i]);
        if(d<best){best=d;nearest=ids[i]}
      }
    } else {
      const l=box2(b.left,x,y,z),r=box2(b.right,x,y,z);
      if(l<=r){if(l<best)search(b.left,x,y,z);if(r<best)search(b.right,x,y,z)}
      else {if(r<best)search(b.right,x,y,z);if(l<best)search(b.left,x,y,z)}
    }
  }
  return (x,y,z)=>{nearest=-1;best=Infinity;search(root,x,y,z);return [Math.sqrt(best),nearest]};
}

// Medidas por muestreo, nunca una cota certificada de Hausdorff.
export function directed(source,target,budget=18000) {
  const {V,T}=source,query=spatialIndex(target),count=T.length/3;
  let max=0,point=null,vertexMax=0,n=0,above=0;
  const affected=new Set();
  // Vértices y puntos medios compartidos conservan el peso de cada
  // muestra, pero cada posición repetida necesita una sola consulta.
  const cache=count<=budget&&count>=128&&V.length/3<2**26?new Map():null;
  function take(x,y,z,t,vertex,key) {
    let hit=cache&&key!==undefined?cache.get(key):null;
    if(!hit){
      hit=query(x,y,z);
      if(cache&&key!==undefined)cache.set(key,hit);
    }
    const [d,near]=hit;
    if(!Number.isFinite(d)||near<0)throw Error('Medición de distancia no válida.');
    if(d>max){max=d;point=[x,y,z]}
    if(vertex)vertexMax=Math.max(vertexMax,d);
    if(d>0.05){above++;affected.add(source.cad?near:t)}
    n++;
  }
  const samples=Math.min(count,budget);
  for(let k=0;k<samples;k++) {
    const t=Math.floor(k*count/samples);
    let x=0,y=0,z=0;
    for(let j=0;j<3;j++){
      const a=T[t*3+j]*3,b=T[t*3+(j+1)%3]*3;
      x+=V[a];y+=V[a+1];z+=V[a+2];
      if(!j||count<=budget)take(V[a],V[a+1],V[a+2],t,true,-1-a/3);
      if(count<=budget||j===k%3)take((V[a]+V[b])/2,(V[a+1]+V[b+1])/2,(V[a+2]+V[b+2])/2,t,false,
        (Math.min(a,b)/3)*(V.length/3)+Math.max(a,b)/3);
    }
    take(x/3,y/3,z/3,t,false);
  }
  if(!n)throw Error('Sin superficie para verificar.');
  return {max,point,vertexMax,n,above,affected:[...affected]};
}
export async function compare(mesh,cad,parallel) {
  const [forward,reverse]=parallel?await parallel(mesh,cad):[directed(mesh,cad),directed(cad,mesh)];
  const affected=new Set([...forward.affected,...reverse.affected]);
  delete forward.affected;delete reverse.affected;
  return {forward,reverse,max:Math.max(forward.max,reverse.max),affected};
}
