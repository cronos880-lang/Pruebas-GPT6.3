import {loadWasm} from './wasm.js';
// Conversión STL -> STEP en un Worker: reconoce superficies analíticas (planos,
// cilindros, conos, esferas, toros, superficies extruidas y superficies libres B-spline), escribe el STEP y lo valida
// con Open CASCADE. Recibe el STL tal cual (binario o ASCII) o las posiciones ya leídas.
import initOpenCascade from './vendor/replicad_single.js';
import { engineFor } from './engine.js';
import { parseSTL } from './core/mesh.js';

export const MAX_TRIANGLES = 1000000;
const NAMES = { plane: ['plano', 'planos'], cylinder: ['cilindro', 'cilindros'], cone: ['cono', 'conos'], sphere: ['esfera', 'esferas'], torus: ['toro', 'toros'], extrusion: ['superficie extruida', 'superficies extruidas'], bspline: ['superficie libre (B-spline)', 'superficies libres (B-spline)'] };

function summary(report) {
  const parts = Object.keys(NAMES).filter(k => report.types[k]).map(k => `${report.types[k]} ${NAMES[k][report.types[k] === 1 ? 0 : 1]}`);
  let text = `${report.triangles.toLocaleString('es-ES')} triángulos → ${report.faces.toLocaleString('es-ES')} caras (${parts.join(', ')}).`;
  if (report.repairs) text += ' Se reparó la malla antes de convertir.';
  if (report.freeform) text += ' Pieza con formas libres: se ha convertido con caras planas exactas (correcta, pero no editable como superficies).';
  else if (report.demoted) text += ' Algunas zonas se dejaron con caras planas.';
  if(report.rings)text+=' Se reconstruyeron bandas cilíndricas. Comprueba los diámetros.';
  if(report.refined)text+=' Se refinó el ajuste de las curvas.';
  const plan=report.operations;
  if(plan?.profile)text+=' Revolución de perfil.';
  if(plan?.finish)text+=' Acabado de '+plan.finish.kind+' de '+plan.finish.radius.toFixed(3)+' mm.';
  if(plan?.cuts?.length)text+=' '+plan.cuts.length+' cortes reconocidos.';
  if(plan?.patterns?.length)text+=' Patrón '+plan.patterns[0].type+'.';
  if(report.deviation && report.deviation.max<=.05)text+=' Diferencia muestreada ≤ '+(Math.ceil(report.deviation.max*1000)/1000).toFixed(3)+' mm.';
  return (report.warnings?.length?'⚠ '+report.warnings.join(' ')+' ':'')+text;
}

async function parallel(a,b){
  const {directed}=await import('./core/distance.js');
  const simple=()=>[directed(a,b),directed(b,a)];
  if(!self.Worker||navigator.hardwareConcurrency<3||a.T.length+b.T.length<48000||a.T.length>1200000)return simple();
  let worker;
  try{
    worker=new Worker(new URL('./distance-worker.js',import.meta.url),{type:'module'});
    const back=new Promise((resolve,reject)=>{
      worker.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data.result);
      worker.onerror=e=>{e.preventDefault();reject(Error('Medición en serie'))};
      worker.postMessage({a:b,b:{V:a.V,T:a.T}});
    });
    return [directed(a,b),await back];
  }catch{return simple()}finally{worker?.terminate()}
}

// Avance aproximado de cada fase, para la barra de progreso.
function percentOf(status) {
  const round = /intento (\d+)/.exec(status);
  if (round) return Math.min(85, 55 + 5 * +round[1]);
  const table = [['Cargando el motor', 2], ['Analizando', 5], ['Reconociendo', 15], ['Reconstruyendo', 35], ['Midiendo', 95], ['Construyendo', 35], ['Comprobando', 55], ['Reintentando', 70], ['Usando caras planas', 85], ['Escribiendo el STEP', 92]];
  for (const [key, value] of table) if (status.startsWith(key)) return value;
  return null;
}
const post = status => self.postMessage({ status, percent: percentOf(status) });

