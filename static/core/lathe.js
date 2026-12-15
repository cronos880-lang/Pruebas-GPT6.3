// Revolución de un perfil poligonal observado. No se inventan los radios de una esfera
// ni se descompone un redondeo en una sucesión de conos.
export function inferLathe(mesh) {
  const {T,V,nv,nt}=mesh;
  if(nt>160000||nv<32)return null;
  for(const axis of [2,0,1]){
    const x=(axis+1)%3,y=(axis+2)%3;
    let cx=0,cy=0;
    for(let i=0;i<nv;i++){cx+=V[3*i+x];cy+=V[3*i+y]}
    cx/=nv;cy/=nv;
    const rings=[],id=new Int32Array(nv);
    for(let i=0;i<nv;i++){
      const dx=V[3*i+x]-cx,dy=V[3*i+y]-cy,z=V[3*i+axis],r=Math.hypot(dx,dy);
      let k=rings.findIndex(o=>Math.abs(o.z-z)<.0001&&Math.abs(o.r-r)<.0001);
      if(k<0){
        if(rings.length>48)break;
        k=rings.length;rings.push({r:r<.0001?0:r,z,angles:[],sum:0,adj:new Set()});
      }
      rings[k].angles.push(Math.atan2(dy,dx));rings[k].sum+=r;id[i]=k;
    }
    if(rings.length<3||rings.length>48)continue;
    let valid=true,sag=0;
    for(const ring of rings){
      if(!ring.r)continue;
      const a=ring.angles.sort((p,q)=>p-q);
      ring.r=ring.sum/a.length;
      const step=2*Math.PI/a.length;
      if(a.length<16||a.some((theta,k)=>k&&Math.abs(theta-a[k-1]-step)>.0005)){valid=false;break}
      sag=Math.max(sag,ring.r*(1-Math.cos(step/2)));
    }
    if(!valid||sag>.049)continue;
    for(let h=0;h<T.length;h++){
      const a=id[T[h]],b=id[T[h%3===2?h-2:h+1]];
      if(a!==b){rings[a].adj.add(b);rings[b].adj.add(a)}
    }
    const ends=rings.filter(r=>r.adj.size===1);
    if(ends.length===2&&ends.every(r=>!r.r)){
      ends[0].adj.add(rings.indexOf(ends[1]));ends[1].adj.add(rings.indexOf(ends[0]));
    }
    if(rings.some(r=>r.adj.size!==2))continue;
    const profile=[],seen=new Set();let k=0;
    while(!seen.has(k)){
      seen.add(k);const r=rings[k];profile.push([r.r,r.z]);
      k=[...r.adj].find(j=>!seen.has(j))??0;
    }
    if(profile.length!==rings.length)continue;
    const slopes=[];
    for(let i=0;i<profile.length;i++){
      const [r,z]=profile[i],[s,h]=profile[(i+1)%profile.length];
      slopes.push(Math.abs(r-s)>.0001&&Math.abs(z-h)>.0001);
    }
    if(slopes.some((v,i)=>v&&slopes[(i+1)%slopes.length]))continue;
    if(!slopes.some(Boolean)&&profile.length<5)continue;
    return {axis,center:[cx,cy],profile,sag,operation:'revolution'};
  }
  return null;
}
export function turn(oc,plan,point,dir,hold){
  const [x,y]=plan.center;
  const wire=hold(new oc.BRepBuilderAPI_MakeWire());
  const points=plan.profile.map(([r,z])=>point(x+r,y,z));
  for(let i=0;i<points.length;i++){
    const edge=hold(new oc.BRepBuilderAPI_MakeEdge(points[i],points[(i+1)%points.length]));
    wire.Add(hold(edge.Edge()));
  }
  const face=hold(new oc.BRepBuilderAPI_MakeFace(hold(wire.Wire()),true));
  const ax=hold(new oc.gp_Ax1(point(x,y,0),dir));
  const op=hold(new oc.BRepPrimAPI_MakeRevol(hold(face.Face()),ax,true));
  if(!op.IsDone())throw Error('Perfil de revolución no válido.');
  return hold(op.Shape());
}
