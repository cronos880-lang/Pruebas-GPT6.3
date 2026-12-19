import {add,sub,mul,unit,dot,norm} from './fit.js';

// Sustituir solo poligonales compartidas. Cada tramo sigue siendo recto.
// La multiplicidad tres mantiene la esquina en cada nudo interior.
export function chainEdges({faces,edges,vertices},{extended=false}={}){
  const uses=edges.map(()=>[]),incident=vertices.map(()=>new Set());
  for(const face of faces)for(const loop of face.loops)for(const {edge} of loop){
    uses[edge].push({face,loop});
    const {v0,v1}=edges[edge];
    incident[v0].add(edge);
    incident[v1].add(edge);
  }
  const eligible=f=>extended||f.S.type==="cone"||f.S.type==="cylinder";
  const start=r=>edges[r.edge][r.forward?'v0':'v1'];
  const end=r=>edges[r.edge][r.forward?'v1':'v0'];
  let saved=0;
  for(const face of faces)for(const loop of face.loops){
    if(!eligible(face))continue;
    function neighbour({edge}){
      const e=edges[edge];
      if(!e.poly||e.curve.type!=='line'||uses[edge]?.length!==2)return;
      return uses[edge].find(u=>u.face!==face&&eligible(u.face))?.loop;
    }
    for(let i=0;i<loop.length;i++){
      const r=loop[i],other=neighbour(r);
      if(!other)continue;
      let j=other.findIndex(s=>s.edge===r.edge);
      if(j<0||other[j].forward===r.forward)continue;
      const ids=[start(r),end(r)];
      for(let k=i+1;k<loop.length&&j>0;k++){
        const s=loop[k],back=other[j-1];
        if(neighbour(s)!==other||back.edge!==s.edge||back.forward===s.forward||
           incident[start(s)].size!==2||ids.at(-1)!==start(s))break;
        const a=sub(vertices[start(s)],vertices[ids.at(-2)]);
        const b=sub(vertices[end(s)],vertices[start(s)]);
        if(!(dot(unit(a),unit(b))>=.97))break;
        ids.push(end(s));
        j--;
      }
      const n=ids.length-1;
      if(n<(extended?3:4)||n+2>Math.min(loop.length,other.length)||ids.at(-1)===ids[0])continue;
      const ctrl=[vertices[ids[0]]],mults=[4],knots=[0];
      for(let k=0;k<n;k++){
        const a=vertices[ids[k]],b=vertices[ids[k+1]],d=sub(b,a),len=norm(d);
        const t=mul(unit(d),len/3);
        ctrl.push(add(a,t),sub(b,t),b);
        knots.push(knots.at(-1)+len);
        mults.push(k===n-1?4:3);
      }
      if(knots.some((v,k)=>k&&!(v>knots[k-1])))continue;
      const edge=edges.length;
      edges.push({v0:ids[0],v1:ids[n],curve:{type:'bspline',degree:3,knots,mults,ctrl}});
      loop.splice(i,n,{edge,forward:true});
      other.splice(j,n,{edge,forward:false});
      saved+=n-1;
    }
  }
  return saved;
}
