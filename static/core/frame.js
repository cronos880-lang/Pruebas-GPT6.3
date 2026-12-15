import {dot,cross,unit,perp} from './fit.js';
import {inferOperations} from './operations.js';
import {inferLathe} from './lathe.js';

// Buscar el marco de las caras dominantes de una pieza girada. Se mantiene el origen
// para llevar las operaciones a las coordenadas del fichero sin acumular traslaciones.
export function inferOriented(mesh) {
  const {V,N,T,A,nt}=mesh;
  if(nt>160000||mesh.shared)return null;
  const buckets=new Map();
  for(let i=0;i<nt;i++){
    const a=3*i,n=[N[a],N[a+1],N[a+2]];
    const key=n.map(v=>Math.round(1000*v)).join('/');
    let group=buckets.get(key);
    if(!group)buckets.set(key,group={sum:[0,0,0],area:0});
    group.area+=A[i];
    for(let k=0;k<3;k++)group.sum[k]+=A[i]*n[k];
  }
  const axes=[...buckets.values()].filter(b=>b.area>mesh.area*.025).sort((a,b)=>b.area-a.area).map(b=>unit(b.sum));
  for(const z of axes.slice(0,3)){
    const side=axes.find(n=>Math.abs(dot(n,z))<1e-5);
    const y=unit(cross(z,side||perp(z))),x=cross(y,z),basis=[x,y,z];
    if(basis.every(b=>b.some(v=>Math.abs(v)>.999999999))&&z.some(v=>v>0.999999999))continue;
    const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
    const project=(array,points)=>{
      const out=new Float64Array(array.length);
      for(let i=0;i<array.length;i+=3)for(let k=0;k<3;k++){
        const a=basis[k],v=a[0]*array[i]+a[1]*array[i+1]+a[2]*array[i+2];
        out[i+k]=v;
        if(points){min[k]=Math.min(min[k],v);max[k]=Math.max(max[k],v)}
      }
      return out;
    };
    const rotated={...mesh,T,min,max,V:project(V,true),N:project(N,false)};
    const plan=inferOperations(rotated)||inferLathe(rotated);
    if(plan&&plan.axis===2&&(plan.finish||plan.profile||plan.cuts.length))return {...plan,basis};
  }
  return null;
}