function init(wasm){
  return new Promise((resolve,reject)=>{
    initOpenCascade({
      instantiateWasm(imports,done){
        WebAssembly.instantiate(wasm,imports).then(i=>done(i,wasm)).catch(reject);
        return {};
      },
      print:()=>{},printErr:()=>{}
    }).then(resolve,reject);
  });
}
let warm=null,preparing=null,preview=null;
function sameBytes(a,b){
  if(!a||!b||a.byteLength!==b.byteLength)return false;
  const x=new Uint8Array(a),y=new Uint8Array(b);
  for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
  return true;
}
self.onmessage = async ({ data }) => {
  if(data.prepare){
    if(data.triangles){
      preview=null;
      if(data.stl&&data.stl.byteLength<=8*1024*1024&&data.triangles<=20000){
        const item={bytes:data.stl};
        preview=item;
        item.job=import('./c17/convert.js').then(({recognize})=>{
          if(preview!==item&&!item.claimed)return null;
          return recognize(parseSTL(item.bytes));
        }).catch(()=>null);
      }else engineFor(data.triangles).catch(()=>{});
    }
    if(data.wasm&&!warm&&!preparing)preparing=init(data.wasm).catch(()=>null);
    return;
  }
  try {
    const scale = { mm: 1, cm: 10, in: 25.4 }[data.units || 'mm']; if (!scale) throw new Error('Unidad no válida.');
    const item=preview;
    preview=null;
    const match=item&&scale===1&&!data.experimental&&sameBytes(item.bytes,data.stl);
    if(match)item.claimed=true;
    const analysis=match?await item.job:null;
    const positions=analysis?.positions??(data.stl?parseSTL(data.stl):new Float32Array(data.positions));
    if (!positions.length || positions.length % 9 || positions.length > MAX_TRIANGLES * 9) throw new Error(`STL vacío o superior a ${MAX_TRIANGLES.toLocaleString('es-ES')} triángulos.`);
    post('Cargando el motor CAD (7 MB comprimidos)…');
    // El WebAssembly se compila una vez; cada motor nuevo reutiliza el módulo compilado.
    const [wasm,selected] = await Promise.all([data.wasm || loadWasm(),engineFor(positions.length/9,data.experimental===true)]);
    let instance=null,calls=0,verified=null;
    const engine=async()=>{
      calls++;
      verified=null;
      const cached=warm||await preparing;
      warm=preparing=null;
      instance=cached||await init(wasm);
      return instance;
    };
    const onVerifiedExport=(kernel,report)=>{
      if(kernel===instance)verified=report;
    };
    const result = await selected.convert(positions, engine, { scale, preview:analysis, name: data.name || 'pieza', onStatus: post, parallel, onVerifiedExport });
    const bytes = new TextEncoder().encode(result.step);
    // Una reparación puede abrir varios motores. Reutilizar el último solo
    // si releyó la exportación elegida y no intervino en intentos anteriores.
    const simple=calls===1 && !result.report.rounds && !result.report.demoted;
    const finalOnly=verified===result.report && result.report.reexported && bytes.length<=2000000;
    // Las correcciones de contornos que no degradaron superficies
    // también pueden conservar la instancia si no hubo que reiniciarla.
    const corrected=calls===1&&result.report.reexported&&result.report.rounds<=3&&
      !result.report.demoted&&!result.report.freeform&&result.check?.valid&&
      !result.check.bad.size&&bytes.length<=2000000;
    const reusable=selected.name==='G8' && (simple||finalOnly||corrected) &&
      result.report.audit?.ok && positions.length<=9*40000;
    warm=reusable?instance:null;
    self.postMessage({ reusable, recognized:!!analysis, result: bytes.buffer, summary: selected.name+" · "+summary(result.report), report: result.report }, [bytes.buffer]);
  } catch (error) {
    self.postMessage({ error: typeof error === 'number' ? 'El motor CAD rechazó esta geometría.' : error.message || String(error) });
  }
};
