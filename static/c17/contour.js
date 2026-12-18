import {shareRims} from './rim.js';
import {add,sub,dot,cross,unit,mul,norm,normalAt} from './fit.js';

const bezier=c=>c.type==='bspline'&&c.degree===3&&c.ctrl.length>=4&&
  c.ctrl.length%3===1&&c.mults.slice(1,-1).every(n=>n===3);
const straight=(p,q)=>({type:'line',p,d:unit(sub(q,p))});

function samples(b,r){
  const e=b.edges[r.edge],v=b.vertices[e.v0],w=b.vertices[e.v1],c=e.curve;
  let p=[v];
  if(bezier(c)){
    p=c.ctrl.filter((_,k)=>k%3===0);
    p[0]=v;p[p.length-1]=w;
  }else if(c.type==='circle'){
    const y=cross(c.a,c.x);
    const angle=p=>Math.atan2(dot(y,sub(p,c.c)),dot(c.x,sub(p,c.c)));
    const u=angle(v);
    let span=angle(w)-u;
    if(span<=0)span+=2*Math.PI;
    const count=Math.max(8,Math.ceil(span/.05));
    for(let i=1;i<count;i++){
      const t=u+i*span/count;
      p.push(add(c.c,mul(add(mul(c.x,Math.cos(t)),mul(y,Math.sin(t))),c.r)));
    }
    p.push(w);
  }else p.push(w);
  return r.forward?p:p.reverse();
}

// Limitar el error en los extremos de los tramos Bézier. Una sola curva
// compartida por ambas caras evita crear vértices topológicos intermedios.
function simplify(b,i,tol,keepArc){
  const e=b.edges[i],c=e.curve;
  if(!bezier(c)||e.v0===e.v1)return c;
  const a=samples(b,{edge:i,forward:true}),out=[a[0]],stack=[[0,a.length-1]];
  while(stack.length){
    const [l,h]=stack.pop(),p=a[l],d=sub(a[h],p),len2=dot(d,d);
    if(len2<1e-14)return c;
    let err=tol,k=-1;
    for(let j=l+1;j<h;j++){
      const v=sub(a[j],p),u=Math.max(0,Math.min(1,dot(v,d)/len2));
      const w=norm(sub(v,mul(d,u)));
      if(w>err){k=j;err=w}
    }
    if(k<0)out.push(a[h]);
    else stack.push([k,h],[l,k]);
  }
  if(out.length===2)return keepArc?c:straight(out[0],out[1]);
  const ctrl=[out[0]],mults=[4],knots=[0];
  for(let j=1;j<out.length;j++){
    const u=out[j-1],v=out[j],t=mul(sub(v,u),1/3);
    ctrl.push(add(u,t),sub(v,t),v);knots.push(j);mults.push(j===out.length-1?4:3);
  }
  return {...c,ctrl,mults,knots};
}

// Dos bordes distintos pueden coincidir tras ajustar las esquinas.
// Eliminar solo la cara plana sin área entre una recta y su copia.
function collapse(b){
  const removed=new Set(),uses=b.edges.map(()=>[]);
  for(const f of b.faces)for(const l of f.loops)for(const r of l)uses[r.edge].push(r);
  b.faces.forEach((f,i)=>{
    if(f.S.type!=='plane'||f.loops.length!==1||f.loops[0].length!==2)return;
    let [x,y]=f.loops[0];
    if(b.edges[x.edge].curve.type!=='line')[x,y]=[y,x];
    const e=b.edges[x.edge],g=b.edges[y.edge];
    if(e.curve.type!=='line'||!bezier(g.curve)||e.v0===e.v1||
      uses[x.edge].length!==2||uses[y.edge].length!==2)return;
    if(!((e.v0===g.v0&&e.v1===g.v1)||(e.v0===g.v1&&e.v1===g.v0)))return;
    const v=b.vertices[e.v0],d=sub(b.vertices[e.v1],v),len=norm(d),a=unit(d);
    if(len<1e-6||g.curve.ctrl.some(p=>{
      const q=sub(p,v);
      return norm(cross(q,a))>1e-5||dot(q,a)<-1e-5||dot(q,a)>len+1e-5;
    }))return;
    for(const r of uses[y.edge]){
      r.edge=x.edge;
      if(e.v0!==g.v0)r.forward=!r.forward;
    }
    f.loops=[];removed.add(i);
  });
  for(const s of b.shells)s.faces=s.faces.filter(i=>!removed.has(i));
  return removed.size;
}

