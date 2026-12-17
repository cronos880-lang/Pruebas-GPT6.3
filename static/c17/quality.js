import {visit,scope} from '../core/inspection.js';

export function auditShape(oc,shape,linear=.08,angular=.35){
  const pool=scope();
  try{
    let faces=0,solids=0,triangularPlanes=0;
    const missing=[];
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
        if(String(surf.GetType())==='GeomAbs_Plane'){
          let edges=0;
          visit(oc,face,'Edge',()=>edges++);
          if(edges===3)triangularPlanes++;
        }
      }finally{local.close()}
    });
    return {faces,solids,missing,triangularPlanes,linear,angular,
      ok:!!(solids&&faces&&mesh.IsDone()&&!missing.length)};
  }finally{pool.close()}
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
