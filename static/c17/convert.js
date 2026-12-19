import {joinStrips} from './strips.js';
import {chainEdges} from './chains.js';
import {rebuildContours} from './contour.js';
import {repairTrims} from './trim.js';
import {recoverDraft} from './draft.js';
import {recoverChamfers} from "./chamfer.js";
import {joinTriangles} from './quads.js';
import {fairEdges} from './fair.js';
import {planarRegions} from '../core/guard.js';
import {direct,directPlan} from './direct.js';
import {recoverSkin} from './skin.js';
import {auditText,missingMesh} from './quality.js';
import { recoverRings } from './rings.js';
import { dist } from './fit.js';
// Conversión completa: posiciones STL -> texto STEP con superficies analíticas.
import { toBspline } from './freeform.js';
import { buildMesh, components, dropFlatComponents, finishMesh } from './mesh.js';
import { segment, demote, mergeSameSurfaces, splitRegion, defaultTolerance } from './segment.js';
import { buildBrep } from './brep.js';
import { writeStep } from './step.js';
import { validate, reexport } from './validate.js';
import { findExtrusions } from './extrude.js';
import { regularize } from './regularize.js';
import { exactFacetJoins } from './seam.js';
import { recoverFacets, fitSimple } from './recover.js';

// Dividir caras que fallan: desactivado (en el chasis un trozo de toro se interpretaba al revés).
const SPLIT_FACES = !!globalThis.process?.env?.SPLIT_FACES;
const LOOSEAREA = !!globalThis.process?.env?.LOOSEAREA, LOOSETRI = Number(globalThis.process?.env?.LOOSETRI ?? 3);
const EDGE_LIMIT = Number(globalThis.process?.env?.EDGE_LIMIT) || 0.1; // mm (EDGE_LIMIT: solo pruebas)

/** Regiones curvas con alguna arista cuya desviación supera `limit`. */
function looseRegions(brep, prims, limit, regionArea = null, regionTriN = null) {
  const out = new Set();
  if (!regionArea || globalThis.process?.env?.LOOSEBOTH) {
    for (const f of brep.faces) {
      if (f.S.type === 'plane' || prims[f.region].facet) continue;
      if (f.loops.some(loop => loop.some(ref => brep.edges[ref.edge].dev > limit))) out.add(f.region);
    }
    return out;
  }
  // Por cada borde separado se degrada solo la cara curva más pequeña de las dos: las caras
  // grandes (el cuerpo de la pieza) se conservan y la zona problemática pasa a facetas exactas.
  const facesOf = new Map();
  for (const f of brep.faces) for (const loop of f.loops) for (const ref of loop) { const l = facesOf.get(ref.edge); if (l) l.push(f.region); else facesOf.set(ref.edge, [f.region]); }
  for (const [e, regs] of facesOf) {
    if (!(brep.edges[e].dev > limit)) continue;
    // Holgura que viene de un plano aplanado (vértices movidos a propósito): degradar la cara
    // curva vecina no la quita (seguiría frente a las facetas), así que no cuenta.
    if (!globalThis.process?.env?.NOFLATSKIP && regs.some(r => prims[r].S.type === 'plane' && prims[r].flattened && brep.edges[e].dev <= prims[r].flattened + 0.02)) continue;
    if (globalThis.process?.env?.DEBUGLOOSE) { const E = brep.edges[e]; console.log('holgura', E.dev.toFixed(3), E.poly ? 'poli' : E.curve.type, regs.map(r => r + ':' + prims[r].S.type).join(' '), brep.vertices[E.v0].map(x => x.toFixed(2)).join(','), brep.vertices[E.v1].map(x => x.toFixed(2)).join(',')); }
    const cand = regs.filter(r => prims[r].S.type !== 'plane' && !prims[r].facet);
    if (!cand.length) continue;
    cand.sort((a, b) => regionArea[a] - regionArea[b]);
    // Salvo que la menor tenga muchos más triángulos: cada uno pasaría a ser una cara plana.
    if (cand.length > 1 && regionTriN && !LOOSEAREA && regionTriN[cand[0]] > LOOSETRI * regionTriN[cand[1]]) cand.reverse();
    out.add(cand[0]);
  }
  return out;
}

/**
 * Toros que no son redondeos reales: el tubo es mucho mayor que la propia zona (ajustes de
 * superficies libres casi planas). Parasolid interpreta mal estas caras (llega a tomar el toro
 * entero), así que esas zonas pasan a facetas exactas.
 */
function oddTori(mesh, seg) {
  const { reg, prims } = seg, out = new Set(), lo = new Map(), hi = new Map();
  for (let t = 0; t < mesh.nt; t++) {
    const r = reg[t]; if (prims[r].S.type !== 'torus' || prims[r].facet) continue;
    let a = lo.get(r), b = hi.get(r); if (!a) { lo.set(r, a = [Infinity, Infinity, Infinity]); hi.set(r, b = [-Infinity, -Infinity, -Infinity]); }
    for (let k = 0; k < 3; k++) { const v = mesh.T[t * 3 + k]; for (let i = 0; i < 3; i++) { const x = mesh.V[v * 3 + i]; if (x < a[i]) a[i] = x; if (x > b[i]) b[i] = x; } }
  }
  const g0 = [Infinity, Infinity, Infinity], g1 = [-Infinity, -Infinity, -Infinity];
  for (let v = 0; v < mesh.nv; v++) for (let i = 0; i < 3; i++) { const x = mesh.V[v * 3 + i]; if (x < g0[i]) g0[i] = x; if (x > g1[i]) g1[i] = x; }
  const diag = Math.hypot(g1[0] - g0[0], g1[1] - g0[1], g1[2] - g0[2]);
  for (const [r, a] of lo) {
    const b = hi.get(r), size = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), S = prims[r].S;
    if ((S.r > 4 * size && S.R > 4 * size) || S.r > 0.3 * diag) out.add(r);
  }
  return out;
}