// Detectar un retorno agudo que cambia de lado justo en la esquina.
// Corregir solo el primer tramo hasta recuperar la orientación del borde.
function corners(b){
  let fixed=0;
  for(const f of b.faces){
    if(!['cone','plane','cylinder','torus'].includes(f.S.type))continue;
    for(const loop of f.loops)for(const [k,r] of loop.entries()){
      const pr=loop[(k+loop.length-1)%loop.length];
      const a=samples(b,pr).reverse(),q=samples(b,r),v=q[0],n=mul(normalAt(f.S,v),f.sign);
      const u=unit(sub(a[1],v)),d=unit(sub(q[1],v));
      if(dot(u,d)<.25||dot(n,cross(d,u))>=0)continue;
      for(const [ref,x,y,s,rev] of [[pr,a,d,1,pr.forward],[r,q,u,-1,!r.forward]]){
        const e=b.edges[ref.edge],c=e.curve;
        if(e.v0===e.v1||(!bezier(c)&&c.type!=='circle'))continue;
        let t=x.findIndex((p,j)=>j>1&&dot(n,cross(y,sub(p,v)))*s>.004);
        if(t<0)continue;
        if(c.type==='circle')t=x.length-1;
        const span=sub(x[t],v),dir=unit(span);
        if(norm(span)>1.3||dot(n,cross(y,dir))*s<=0)continue;
        const limit=c.type==='circle'?.11:.13;
        if(x.slice(1,t).some(p=>norm(sub(p,v))>.5||norm(cross(sub(p,v),dir))>limit))continue;
        if(t===x.length-1)e.curve=straight(b.vertices[e.v0],b.vertices[e.v1]);
        else{
          const ctrl=c.ctrl.slice();
          if(rev)ctrl.reverse();
          for(let j=1;j<3*t;j++)ctrl[j]=add(v,mul(span,j/(3*t)));
          e.curve={...c,ctrl:rev?ctrl.reverse():ctrl};
        }
        fixed++;break;
      }
    }
  }
  return fixed;
}

export function rebuildContours(source,onlyCollapsed=false){
  const b={...source,faces:source.faces.map(f=>({...f,loops:f.loops.map(l=>l.map(r=>({...r})))})),
    edges:source.edges.map(e=>({...e})),shells:source.shells.map(s=>({...s}))};
  const removed=collapse(b);
  if(!removed&&onlyCollapsed)return null;
  const narrow=new Set(),triangles=new Set();
  for(const f of b.faces)for(const l of f.loops){
    if(f.S.type==='cylinder'&&l.length<=4)for(const r of l)narrow.add(r.edge);
    if(f.S.type==='plane'&&l.length===3)for(const r of l)triangles.add(r.edge);
  }
  for(const [i,e] of b.edges.entries())e.curve=simplify(b,i,narrow.has(i)?.015:.025,triangles.has(i));
  b.recovery={removed,corners:corners(b),rims:shareRims(b)};
  // Tras retirar una cara colapsada, restringir la reparación a tramos
  // cortos. Las cuerdas largas deforman el mallado de superficies curvas.
  if(removed)for(const [i,e] of source.edges.entries()){
    if(e.curve.type==='bspline'&&norm(sub(b.vertices[e.v0],b.vertices[e.v1]))>16)
      b.edges[i].curve=e.curve;
  }
  return b;
}
