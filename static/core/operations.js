import {turn} from './lathe.js';
// Inferir operaciones reproducibles a partir de bandas de pared rectas.
// La hipótesis se contrasta con TODA la pieza antes de poder sustituir al B-rep general.
import {scope,visit,writeShape} from './inspection.js';
import {solve} from './fit.js';
const eps=0.0001,eq=(a,b)=>Math.abs(a-b)<eps;
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const round=v=>Math.round(v*1e5)/1e5;
const avg=a=>a.reduce((s,n)=>s+n,0)/a.length;
function circle(pts) {
  if(pts.length<14)return null;
  let sx=0,sy=0;
  for(const p of pts){sx+=p.x;sy+=p.y}
  sx/=pts.length;sy/=pts.length;
  let a=0,b=0,c=0,d=0,e=0;
  for(const p of pts){
    const x=p.x-sx,y=p.y-sy,z=x*x+y*y;
    a+=x*x;b+=x*y;c+=y*y;d+=x*z;e+=y*z;
  }
  const center=solve([[2*a,2*b],[2*b,2*c]],[d,e]);
  if(!center)return null;
  const h={x:sx+center[0],y:sy+center[1]};
  const r=avg(pts.map(p=>dist(p,h)));
  let sag=0,arc=0;
  for(let i=0;i<pts.length;i++){
    const p=pts[i],q=pts[(i+1)%pts.length],ratio=dist(p,q)/(2*r);
    if(!eq(dist(p,h),r)||ratio>0.224)return null;
    sag=Math.max(sag,r*(1-Math.sqrt(1-ratio*ratio)));arc+=2*Math.asin(ratio);
  }
  if(Math.abs(arc-Math.PI*2)>0.002)return null;
  return {kind:'circle',x:h.x,y:h.y,r,sag,segments:pts.length};
}
function profile(pts) {
  const circ=circle(pts);if(circ)return circ;
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(const p of pts){
    left=Math.min(left,p.x);right=Math.max(right,p.x);bottom=Math.min(bottom,p.y);top=Math.max(top,p.y);
  }
  const w=right-left,h=top-bottom,x=(right+left)/2,y=(bottom+top)/2;
  if(Math.min(w,h)<eps)return null;
  let r=Infinity;
  for(const p of pts){
    if(eq(p.x,left)||eq(p.x,right))r=Math.min(r,h/2-Math.abs(p.y-y));
    if(eq(p.y,top)||eq(p.y,bottom))r=Math.min(r,w/2-Math.abs(p.x-x));
  }
  if(r<eps)r=0;
  const dx=w/2-r,dy=h/2-r;
  const residual=(a,b)=>{
    const u=Math.abs(a-x)-dx,v=Math.abs(b-y)-dy;
    return Math.hypot(Math.max(0,u),Math.max(0,v))+Math.min(0,Math.max(u,v))-r;
  };
  let sag=0;
  for(let i=0;i<pts.length;i++){
    const a=pts[i],b=pts[(i+1)%pts.length];
    if(Math.abs(residual(a.x,a.y))>eps)return null;
    sag=Math.max(sag,Math.abs(residual((a.x+b.x)/2,(a.y+b.y)/2)));
  }
  if(sag>Math.max(eps,r*.026))return null;
  // Un polígono regular pequeño puede simular una circunferencia de radio r.
  if(eq(dx,0)&&eq(dy,0))return null;
  return {kind:eq(dx,0)||eq(dy,0)?'slot':'rect',x,y,w,h,r,sag};
}
function bands(mesh,axis) {
  const {V,N,T,nt}=mesh,x=(axis+1)%3,y=(axis+2)%3;
  const edges=new Map();
  for(let i=0;i<nt;i++){
    if(Math.abs(N[i*3+axis])>1e-5)continue;
    for(let k=0;k<3;k++){
      const a=T[i*3+k],b=T[i*3+(k+1)%3],c=T[i*3+(k+2)%3];
      const low=V[a*3+axis],high=V[c*3+axis];
      if(high-low<eps||!eq(low,V[b*3+axis]))continue;
      if(edges.has(a))return null;
      edges.set(a,{b,low,high});break;
    }
  }
  const loops=[];
  for(const [start,{low,high}] of edges){
    const pts=[];let v=start,signed=0;
    do{
      const e=edges.get(v);if(!e||!eq(e.low,low)||!eq(e.high,high))return null;
      edges.delete(v);
      const a=V[v*3+x],b=V[v*3+y];pts.push({x:a,y:b});
      v=e.b;signed+=a*V[v*3+y]-b*V[v*3+x];
    }while(v!==start);
    if(pts.length<3||loops.length>128)return null;
    const shape=profile(pts);if(!shape)return null;
    loops.push({...shape,low,high,outer:signed>0});
  }
  return loops;
}