function prepare(positions, scale, onStatus, tolFactor = 1, allowRings = true, input = null) {
  onStatus('Analizando la malla…');
  let mesh = input ?? buildMesh(positions, scale);
  if (!mesh.open && !mesh.nonManifold) mesh = dropFlatComponents(mesh);
  if (!mesh.nt) throw new Error('STL vacío o no válido.');
  if (mesh.open || mesh.nonManifold) throw new Error('Se requiere una malla cerrada. Repara el STL antes de convertir.');
  if (mesh.flipped) throw new Error('La malla tiene triángulos con orientación incoherente.');
  if (mesh.volume < 0) {
    // Malla con todas las normales hacia dentro: invertir todos los triángulos.
    const T = mesh.T.slice(); for (let t = 0; t < mesh.nt; t++) { const b = T[t * 3 + 1]; T[t * 3 + 1] = T[t * 3 + 2]; T[t * 3 + 2] = b; }
    const repairs = mesh.repairs; mesh = finishMesh(mesh.V, T, mesh.dropped); mesh.repairs = { ...(repairs || {}), flipped: true };
  }
  if (!(mesh.volume > 1e-9 * mesh.diag ** 3)) throw new Error('El STL no encierra un volumen válido.');
  const comp = components(mesh);
  onStatus('Reconociendo superficies…');
  // Conservar los polígonos gruesos. Un tubo de pocos lados puede ser
  // intencional y redondearlo puede desplazar las paredes varias décimas.
  const flat=planarRegions(mesh,defaultTolerance(mesh),32,18);
  if(flat && flat.prims.every(Boolean) && flat.prims.length*2<=mesh.nt)
    return {mesh,comp,seg:flat,rings:0,skin:0};
  const seg = segment(mesh, tolFactor !== 1 ? { tol: Math.min(0.06, defaultTolerance(mesh) * tolFactor) } : {});
  if (!globalThis.process?.env?.NORECOVER) recoverFacets(mesh, seg);
  const rejected=new Map();
  mergeSameSurfaces(mesh,seg,rejected);
  findExtrusions(mesh,seg);
  mergeSameSurfaces(mesh,seg,rejected);
  if (!globalThis.process?.env?.NOREG) regularize(mesh, seg);
  if (!globalThis.process?.env?.NOODDTORUS) {
    const odd = oddTori(mesh, seg);
    // Antes de pasar a facetas, probar la zona como cilindro, esfera o cono (p. ej. la pared de un
    // aro que el reconocedor tomó por un toro de tubo enorme).
    for (const r of [...odd]) {
      const comp = []; for (let t = 0; t < mesh.nt; t++) if (seg.reg[t] === r) comp.push(t);
      const fit = fitSimple(mesh, comp, seg.tol);
      if (fit) { seg.prims[r] = { ...seg.prims[r], S: fit.S, sign: fit.sign, res: fit.w }; odd.delete(r); }
    }
    // Y si no, como superficie B-spline.
    for (const r of toBspline(mesh, seg, odd)) odd.delete(r);
    if (odd.size) demote(mesh, seg, odd);
  }
  recoverChamfers(mesh,seg);
  const skin=allowRings ? recoverSkin(mesh,seg) : 0;
  const rings = allowRings ? recoverRings(mesh,seg) : 0;
  return { mesh, comp, seg, rings, skin };
}

function build(state, name, polyFaces) {
  const { mesh, comp, seg } = state;
  const moved = globalThis.process?.env?.NOJOIN ? null : exactFacetJoins(mesh, seg);
  const brep = buildBrep(mesh, seg, comp, { polyFaces, polyGap: state.polyGap, move: state.move, moved, dense: state.dense });
  let dev = 0; for (const e of brep.edges) if (!e.poly) dev = Math.max(dev, e.dev);
  const step = writeStep(brep, name, Math.max(1e-6, Math.min(dev, 1e-2)));
  const types = {}; for (const f of brep.faces) if (f.loops.length) types[f.S.type] = (types[f.S.type] || 0) + 1;
  const curves = {}; for (const e of brep.edges) curves[e.poly ? 'poly' : e.curve.type] = (curves[e.poly ? 'poly' : e.curve.type] || 0) + 1;
  const faces = brep.faces.filter(f => f.loops.length).length;
  return { step, brep, report: { triangles: mesh.nt, faces, types, curves, edgeDeviation: dev, volume: mesh.volume, area: mesh.area, tolerance: seg.tol } };
}

/** Conversión sin validar (para pruebas y diagnóstico). */
export function convert(positions, { scale = 1, name = 'pieza', onStatus = () => {} } = {}) {
  const state = prepare(positions, scale, onStatus);
  onStatus('Construyendo el sólido…');
  return { ...build(state, name, new Set()), ...state };
}

