import {dot,sub,cross} from './fit.js';

// Arco racional cuadrático exacto. No extender el dominio por la costura.
function arc(angles) {
  angles.sort((a,b)=>a-b);
  const tau=2*Math.PI;
  let gap=tau+angles[0]-angles.at(-1),start=angles[0];
  for(let i=1;i<angles.length;i++){
    const d=angles[i]-angles[i-1];
    if(d>gap){gap=d;start=angles[i]}
  }
  const span=tau-gap;
  if(!(span>1e-5 && span<1.2*Math.PI))return null;
  const margin=Math.min(.06,span*.15);
  start-=margin;
  const n=Math.ceil((span+2*margin)/(Math.PI/2)),step=(span+2*margin)/n;
  const poles=[],knots=[],mult=[];
  for(let i=0;i<=2*n;i++){
    const t=start+step*i/2,w=i%2?Math.cos(step/2):1;
    poles.push([Math.cos(t)/w,Math.sin(t)/w,w]);
    if(i%2===0){knots.push(i/2);mult.push(i===0||i===2*n?3:2)}
  }
  return {poles,knots,mult};
}
export function localTorus({a,c,R,r},x,points){
  if(!(r>0 && r<.98*R) || points.length<4)return null;
  const y=cross(a,x),us=[],vs=[];
  for(const p of points){
    const d=sub(p,c),dx=dot(d,x),dy=dot(d,y),h=dot(d,a);
    us.push(Math.atan2(dy,dx));
    vs.push(Math.atan2(h,Math.hypot(dx,dy)-R));
  }
  const u=arc(us),v=arc(vs);
  if(!u||!v)return null;
  const grid=u.poles.map(([co,si,w])=>v.poles.map(([cv,sv,z])=>({
    p:c.map((b,i)=>b+(R+r*cv)*(co*x[i]+si*y[i])+r*sv*a[i]),weight:w*z
  })));
  return {u,v,grid};
}