function repetitions(cuts) {
  const groups=[],patterns=[];
  for(const hole of cuts.filter(f=>f.kind==='circle')){
    let group=groups.find(g=>eq(g[0].r,hole.r)&&eq(g[0].low,hole.low)&&eq(g[0].high,hole.high));
    if(!group)groups.push(group=[]);group.push(hole);
  }
  for(const g of groups){
    if(g.length<2)continue;
    const cx=avg(g.map(h=>h.x)),cy=avg(g.map(h=>h.y)),r=avg(g.map(h=>h.r));
    const xs=[...new Set(g.map(h=>round(h.x)))].sort((a,b)=>a-b),ys=[...new Set(g.map(h=>round(h.y)))].sort((a,b)=>a-b);
    const regular=a=>a.every((v,i)=>i<2||eq(v-a[i-1],a[1]-a[0]));
    let type=null;
    if(xs.length*ys.length===g.length&&regular(xs)&&regular(ys))type=xs.length===1||ys.length===1?'lineal':'rectangular';
    else if(g.length>2){
      const theta=g.map(h=>Math.atan2(h.y-cy,h.x-cx)).sort((a,b)=>a-b);
      if(regular(theta)&&eq(theta[1]-theta[0],2*Math.PI/g.length)&&g.every(h=>eq(dist(h,{x:cx,y:cy}),dist(g[0],{x:cx,y:cy}))))type='circular';
    }
    const symmetry=g.every(h=>g.some(p=>eq(p.x+h.x,2*cx)&&eq(p.y+h.y,2*cy)));
    if(!type&&!symmetry)continue;
    // Unificar radios repetidos solo dentro del error numérico de exportación.
    if(g.every(h=>Math.abs(h.r-r)<1e-5))for(const h of g)h.r=r;
    patterns.push({type:type||'simetría central',center:[cx,cy],radius:r,count:g.length,symmetry});
  }
  return patterns;
}
// Una boca cónica conecta la última sección cilíndrica con un anillo de la tapa.
function countersink(mesh,c,axis,hi){
  const x=(axis+1)%3,y=(axis+2)%3,{V,T}=mesh;
  const radius=v=>Math.hypot(V[v*3+x]-c.x,V[v*3+y]-c.y);
  const slopes=[];
  function test(a,b){
    const dz=V[b*3+axis]-c.high;
    if(dz>eps&&eq(V[a*3+axis],c.high)&&eq(radius(a),c.r))slopes.push((radius(b)-c.r)/dz);
  }
  for(let j=0;j<T.length;j++){
    const a=T[j],b=T[j%3===2?j-2:j+1];test(a,b);test(b,a);
  }
  if(slopes.length<14)return null;
  const slope=avg(slopes);
  if(slope<.05||!slopes.every(s=>Math.abs(s-slope)<.0005))return null;
  const r=c.r+slope*(hi-c.high);
  let onRim=0;
  for(let v=0;v<mesh.nv;v++)if(eq(V[v*3+axis],hi)&&eq(radius(v),r))onRim++;
  if(onRim<14)return null;
  return {r,angle:360/Math.PI*Math.atan((r-c.r)/(hi-c.high))};
}
export function inferOperations(mesh) {
  if(mesh.nt>160000||mesh.shared)return null;
  for(const axis of [2,0,1]){
    const loops=bands(mesh,axis);
    if(!loops||loops.filter(p=>p.outer).length!==1)continue;
    const stock=loops.find(p=>p.outer),cuts=loops.filter(p=>!p.outer);
    if(stock.kind==='slot'||cuts.some(c=>c.kind==='rect'))continue;
    const lo=mesh.min[axis],hi=mesh.max[axis],thick=hi-lo;
    if(!eq(stock.low,lo)||stock.high>hi+eps)continue;
    const rim=hi-stock.high;
    if(rim>thick/2||cuts.some(c=>c.high>stock.high+eps))continue;
    // Los taladros escalonados comparten eje y se tocan en el plano del escalón.
    for(const c of cuts){
      const pair=cuts.find(b=>b!==c&&b.kind==='circle'&&c.kind==='circle'&&dist(b,c)<eps&&(eq(c.low,b.high)||eq(c.high,b.low)));
      if(pair){
        c.x=pair.x=(pair.x+c.x)/2;c.y=pair.y=(pair.y+c.y)/2;
        c.operation=c.r>pair.r?'cajeado':'taladro';
      }else c.operation=c.kind==='slot'?'ranura':eq(c.low,lo)&&eq(c.high,stock.high)?'pasante':'ciego';
    }
    if(rim<eps)for(const c of cuts){
      if(c.operation!=='ciego'||c.kind!=='circle'||c.high>=hi-eps)continue;
      const mouth=countersink(mesh,c,axis,hi);
      if(mouth){c.operation='avellanado';c.mouth=mouth}
    }
    const patterns=repetitions(cuts);
    let finish=null;
    if(rim>eps){
      let intermediate=false;
      for(let j=axis;j<mesh.V.length;j+=3)if(mesh.V[j]>stock.high+eps&&mesh.V[j]<hi-eps){intermediate=true;break}
      finish={kind:intermediate?'redondeo':'chaflán',radius:rim};
    }
    const tube=stock.kind==='circle'&&cuts.length===1&&cuts[0].kind==='circle'&&dist(stock,cuts[0])<eps&&cuts[0].operation==='pasante'&&!finish;
    const sag=Math.max(...loops.map(p=>p.sag));
    // La compensación de cuerda grande solo se admite para dos anillos coaxiales coherentes.
    if(sag>.049&&!(stock.kind==="rect"&&sag<.075&&cuts.every(c=>c.kind==="circle"&&c.segments>=16))&&(!tube||stock.segments!==cuts[0].segments||stock.segments<16))continue;
    return {axis,lo,hi,stock,cuts,patterns,finish,tube,sag};
  }
  return null;
}

