import {visit,scope} from '../core/inspection.js';

export function auditShape(oc,shape,linear=.08,angular=.35){
  const pool=scope();
  try{
    let faces=0,solids=0,triangularPlanes=0;
    const missing=[],types={};
    const props=pool.keep(new oc.GProp_GProps());
    oc.BRepGProp.VolumePropertiesGK(shape,props,1e-5,true,true,false,false,false);
    const volume=props.Mass();
    oc.BRepGProp.SurfaceProperties(shape,props,1e-5,false);
    const area=props.Mass();
    visit(oc,shape,'Solid',()=>solids++);
    const mesh=pool.keep(new oc.BRepMesh_IncrementalMesh(shape,linear,false,angular,false));
    visit(oc,shape,'Face',face=>{
      faces++;
      const local=scope();
      try{
        const loc=local.keep(new oc.TopLoc_Location());
        const tri=local.keep(oc.BRep_Tool.Triangulation(face,loc,0));
        if(!tri?.NbTriangles())missing.push(faces);
        const surf=local.keep(new oc.BRepAdaptor_Surface(face,true));
        const type=String(surf.GetType()).replace(/^GeomAbs_/,'').replace(/Surface$/,'').toLowerCase();
        types[type]=(types[type]||0)+1;
        if(type==='plane'){
          let edges=0;
          visit(oc,face,'Edge',edge=>{
            if(edges>=3){edges++;return}
            const c=local.keep(new oc.BRepAdaptor_Curve(edge));
            edges+=String(c.GetType())==='GeomAbs_Line'?1:4;
          });
          if(edges===3)triangularPlanes++;
        }
      }finally{local.close()}
    });
    return {faces,solids,types,volume,area,missing,triangularPlanes,linear,angular,
      ok:!!(volume>0&&area>0&&Number.isFinite(volume+area)&&solids&&faces&&mesh.IsDone()&&!missing.length)};
  }finally{pool.close()}
}
// Volver a mallar el sólido reabierto sin reutilizar las triangulaciones
// de la prueba anterior. Si el núcleo no permite limpiarlo, releer el STEP.
export function remesh(oc,shape,linear,angular){
  oc.BRepTools.Clean(shape,true);
  return auditShape(oc,shape,linear,angular);
}

export function auditText(oc,text,linear,angular){
  const pool=scope(),file='/g8-audit.step';
  try{
    const reader=pool.keep(new oc.STEPControl_Reader()),progress=pool.keep(new oc.Message_ProgressRange());
    oc.FS.writeFile(file,text);
    if(reader.ReadFile(file)!==oc.IFSelect_ReturnStatus.IFSelect_RetDone||!reader.TransferRoots(progress))
      throw Error('Falló la relectura del STEP.');
    const shape=pool.keep(reader.OneShape());
    const check=pool.keep(new oc.BRepCheck_Analyzer(shape,true,false,false));
    if(!check.IsValid())throw Error('El STEP reabierto es inválido.');
    return auditShape(oc,shape,linear,angular);
  }finally{pool.close();try{oc.FS.unlink(file)}catch{}}
}

// Sonda sobre el sólido ya leído. La auditoría final sigue leyendo el STEP.
export function missingMesh(oc,shape,linear=.08,angular=.35){
  const pool=scope();
  try{
    pool.keep(new oc.BRepMesh_IncrementalMesh(shape,linear,false,angular,false));
    let missing=0;
    visit(oc,shape,'Face',face=>{
      const local=scope();
      try{
        const loc=local.keep(new oc.TopLoc_Location());
        const tri=local.keep(oc.BRep_Tool.Triangulation(face,loc,0));
        if(!tri?.NbTriangles())missing++;
      }finally{local.close()}
    });
    return missing;
  }finally{pool.close()}
}
