import {inferOperations,rebuild} from '../core/operations.js';
import {inferLathe} from '../core/lathe.js';
import {inspect} from '../core/inspection.js';
import {auditText,remesh} from './quality.js';

// Sólo operaciones verificables sobre toda la pieza. Los demás casos continúan
// por el reconocedor de regiones. No inferir redondeos a partir de chaflanes.
export function directPlan(mesh,options={}){
  if(mesh.open||mesh.nonManifold||mesh.flipped||mesh.repairs||mesh.dropped||
     !(mesh.volume>0)||mesh.nt>160000||options.dump||options.facetRegions||options.tolFactor)return;
  const plan=inferOperations(mesh)||inferLathe(mesh);
  if(!plan || !(plan.tube||plan.profile||(!plan.finish && plan.cuts.length && plan.sag<=.049)))return;
  if(plan.tube && plan.sag>.2)return;
  return plan;
}

export async function direct(mesh,engine,options){
  const plan=options.preview?options.preview.plan:directPlan(mesh,options);
  if(!plan)return;
  options.onStatus?.('Reconstruyendo operaciones CAD…');
  const oc=await engine(),step=rebuild(oc,plan);
  let audit;
  const {solids,faces,types,volume,area,deviation}=await inspect(oc,step,mesh,options.parallel,shape=>{
    try{audit=remesh(oc,shape,.08,.35)}catch{ /* Reintentar con otro lector. */ }
  });
  const {affected,...distances}=deviation;
  const coarse=plan.tube&&plan.sag>.049;
  const angle=coarse?2*Math.PI/plan.stock.segments:0;
  const limit=coarse?Math.min(.03,angle/Math.sin(angle)-1+.0002):.02;
  if(solids!==1 || Math.abs(volume/mesh.volume-1)>limit || Math.abs(area/mesh.area-1)>.02 ||
     !(distances.max<=Math.max(.05,plan.sag+.006)&&distances.forward.vertexMax<.012))return;
  audit??=auditText(oc,step);
  if(!audit.ok||audit.faces!==faces)return;
  const warnings=distances.max>.05?['Tubo circular inferido. Diferencia muestreada de '+distances.max.toFixed(3)+' mm. Revisa las cotas.']:[];
  return {mesh,step,check:{valid:true,volume,area,bad:new Set()},report:{
    faces,types,solids,volume:mesh.volume,area:mesh.area,checkedVolume:volume,checkedArea:area,
    triangles:mesh.nt,curves:{},rounds:0,demoted:0,reconstructed:true,operations:plan,
    audit,warnings,deviation:distances}};
}