export function rebuild(oc,plan){
  const pool=scope(),hold=pool.keep;
  const {stock,cuts,finish,lo,hi,axis}=plan;
  const xyz=(x,y,z)=>plan.basis?[0,1,2].map(k=>x*plan.basis[0][k]+y*plan.basis[1][k]+z*plan.basis[2][k]):
    axis===2?[x,y,z]:axis===0?[z,x,y]:[y,z,x];
  const point=(x,y,z)=>hold(new oc.gp_Pnt(...xyz(x,y,z)));
  const dir=hold(new oc.gp_Dir(...xyz(0,0,1))),u=hold(new oc.gp_Dir(...xyz(1,0,0)));
  const frame=(x,y,z)=>hold(new oc.gp_Ax2(point(x,y,z),dir,u));
  const progress=hold(new oc.Message_ProgressRange());
  const coord=p=>plan.basis?p.X()*plan.basis[2][0]+p.Y()*plan.basis[2][1]+p.Z()*plan.basis[2][2]:[p.X(),p.Y(),p.Z()][axis];
  function soften(shape,r,top,chamfer=false){
    const maker=hold(chamfer?new oc.BRepFilletAPI_MakeChamfer(shape):
      new oc.BRepFilletAPI_MakeFillet(shape,oc.ChFi3d_FilletShape.ChFi3d_Rational));
    visit(oc,shape,'Edge',edge=>{
      const c=hold(new oc.BRepAdaptor_Curve(edge));
      const a=coord(hold(c.Value(c.FirstParameter()))),b=coord(hold(c.Value(c.LastParameter())));
      if((top?eq(a,hi)&&eq(b,hi):!eq(a,b))&&!maker.Contour(edge))maker.Add(r,edge);
    });
    if(!maker.NbContours())throw Error('Sin contornos para el redondeo.');
    maker.Build(progress);if(!maker.IsDone())throw Error('Redondeo no realizable.');
    return hold(maker.Shape());
  }
  function primitive(f,z,end){
    if(f.mouth){
      const profile=[[0,z],[f.r,z],[f.r,f.high],[f.mouth.r,hi],[f.mouth.r,hi+1],[0,hi+1]];
      return turn(oc,{center:[f.x,f.y],profile},point,dir,hold);
    }
    if(f.kind==='circle')return hold(hold(new oc.BRepPrimAPI_MakeCylinder(frame(f.x,f.y,z),f.r,end-z)).Shape());
    // Ranura oblonga mediante dos cilindros tangentes y su tramo central.
    const box=(x,y,w,h)=>hold(hold(new oc.BRepPrimAPI_MakeBox(frame(x-w/2,y-h/2,z),w,h,end-z)).Shape());
    if(f.kind==='slot'){
      const dx=f.w/2-f.r,dy=f.h/2-f.r;
      let s=box(f.x,f.y,dx>eps?2*dx:f.w,dy>eps?2*dy:f.h);
      for(const sign of [-1,1]){
        const cap=primitive({kind:'circle',x:f.x+sign*dx,y:f.y+sign*dy,r:f.r},z,end);
        const fuse=hold(new oc.BRepAlgoAPI_Fuse(s,cap,progress));fuse.SimplifyResult(true,true,1e-7);s=hold(fuse.Shape());
      }
      return s;
    }
    const base=box(f.x,f.y,f.w,f.h);
    return f.r?soften(base,f.r,false):base;
  }
  try{
    if(plan.profile)return writeShape(oc,turn(oc,plan,point,dir,hold));
    let s=primitive(stock,lo,hi);
    for(const cut of cuts){
      const z=eq(cut.low,lo)?lo-1:cut.low,end=eq(cut.high,stock.high)?hi+1:cut.high;
      const tool=primitive(cut,z,end);
      const op=hold(new oc.BRepAlgoAPI_Cut(s,tool,progress));
      if(!op.IsDone())throw Error('Vaciado no realizable.');
      s=hold(op.Shape());
    }
    if(finish)s=soften(s,finish.radius,true,finish.kind==='chaflán');
    if(cuts.some(c=>c.kind==='slot')){
      const unify=hold(new oc.ShapeUpgrade_UnifySameDomain(s,true,true,false));
      unify.Build();s=hold(unify.Shape());
    }
    return writeShape(oc,s);
  }finally{pool.close()}
}
