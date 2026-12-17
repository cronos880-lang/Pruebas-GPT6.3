import {norm,sub,unit,dot,add,mul,cross} from './fit.js';

// Último intento para contornos que se cruzan en una esquina.
// Mantener los extremos compartidos y limitar el desplazamiento de cada polo.
export function repairTrims(brep){
  const adjacent=brep.edges.map(()=>[]);
  for(const f of brep.faces)for(const loop of f.loops)for(const r of loop)adjacent[r.edge].push(f.S);
  let fixed=0;
  const edges=brep.edges.map((e,i)=>{
    const c=e.curve;
    if(c.type!=='bspline'||c.degree!==3||c.ctrl.length<7||e.v0===e.v1||
       c.mults.slice(1,-1).some(n=>n!==3))return e;
    const [a,b]=adjacent[i],p=brep.vertices[e.v0],q=brep.vertices[e.v1],d=unit(sub(q,p));
    if(a?.type==='plane'&&b?.type==='plane'&&norm(cross(a.n,b.n))>.3&&
       norm(sub(q,p))>1e-5&&c.ctrl.every(x=>norm(cross(sub(x,p),d))<1e-5)){
      fixed++;
      return {...e,curve:{type:'line',p,d}};
    }
    const ctrl=c.ctrl.slice();
    let changed=false;
    for(let j=0;j<2;j++){
      ctrl.reverse();
      const u=ctrl[0],x=ctrl[3],y=ctrl[6];
      const first=sub(x,u),next=sub(y,x);
      if(norm(first)>.06||dot(first,next)>=.8*norm(first)*norm(next))continue;
      const end=Math.min(12,ctrl.length-1),span=sub(ctrl[end],u);
      if(norm(span)<1e-4||norm(span)>.36||ctrl.slice(1,6).some(p=>norm(sub(p,u))>.09))continue;
      // Distribuir por proyección sobre la cuerda sin retroceder.
      let t=0;
      const replacement=[];
      for(let k=1;k<end;k++){
        t=Math.min(1-(end-k)*.001,Math.max(t+.001,dot(sub(ctrl[k],u),span)/dot(span,span)));
        replacement.push(add(u,mul(span,t)));
      }
      if(replacement.some((v,k)=>norm(sub(v,ctrl[k+1]))>.035))continue;
      ctrl.splice(1,end-1,...replacement);
      changed=true;
    }
    if(!changed)return e;
    fixed++;
    return {...e,curve:{...c,ctrl}};
  });
  return fixed?{...brep,edges,fixed}:null;
}