function initialAdjustment(input){
  const size=Array.from(input.max,(v,i)=>v-input.min[i]).sort((a,b)=>a-b);
  let factor=1;
  if(input.repairs?.split && input.nt<5000)factor=.87;
  if(input.repairs?.collapsed && input.nt>50000 && size[2]>3*size[1])factor=.72;
  // En piezas grandes el umbral proporcional a la diagonal puede
  // absorber redondeos pequeños. Probar primero el ajuste fino, sin
  // repetir la segmentación si ya da un sólido analítico completo.
  const fine=factor===1&&!input.repairs&&input.nt<=50000&&input.diag>=200;
  if(fine)factor=.75;
  return {factor,fine};
}

// Solo reconocimiento local de la malla. No se crea un sólido ni se
// escribe un STEP hasta que el usuario inicia la conversión.
export function recognize(positions){
  if(positions.length<9*32||positions.length>9*20000)return null;
  const input=buildMesh(positions,1);
  const plan=directPlan(input);
  const {factor,fine}=initialAdjustment(input);
  const state=plan?null:prepare(positions,1,()=>{},factor,!fine,input);
  return {input,plan,state,factor,rings:!fine,positions};
}

/**
 * Conversión validada con Open CASCADE. Si alguna cara no es válida se degrada
 * primero a contornos poligonales y después a facetas planas, hasta obtener un
 * sólido válido que conserva el volumen.
 */
/**
 * `engine` es el motor Open CASCADE o una función que devuelve uno nuevo (promesa).
 * Con una función, en mallas grandes se usa un motor limpio en cada validación,
 * porque leer STEP enormes agota o corrompe la memoria del motor.
 */
export async function convertValidated(positions, engine, options = {}) {
  if(typeof engine==='function' && positions.length>=9*32 && positions.length<=9*160000){
    const preview=options.preview;
    if(preview&&(preview.positions!==positions||(options.scale??1)!==1||
       options.tolFactor||options.facetRegions||options.dump))options={...options,preview:null};
    const input=options.preview?.input??buildMesh(positions,options.scale??1);
    try{
      const result=await direct(input,engine,options);
      if(result)return result;
    }catch(error){options.trace?.({directError:String(error)})}
    options={...options,input};
    // Mallas reparadas con perfiles finos. Reducir el umbral de ajuste
    // antes de que las pequeñas transiciones se absorban en una sola cara.
    if(!options.tolFactor && !options.facetRegions && !options.dump){
      const {factor,fine}=initialAdjustment(input);
      if(factor!==1){
        try{
          const candidate=await attempt(positions,engine,{...options,tolFactor:factor,...(fine?{maxRounds:1,allowRings:false}:{})},1e-9,3);
          if(candidate.report.reexported && !candidate.report.freeform &&
             !candidate.rings && !candidate.skin && candidate.report.audit.ok){
            const r=candidate.report;
            if(!fine)return candidate;
            if(!r.demoted&&!r.rounds&&!r.curves.poly&&!r.types.bspline&&r.edgeDeviation<=.05){
              r.refined=true;
              return candidate;
            }
          }
        }catch(error){options.trace?.({adjustmentError:String(error)})}
      }
    }
  }
  // Primer intento: vértices llevados con decisión a la intersección exacta de sus caras.
  let first;
  try {
    first = await attempt(positions, engine, {...options,refineFirst:!options.tolFactor}, 1e-9, 3);
  } catch (error) {
    if (!error.ringConversion) throw error;
    first = await attempt(positions, engine, {...options,allowRings:false,refineFirst:!options.tolFactor}, 1e-9, 3);
  }
  if (first.rings || first.skin) {
    // Una corona poligonal puede ser intencionada. Si redondearla cambia
    // el volumen medido más del 0,5 %, repetir sin la reconstrucción.
    const closeRing=!first.rings || Math.abs(first.report.audit?.volume/first.mesh.volume-1)<=.005;
    if (closeRing && (!first.report.demoted || (first.skin && !first.rings && !first.report.freeform && !first.check.bad.size)) && first.report.reexported && first.check.valid) {
      first.report.rings = first.rings;
      first.report.skinTriangles = first.skin;
      return first;
    }
    first = await attempt(positions, engine, {...options,allowRings:false,refineFirst:!options.tolFactor}, 1e-9, 3);
  }
  // En mallas muy facetadas con superficies libres probar un ajuste más
  // fino antes de la segunda estrategia de movimiento de vértices.
  const a=first.report;
  if (!options.tolFactor && first.mesh.nt<=50000 && a.demoted && a.types.bspline &&
      a.types.plane>a.faces/2 && a.edgeDeviation>.05 && a.reexported) {
    try {
      const finer=await attempt(positions,engine,{...options,tolFactor:.8,
        allowRings:false,trace:null,dump:null},1e-9,3);
      if (betterFit(first,finer,true)) {
        finer.report.refined=true;
        return finer;
      }
    } catch { /* Continuar con el segundo intento habitual. */ }
  }
  // Si hubo que degradar caras, probar con vértices más cerca de la malla y quitando también
  // los puntos casi repetidos de los bordes poligonales, y quedarse con el mejor.
  if (!first.report.demoted || first.mesh.nt > 50000) return first;
  try {
    const second = await attempt(positions, engine, { ...options, trace: null, dump: null }, 0.002, 1);
    return second.report.faces < first.report.faces ? second : first;
  } catch { return first; }
}

