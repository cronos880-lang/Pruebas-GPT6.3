import {add,sub,norm,mul,dot} from './fit.js';
// Reducir oscilaciones en los contornos de contacto de un redondeo.
export function fairEdges(brep,tol=.015){
  const edges=brep.edges.slice(),changed=new Set();
  for(const f of brep.faces){
    if(f.S.type!=='torus')continue;
    for(const loop of f.loops)for(const {edge:i} of loop){
      const e=edges[i],c=e.curve;
      if(changed.has(i)||c.type!=='bspline'||c.degree!==3||c.ctrl.length<40||c.mults.slice(1,-1).some(n=>n!==3))continue;
      const pts=c.ctrl.filter((_,k)=>k%3===0),out=[pts[0]],stack=[[0,pts.length-1]];
      while(stack.length){
        const [l,h]=stack.pop(),d=sub(pts[h],pts[l]),len2=dot(d,d);
        let max=tol,k=-1;
        for(let j=l+1;j<h;j++){
          const a=sub(pts[j],pts[l]),u=len2?Math.min(1,Math.max(0,dot(a,d)/len2)):0;
          const err=norm(sub(a,mul(d,u)));
          if(err>max){max=err;k=j}
        }
        if(k<0)out.push(pts[h]);else stack.push([k,h],[l,k]);
      }
      if(out.length>=pts.length||out.length<4)continue;
      const ctrl=[out[0]],knots=[0],mults=[4];
      for(let j=1;j<out.length;j++){
        const a=out[j-1],b=out[j],d=mul(sub(b,a),1/3);
        ctrl.push(add(a,d),sub(b,d),b);knots.push(j);mults.push(j===out.length-1?4:3);
      }
      edges[i]={...e,curve:{...c,ctrl,knots,mults}};changed.add(i);
    }
  }
  return {...brep,edges,equator:true};
}
