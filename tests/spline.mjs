// Compara la evaluación rápida con una base de Cox-de Boor independiente.
import assert from 'node:assert/strict';
import { evalSurface, fitBspline } from '../static/c17/bspline.js';
import { buildMesh } from '../static/c17/mesh.js';

const knots = spans => [0,0,0,...Array.from({length:spans+1},(_,i)=>i/spans),1,1,1];
function basis(t,k,i,d) {
  if (!d) return Number(t>=k[i] && t<k[i+1]);
  const a=k[i+d]-k[i], b=k[i+d+1]-k[i+1];
  return (a ? (t-k[i])*basis(t,k,i,d-1)/a : 0) +
         (b ? (k[i+d+1]-t)*basis(t,k,i+1,d-1)/b : 0);
}
function weights(t,k,i) {
  const x = t>=1 ? 1-1e-12 : Math.max(0,t);
  const a=k[i+3]-k[i], b=k[i+4]-k[i+1];
  return [basis(x,k,i,3),3*((a?basis(x,k,i,2)/a:0)-(b?basis(x,k,i+1,2)/b:0))];
}
for (const [a,b] of [[1,1],[2,5],[9,3],[3,12]]) {
  const nu=a+3, nv=b+3, fu=knots(a), fv=knots(b);
  const ctrl=Float64Array.from({length:3*nu*nv},(_,i)=>Math.sin(i*.22));
  for (const u of [0,.001,1/a,.5,.75,1]) for (const v of [0,1/b,.33,.79,.999,1]) {
    const {p,su,sv}=evalSurface({nu,nv,fu,fv,ctrl},u,v);
    for(let d=0;d<3;d++) {
      let x=0,dx=0,dy=0;
      for(let i=0;i<nu;i++) for(let j=0;j<nv;j++) {
        const [h,hp]=weights(u,fu,i), [g,gp]=weights(v,fv,j);
        const c=ctrl[3*(i*nv+j)+d];
        x+=h*g*c; dx+=hp*g*c; dy+=h*gp*c;
      }
      assert.ok(Math.max(Math.abs(x-p[d]),Math.abs(dx-su[d]),Math.abs(dy-sv[d]))<1e-11);
    }
  }
}
// Ajuste completo con puntos interiores libres y bordes fijados.
const grid=[], pt=(i,j)=>[i,j,.01*i*j+.05*Math.sin(i/3)];
for(let i=0;i<18;i++) for(let j=0;j<12;j++) {
  const a=pt(i,j),b=pt(i+1,j),c=pt(i+1,j+1),d=pt(i,j+1);
  grid.push(...a,...b,...c,...a,...c,...d);
}
const mesh=buildMesh(new Float32Array(grid),1);
const result=fitBspline(mesh,Array.from({length:grid.length/9},(_,i)=>i),.025);
assert.ok(result && result.res<=.025);
console.log('Bases, derivadas y ajuste B-spline correctos');