async function attempt(positions, engine, { scale = 1, name = 'pieza', onStatus = () => {}, trace = null, maxRounds = Infinity, dump = null, tolFactor = 1, facetRegions = null, allowRings = true, input = null, preview = null, onVerifiedExport = null, refineFirst = false } = {}, polyGap = 1e-9, move = 1) {
  const factory = typeof engine === 'function' ? engine : null;
  let oc = factory ? await factory() : engine, fresh = true;
  const cache = {};
  let hasRings = false;
  function release() {
    cache.shape?.delete();
    cache.shape = cache.step = null;
  }
  try {
  const check_ = async (step, brep, regionArea) => {
    release();
    if (factory && !fresh) { onStatus('Preparando el motor CAD…'); oc = await factory(); }
    fresh = false;
    const r = validate(oc, step, brep, regionArea, { volume: mesh.volume, area: mesh.area }, cache);
    // Tras un fallo interno el motor queda inutilizable: pedir uno nuevo la próxima vez.
    if (!factory || !(r.error || mesh_.nt > 50000)) fresh = true;
    return r;
  };
  let mesh_ = { nt: 0 };
  const cached=preview?.state&&preview.factor===tolFactor&&preview.rings===allowRings;
  const state=cached?preview.state:prepare(positions,scale,onStatus,tolFactor,allowRings,input);
  if(cached)preview.state=null; // Una ronda modifica la segmentación.
  state.polyGap = polyGap; state.move = move; state.dense = new Set(); state.denseTried = new Set();
  hasRings = !!(state.rings||state.skin);
  const { mesh, seg } = state; mesh_ = mesh;
  // Solo para diagnóstico: pasar a facetas desde el principio las regiones indicadas.
  if (facetRegions) { const sel = new Set(); seg.prims.forEach((p, i) => { if (facetRegions(p, i)) sel.add(i); }); if (sel.size) demote(mesh, seg, sel); }
  const polyFaces = new Set(); let demoted = 0, rounds = 0, good = null;
  // En mallas grandes cada ronda es cara: las caras defectuosas pasan directamente a facetas.
  const big = mesh.nt > 50000;
  for (; rounds < Math.min(maxRounds, big ? 10 : 7); rounds++) {
    onStatus(rounds ? `Corrigiendo caras problemáticas (intento ${rounds})…` : 'Construyendo el sólido…');
    const t0 = performance.now();
    const out = build(state, name, polyFaces);
    const regionArea = new Float64Array(seg.prims.length);
    for (let t = 0; t < mesh.nt; t++) regionArea[seg.reg[t]] += mesh.A[t];
    onStatus('Comprobando el sólido…');
    // Una esquina que invierte el sentido del contorno puede dejar sin
    // malla una extrusión aunque el validador acepte el sólido original.
    // Probar primero la reparación, conservando el original como reserva.
    const r=out.report;
    if(factory&&!rounds&&!hasRings&&!dump&&!big&&mesh.repairs?.collapsed&&
       r.types.extrusion&&r.curves.poly&&r.curves.bspline&&!r.types.bspline&&
       !r.types.torus&&r.edgeDeviation<=.05){
      try{
        const b=rebuildContours(out.brep);
        if(b?.recovery.corners&&!b.recovery.removed&&!b.recovery.rims&&
           !looseRegions(out.brep,seg.prims,EDGE_LIMIT,regionArea).size){
          const text=writeStep(b,name);
          const test=await check_(text,b,regionArea);
          const close=a=>Math.abs(a.volume/mesh.volume-1)<.01&&Math.abs(a.area/mesh.area-1)<.01;
          if(test.valid&&test.faces===r.faces&&!test.bad.size&&close(test)&&cache.shape&&cache.step===text){
            const report={...r,rounds,demoted,repairs:mesh.repairs,contours:b.recovery};
            const step=reexport(oc,text,cache.shape,report,{fine:true});
            const a=report.audit;
            const expected=b.shells.filter(s=>s.faces.length&&!(s.parent>=0)).length;
            if(step&&a?.ok&&a.faces===r.faces&&a.solids===expected&&close(a)){
              const fineAudit=report.fineAudit??auditText(oc,step,.035,.15);
              if(fineAudit.ok&&fineAudit.solids===expected&&fineAudit.faces===a.faces&&close(fineAudit)){
                Object.assign(report,{types:a.types,checkedVolume:a.volume,reexported:true,fineAudit,
                  warnings:['Contornos reconstruidos. Comprueba los cortes antes de imprimir.']});
                return {...state,step,brep:b,check:test,report,rounds};
              }
            }
          }
          fresh=false;
        }
      }catch(error){fresh=false;trace?.({cornerError:String(error)})}
    }
    if (dump) dump(rounds, out.step);
    const check = await check_(out.step, out.brep, regionArea);
    // Holguras: una cara curva cuyos bordes se separan de la superficie más de lo que
    // admiten otros programas CAD (Onshape/Parasolid) se trata como defectuosa.
    const regionTriN = new Float64Array(seg.prims.length);
    for (let t = 0; t < mesh.nt; t++) regionTriN[seg.reg[t]]++;
    for (const r of looseRegions(out.brep, seg.prims, EDGE_LIMIT, regionArea, regionTriN)) { check.bad.add(r); if (!check.reason.has(r)) check.reason.set(r, 'holgura'); }
    const volumeOk = Math.abs(check.volume - mesh.volume) <= 0.02 * Math.abs(mesh.volume);
    // Volumen descuadrado sin caras señaladas: las de mayor diferencia de área (no facetas).
    if (!volumeOk && check.valid && !check.bad.size && check.mismatch && !globalThis.process?.env?.NOMISMATCH) {
      for (const [r] of check.mismatch.filter(([r]) => !seg.prims[r].facet).slice(0, 3)) { check.bad.add(r); check.reason.set(r, 'area'); }
    }
    const areaOk = Math.abs(check.area - mesh.area) <= 0.02 * mesh.area;
    const solid = check.valid && volumeOk && areaOk;
    if (trace) trace({ round: rounds, ms: Math.round(performance.now() - t0), valid: check.valid, readable: check.readable, faces: check.faces, mine: out.report.faces, unmatched: check.unmatched, free: check.free, bad: [...check.bad].slice(0, 12), nbad: check.bad.size, vol: +(check.volume / mesh.volume).toFixed(4), area: +(check.area / mesh.area).toFixed(4), error: check.error, why: (check.why || []).slice(0, 6).map(w => w.concat(seg.prims[w[0]].S.type)), mm: (check.mismatch || []).slice(0, 8).map(([r, d]) => [r, seg.prims[r].S.type, +d.toFixed(1)]), kinds: (() => { const k = {}; for (const r of check.bad) { const key = (seg.prims[r].facet ? 'faceta' : seg.prims[r].S.type) + ':' + (check.reason.get(r) || '?'); k[key] = (k[key] || 0) + 1; } return k; })() });
    if (solid && (!good || check.bad.size <= good.check.bad.size)) good = { ...out, check, rounds };
    // Las facetas ya no se pueden degradar más: si solo quedan facetas señaladas en un sólido válido, se acepta.
    const pending = [...check.bad].filter(r => !seg.prims[r].facet);
    if (solid && !pending.length) { if (!good || good.check.bad.size) good = { ...out, check, rounds }; break; }
    // Caras a degradar: las señaladas o, si el fallo es global, todas las que aún no son facetas.
    let bad = [...check.bad];
    if (!bad.length) bad = seg.prims.map((p, i) => i).filter(i => !(polyFaces.has(i) && seg.prims[i].facet));
    const toDemote = new Set(); let progress = false, neighbours = null;
    const triCount = new Map(); for (let t = 0; t < mesh.nt; t++) triCount.set(seg.reg[t], (triCount.get(seg.reg[t]) || 0) + 1);
    const regionTris = r => triCount.get(r) || 0;
    // Dos caras vecinas con el área disparatada a la vez: suele fallar solo una (p. ej. una franja
    // que se estrecha hasta anchura cero junto a un redondeo). Si una es mucho mayor, se
    // actúa antes sobre la menor.
    const wait = new Set();
    if (!globalThis.process?.env?.NOAREAWAIT) {
      const areaBad = new Set(bad.filter(r => check.reason.get(r) === 'area' && !seg.prims[r].facet));
      if (areaBad.size > 1) for (let h = 0; h < mesh.nt * 3; h++) {
        const a = seg.reg[(h / 3) | 0], b = seg.reg[(mesh.adj[h] / 3) | 0];
        if (a !== b && areaBad.has(a) && areaBad.has(b) && regionTris(a) >= 500 && regionTris(a) >= 3 * regionTris(b)) wait.add(a);
      }
    }
    for (const r of bad) {
      if (wait.has(r)) { progress = true; continue; }
      const gross = check.gross && check.gross.has(r) && !seg.prims[r].facet && seg.prims[r].S.type !== 'plane';
      // Redondeos pequeños (toros, esferas) defectuosos: facetas directamente. Las superficies
      // grandes solo pasan a facetas tras fallar también con contorno poligonal.
      const small = !seg.prims[r].facet && regionArea[r] < 0.01 * mesh.area && (seg.prims[r].S.type === 'torus' || seg.prims[r].S.type === 'sphere');
      const revol = ['torus', 'cylinder', 'cone'].includes(seg.prims[r].S.type) && !seg.prims[r].facet;
      if (seg.prims[r].alt && !seg.prims[r].facet && ['cara', 'area'].includes(check.reason.get(r))) {
        // Superficie libre prolongada que falla: probar la superficie sin prolongar.
        seg.prims[r] = { ...seg.prims[r], S: seg.prims[r].alt, alt: null }; progress = true;
      }
      else if (seg.prims[r].S.type === 'bspline' && !seg.prims[r].facet && check.reason.get(r) === 'holgura' && !state.denseTried.has(r) && !globalThis.process?.env?.NODENSERETRY) {
        // Superficie libre con holgura junto a un plano: antes de degradarla, refinar sus aristas.
        state.dense.add(r); state.denseTried.add(r); progress = true;
      }
      else if (state.dense.has(r) && check.reason.get(r) !== 'holgura') {
        // El refinado la estropeó: se deshace.
        state.dense.delete(r); progress = true;
      }
      else if (revol && check.reason.get(r) === 'cara' && !seg.prims[r].seamTried) {
        // 0.º Costura de la superficie al lado opuesto de la cara (contorno que se cruzaba).
        seg.prims[r] = { ...seg.prims[r], seamAway: true, seamTried: true }; progress = true;
      }
      else if (SPLIT_FACES && revol && check.reason.get(r) === 'cara' && (seg.prims[r].split || 0) < 3 && regionTris(r) >= 40) {
        // 0.º bis: dividir la cara en partes más simples sobre la misma superficie.
        splitRegion(mesh, seg, r); progress = true;
      }
      else if (gross || small) { polyFaces.add(r); toDemote.add(r); }                                    // área disparatada: facetas ya
      else if (!polyFaces.has(r)) { polyFaces.add(r); progress = true; }                  // 1.º contorno poligonal
      else if (!seg.prims[r].facet) toDemote.add(r);   // 2.º facetas planas
      else {
        // Una faceta que sigue fallando: degradar las caras vecinas que aún no son facetas.
        if (!neighbours) {
          neighbours = new Map();
          for (let h = 0; h < mesh.nt * 3; h++) {
            const a = seg.reg[(h / 3) | 0], b = seg.reg[(mesh.adj[h] / 3) | 0];
            if (a !== b) (neighbours.get(a) || neighbours.set(a, new Set()).get(a)).add(b);
          }
        }
        for (const q of neighbours.get(r) || []) if (!seg.prims[q].facet) { if (!polyFaces.has(q)) polyFaces.add(q); else toDemote.add(q); progress = true; }
      }
    }
    // Antes de pasar a facetas, las zonas curvas defectuosas se prueban como una cara B-spline.
    if (toDemote.size) {
      const cand = new Set([...toDemote].filter(r => !seg.prims[r].facet && seg.prims[r].S.type !== 'bspline'));
      const covered = toBspline(mesh, seg, cand);
      if (covered.size) { for (const r of covered) toDemote.delete(r); progress = true; if (trace) trace({ bspline: covered.size }); }
    }
    if (toDemote.size) {
      if (trace) { const cnt = new Map(); for (let t = 0; t < mesh.nt; t++) if (toDemote.has(seg.reg[t])) cnt.set(seg.reg[t], (cnt.get(seg.reg[t]) || 0) + 1); trace({ degradadas: [...cnt].map(([r, n]) => `${seg.prims[r].S.type}:${n}tri:${(check.reason.get(r) || '')}`) }); }
      progress = true; demoted += demote(mesh, seg, toDemote);
      for (let i = 0; i < seg.prims.length; i++) if (seg.prims[i].facet) polyFaces.add(i);
    }
    if (!progress) break;
  }
  let fallbackGood = null;
  // Red de seguridad para piezas de formas libres: si una parte importante de la superficie
  // quedó sin reconocer (más del 15 %), la mezcla de caras reconocidas y zonas planas es la que
  // Onshape (Parasolid) importa mal; mejor todo en facetas exactas, correcto aunque no editable.
  // Las piezas mecánicas de prueba no pasan del 7 %.
  const FREEFORM = Number(globalThis.process?.env?.FREEFORM) || 0.15;
  let freeform = false;
  if (good) {
    let facetArea = 0; for (let t = 0; t < mesh.nt; t++) if (seg.prims[seg.reg[t]].facet) facetArea += mesh.A[t];
    const curved = good.brep.faces.filter(f => f.loops.length && f.S.type !== 'plane').length;
    if (curved && facetArea > FREEFORM * mesh.area) { fallbackGood = good; good = null; freeform = true; onStatus('Pieza con formas libres: usando caras planas exactas…'); }
  }
  if (!good) {
    // Último recurso: todo el sólido con facetas planas (como una conversión facetada clásica).
    onStatus('Usando caras planas en toda la pieza…');
    const all = new Set(seg.prims.map((p, i) => i));
    demoted += demote(mesh, seg, all);
    const every = new Set(seg.prims.map((p, i) => i));
    const out = build(state, name, every);
    const regionArea = new Float64Array(seg.prims.length);
    for (let t = 0; t < mesh.nt; t++) regionArea[seg.reg[t]] += mesh.A[t];
    const check = await check_(out.step, out.brep, regionArea);
    if (trace) trace({ round: 'facetas', valid: check.valid, vol: +(check.volume / mesh.volume).toFixed(4), area: +(check.area / mesh.area).toFixed(4), nbad: check.bad.size, error: check.error });
    if (check.valid && Math.abs(check.volume - mesh.volume) <= 0.02 * Math.abs(mesh.volume)) good = { ...out, check, rounds };
  }
  // Si el facetado completo no sale válido, se conserva el resultado anterior, que sí lo era.
  if (!good) good = fallbackGood;
  if (!good) throw new Error('No se pudo obtener un sólido válido a partir de este STL.');
  const last = good; rounds = good.rounds;
  last.report.rounds = rounds; last.report.demoted = demoted;
  if (freeform && last !== fallbackGood) last.report.freeform = true;
  if (mesh.repairs) last.report.repairs = mesh.repairs;
  last.report.checkedVolume = last.check.volume;
  // Comparar el ajuste con el sólido ya validado antes de reescribirlo.
  // El candidato se exporta y se audita por completo. Si no gana, la
  // primera forma sigue disponible en su propia instancia del motor.
  if(refineFirst&&factory&&!hasRings&&!facetRegions&&!dump&&mesh.nt<=50000&&
     !rounds&&!demoted&&!last.report.freeform&&last.report.edgeDeviation>.05&&
     !last.report.curves.poly&&!last.report.types.bspline){
    try{
      const next=await attempt(positions,engine,{scale,name,onStatus,input,onVerifiedExport,
        tolFactor:.75,maxRounds:1,allowRings:false},1e-9,3);
      if(betterFit({...last,...state},next)){
        next.report.refined=true;
        return next;
      }
    }catch(error){trace?.({refinementError:String(error)})}
  }
  // STEP final escrito por el motor CAD (curvas de parámetros y costuras para otros CAD).
  onStatus('Escribiendo el STEP final…');
  // Si ganó una ronda anterior, releerla. Igual que en C17, si la reescritura
  // no es válida, conservar el STEP original ya validado sin repetir el fallo.
  // La unión de facetas es opcional. Probar los bytes finales antes de
  // sustituir el resultado anterior, evitando cambiar el estado compartido.
  function revised(brep,kernel,unify=false,fine=false){
    const report={...last.report};
    const step=reexport(kernel,writeStep(brep,name),null,report,{unify,fine});
    if(fine&&(!report.fineAudit?.ok||report.fineAudit.solids!==report.audit?.solids))return null;
    const expected=brep.shells.filter(s=>s.faces.length&&!(s.parent>=0)).length;
    if(!step||!report.audit?.ok||report.audit.solids!==expected)return null;
    const {types,volume,area,faces}=report.audit;
    if(Math.abs(volume/last.check.volume-1)>.02||Math.abs(area/last.check.area-1)>.02)return null;
    Object.assign(report,{types,faces,checkedVolume:volume,reexported:true,joined:brep.joined||0});
    if(factory&&kernel!==oc)onVerifiedExport?.(kernel,report);
    return {...last,...state,step,brep,report};
  }
  // Mantener los redondeos como superficies CAD analíticas si el recorte
  // periódico es estable. Conservar el parche limitado en la ruta de rescate.
  const r=last.report;
  if(factory && r.types.torus && !r.types.bspline &&
     !r.freeform && !r.demoted && !rounds && !hasRings){
    try{
      const text=writeStep(last.brep,name,Math.max(1e-6,Math.min(r.edgeDeviation,1e-2)),{analyticTori:true});
      const report={...r},kernel=await factory();
      const step=reexport(kernel,text,null,report,{fine:true});
      const solids=last.brep.shells.filter(s=>s.faces.length&&!(s.parent>=0)).length;
      const matches=a=>a?.ok && a.solids===solids && a.faces===r.faces &&
        a.types.torus===r.types.torus && Math.abs(a.volume/last.check.volume-1)<.0001 &&
        Math.abs(a.area/last.check.area-1)<.0001;
      if(step && matches(report.audit) && matches(report.fineAudit)){
        Object.assign(report,{analyticTori:true,reexported:true,checkedVolume:report.audit.volume});
        onVerifiedExport?.(kernel,report);
        return {...last,...state,step,report};
      }
    }catch(error){trace?.({analyticError:String(error)})}
  }
  const combined=!last.report.freeform && last.report.types.plane>=16 &&
    last.report.faces<10000 && joinTriangles(last.brep);
  // Reducir las divisiones internas sin mover vértices. El resultado previo
  // queda disponible si la relectura o cualquiera de los mallados falla.
  async function compact(source,unify=false){
    if(!factory)return null;
    try{
      const strip=joinStrips(source);
      if(!strip && !source.arcs)return null;
      const base=strip||source;
      const copy={...base,edges:base.edges.slice(),
        faces:base.faces.map(f=>({...f,loops:f.loops.map(l=>l.slice())}))};
      const saved=unify?0:chainEdges(copy,{extended:true});
      if(!saved&&!strip)return null;
      const candidate=revised(copy,await factory(),unify,true);
      if(!candidate)return null;
      const {report}=candidate;
      report.strips=strip?.strips||0;
      report.groupedEdges=saved;
      return candidate;
    }catch(error){trace?.({compactError:String(error)});return null}
  }
  let attempted=false;
  async function recover(onlyCollapsed=false){
    if(attempted||last.report.freeform||!last.report.curves.bspline)return null;
    try{
      const candidate=rebuildContours(combined||last.brep,onlyCollapsed);
      if(!candidate)return null;
      attempted=true;
      let result=null;
      // Tras cerrar una cara colapsada con un borde compartido quedan
      // poligonales largas. Mantener el candidato original como reserva.
      if(factory&&candidate.recovery.removed&&candidate.recovery.rims){
        try{
          const grouped={...candidate,edges:candidate.edges.slice(),
            faces:candidate.faces.map(f=>({...f,loops:f.loops.map(l=>l.slice())}))};
          const saved=chainEdges(grouped);
          if(saved){
            result=await compact(grouped,true)||revised(grouped,await factory(),true);
            if(result)result.report.unified=true;
            else result=revised(grouped,await factory());
            if(result)result.report.groupedEdges=saved;
          }
        }catch(error){trace?.({chainError:String(error)})}
      }
      if(!result)result=revised(candidate,factory?await factory():oc);
      if(result){
        result.report.contours=candidate.recovery;
        result.report.warnings=[...(result.report.warnings||[]),'Contornos reconstruidos. Comprueba los cortes antes de imprimir.'];
      }
      return result;
    }catch(error){trace?.({contourError:String(error)});return null}
  }
  if(last.brep.faces.some(f=>f.S.type==='plane'&&f.loops.length===1&&f.loops[0].length===2)){
    const result=await recover(true);
    if(result)return result;
  }
  if(combined){
    try{
      const result=await compact(combined)||revised(combined,factory?await factory():oc);
      if(result)return result;
    }catch(error){trace?.({joinError:String(error)})}
  }
  function repaired(result,trimmed){
    result.report.repairedTrims=trimmed.fixed;
    if(trimmed.arcs)result.report.warnings=[...(result.report.warnings||[]),
      'Se han rectificado arcos pequeños en paredes cilíndricas. Comprueba los redondeos.'];
    return result;
  }
  // Detectar contornos que ya fallan en la forma validada antes de
  // escribir y volver a leer un STEP que no se podrá usar.
  if(!combined&&cache.shape&&cache.step===last.step&&last.report.curves.bspline&&
      last.report.types.extrusion&&
      (last.report.repairs||last.report.curves.poly||last.report.types.torus||last.report.types.bspline)){
    try{
      const fine=last.report.curves.poly && !last.report.types.bspline && !last.report.types.torus;
      const missing=fine ? missingMesh(oc,cache.shape,.035,.15) : missingMesh(oc,cache.shape);
      trace?.({missingBeforeExport:missing});
      if(missing&&last.report.types.torus){
        const trimmed=repairTrims(last.brep);
        if(trimmed?.arcs){
          const result=await compact(trimmed)||revised(trimmed,factory?await factory():oc);
          if(result)return repaired(result,trimmed);
        }
      }else if(missing){
        const result=await recover();
        if(result&&fine){
          const audit=auditText(factory?await factory():oc,result.step,.035,.15);
          if(audit.ok&&audit.solids===result.report.audit.solids){
            result.report.fineAudit=audit;
            return result;
          }
        }else if(result)return result;
      }
    }catch(error){trace?.({preflightError:String(error)})}
  }
  let final = null;
  if (!globalThis.process?.env?.NOREEXPORT) {
    if (cache.shape && cache.step === last.step) final = reexport(oc, last.step, cache.shape,last.report);
    else final = reexport(factory ? await factory() : oc, last.step,null,last.report);
  }
  if(!final || !last.report.audit?.ok){
    if(last.report.audit?.missing?.length>=3){
      const result=await recover();
      if(result)return result;
    }
    if(last.report.types.torus && last.report.curves.bspline){
      try{
        const result=revised(recoverDraft(fairEdges(combined||last.brep,.008),mesh,seg),factory?await factory():oc);
        if(result){result.report.faired=true;return result}
      }catch(error){trace?.({fairError:String(error)})}
    }
    try{
      const trimmed=repairTrims(combined||last.brep);
      if(trimmed){
        const result=await compact(trimmed)||revised(trimmed,factory?await factory():oc);
        if(result)return repaired(result,trimmed);
      }
    }catch(error){trace?.({trimError:String(error)})}
    const recovered=await recover();
    if(recovered)return recovered;
    const original=auditText(factory?await factory():oc,last.step);
    if(!original.ok)throw Error('No se puede triangular el sólido completo. Caras sin malla: '+original.missing.length);
    last.report.audit=original;
    final=null;
  }
  if (final) { last.step = final; last.report.reexported = true; }
  return { ...last, ...state };
  } catch(error) {
    if (!hasRings) throw error;
    throw Object.assign(new Error('No se pudo validar la banda circular.',{cause:error}),{ringConversion:true});
  } finally { release(); }
}

