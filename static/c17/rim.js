import {sub,dot,cross,norm} from './fit.js';

// Una pestaña puede tocar una pared de revolución en casi toda la vuelta.
// Si un ajuste independiente deja dos arcos casi coincidentes, el mallador
// interpreta como material una lámina anular de unas micras de ancho.
// Compartir los arcos entre caras, respetando los cortes de ambas costuras.
export function shareRims(b){
  const {edges,vertices}=b;
  const inverse=r=>({edge:r.edge,forward:!r.forward});
  const circle=e=>e.curve.type==='circle';
  const uses=edges.map(()=>[]);
  for(const f of b.faces)for(const l of f.loops)for(const r of l)uses[r.edge].push({f,l,r});
  let changed=0;
  for(const f of b.faces){
    if(f.S.type!=='plane'||f.loops.length<2)continue;
    const outer=f.loops[f.outer||0];
    if(outer.length<4)continue;
    const mate=r=>uses[r.edge]?.length===2&&uses[r.edge].find(t=>t.f!==f&&t.r.forward!==r.forward);
    for(const hole of f.loops){
      if(hole===outer||hole.length!==2||!hole.every(r=>!r.forward&&circle(edges[r.edge])&&mate(r)))continue;
      const i=outer.findIndex((r,k)=>{
        const q=outer[k+1];
        if(!r.forward||!q?.forward||!mate(r)||mate(r).f!==mate(q)?.f)return false;
        const a=edges[r.edge],d=edges[q.edge];
        if(!circle(a)||!circle(d)||a.v1!==d.v0||a.v0===d.v1)return false;
        const base=a.curve;
        return [d,...hole.map(t=>edges[t.edge])].every(e=>dot(base.a,e.curve.a)>1-1e-10&&
          Math.abs(base.r-e.curve.r)+norm(sub(base.c,e.curve.c))<.005);
      });
      if(i<0)continue;
      const left=outer[i],right=outer[i+1],a=edges[left.edge],d=edges[right.edge],c=a.curve;
      const x=sub(vertices[a.v0],c.c),y=cross(c.a,x);
      const angle=id=>{
        const p=sub(vertices[id],c.c),u=Math.atan2(dot(y,p),dot(x,p));
        return u<0?u+2*Math.PI:u;
      };
      const mid=angle(a.v1),end=angle(d.v1);
      const first=hole.find(r=>angle(edges[r.edge].v0)>end);
      if(!first||!(end>Math.PI&&mid<end))continue;
      const last=hole.find(r=>r!==first);
      const p=edges[first.edge],q=edges[last.edge];
      if(p.v1!==q.v0||p.v0!==q.v1)continue;
      const near=angle(p.v1),far=angle(p.v0);
      if(Math.min(mid,near-mid,end-near,far-end,2*Math.PI-far)*c.r<.05)continue;
      const arc=(v0,v1)=>{
        const edge=edges.length;
        edges.push({...a,v0,v1});
        return {edge,forward:true};
      };
      const head=arc(p.v0,a.v0),tail=arc(d.v1,p.v0);
      const before=arc(a.v1,p.v1),after=arc(p.v1,d.v1);
      const replace=(ref,...parts)=>{
        const m=mate(ref);
        m.l.splice(m.l.indexOf(m.r),1,...parts);
      };
      replace(first,head,{...left},before);
      replace(last,after,tail);
      replace(right,inverse(after),inverse(before));
      outer.splice(i,2,inverse(head),inverse(tail));
      f.loops=f.loops.filter(l=>l!==hole);
      f.outer=f.loops.indexOf(outer);
      changed++;
      break;
    }
  }
  return changed;
}