// Distancia a las superficies asignadas, antes de recortarlas. La prueba
// independiente del STEP exportado también mide el contorno ya recortado.
function residuals({mesh,seg}) {
  const err = new Float64Array(mesh.nv);
  for (let h=0;h<mesh.T.length;h++) {
    const v=mesh.T[h], S=seg.prims[seg.reg[Math.floor(h/3)]].S;
    err[v]=Math.max(err[v],Math.abs(dist(S,mesh.V.subarray(3*v,3*v+3))));
  }
  let sum=0, max=0;
  for (const e of err) { sum+=e*e; max=Math.max(max,e); }
  return {sum,max};
}
function betterFit(base,candidate,faceted=false) {
  const a=base.report, b=candidate.report;
  if (!candidate.check.valid || !b.reexported || b.freeform || b.types.bspline ||
      b.faces>=a.faces || b.edgeDeviation>a.edgeDeviation ||
      !(b.types.cylinder>(a.types.cylinder||0))) return false;
  if (faceted) {
    if (b.demoted>=a.demoted || (b.curves.poly||0)>=(a.curves.poly||0) ||
        Math.abs(b.checkedVolume-a.volume)>Math.abs(a.checkedVolume-a.volume) ||
        b.faces-b.types.plane<a.faces-a.types.plane) return false;
  } else if (b.demoted || b.curves.poly || b.edgeDeviation>=a.edgeDeviation ||
      Math.abs(b.checkedVolume-a.checkedVolume)>.0001*a.volume) return false;
  for (const [k,n] of Object.entries(a.types)) {
    if(k!=='plane' && k!=='bspline' && !(b.types[k]>=n))return false;
  }
  const old=residuals(base), updated=residuals(candidate);
  return updated.max<old.max && updated.sum<old.sum;
}
