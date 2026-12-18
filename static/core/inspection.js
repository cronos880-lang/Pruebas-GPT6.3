// Medir los bytes que realmente va a recibir el usuario, después de la reescritura.
import {compare} from './distance.js';
export function scope(){
  const held=[];
  return {keep:o=>{held.push(o);return o},close(){for(let i=held.length-1;i>=0;i--)held[i]?.delete();held.length=0}};
}
export function visit(oc,shape,kind,fn) {
  const E=oc.TopAbs_ShapeEnum,ex=new oc.TopExp_Explorer(shape,E['TopAbs_'+kind.toUpperCase()],E.TopAbs_SHAPE);
  try {for(;ex.More();ex.Next()){
    const raw=ex.Current(),obj=oc.TopoDS[kind](raw);
    try{fn(obj)}finally{obj.delete();raw.delete()}
  }}finally{ex.delete()}
}
export function writeShape(oc,shape){
  const pool=scope(),hold=pool.keep,done=oc.IFSelect_ReturnStatus.IFSelect_RetDone;
  try {
    const writer=hold(new oc.STEPControl_Writer()),progress=hold(new oc.Message_ProgressRange());
    if(writer.Transfer(shape,oc.STEPControl_StepModelType.STEPControl_AsIs,true,progress)!==done||
        writer.Write('/rebuild.step')!==done)throw Error('No se pudo escribir la operación CAD.');
    return oc.FS.readFile('/rebuild.step',{encoding:'utf8'});
  }finally{pool.close();try{oc.FS.unlink('/rebuild.step')}catch{}}
}
const names={GeomAbs_Plane:'plane',GeomAbs_Cylinder:'cylinder',GeomAbs_Cone:'cone',GeomAbs_Torus:'torus',GeomAbs_Sphere:'sphere',GeomAbs_BSplineSurface:'bspline',GeomAbs_SurfaceOfExtrusion:'extrusion'};
export function readFinal(oc,text,afterMesh) {
  const pool=scope(),hold=pool.keep;
  try{
    const reader=hold(new oc.STEPControl_Reader()),progress=hold(new oc.Message_ProgressRange());
    oc.FS.writeFile('/inspect.step',text);
    if(reader.ReadFile('/inspect.step')!==oc.IFSelect_ReturnStatus.IFSelect_RetDone||!reader.TransferRoots(progress))throw Error('STEP ilegible.');
    const shape=hold(reader.OneShape());
    if(!hold(new oc.BRepCheck_Analyzer(shape,true,false,false)).IsValid())throw Error('STEP final inválido.');
    let solids=0,faces=0;
    visit(oc,shape,'Solid',()=>solids++);
    if(!solids)throw Error('El STEP no contiene sólidos.');
    const props=hold(new oc.GProp_GProps());
    oc.BRepGProp.VolumePropertiesGK(shape,props,1e-5,true,true,false,false,false);
    const volume=props.Mass();
    oc.BRepGProp.SurfaceProperties(shape,props,1e-5,false);
    const area=props.Mass();
    if(!(volume>0&&area>0&&isFinite(volume+area)))throw Error('Propiedades físicas no válidas.');
    const mesher=hold(new oc.BRepMesh_IncrementalMesh(shape,0.005,false,0.095,false));
    if(!mesher.IsDone())throw Error('No se pudo triangular el STEP final.');
    const V=[],T=[],types={};
    visit(oc,shape,'Face',face=>{
      const local=scope(),use=local.keep;
      try{
        const type=names[use(new oc.BRepAdaptor_Surface(face,true)).GetType()]||'other';
        types[type]=(types[type]||0)+1;faces++;
        const loc=use(new oc.TopLoc_Location()),tri=use(oc.BRep_Tool.Triangulation(face,loc,0));
        if(!tri?.NbTriangles())throw Error('Una cara del STEP no se puede medir.');
        const tr=use(loc.Transformation()),off=V.length/3-1;
        for(let i=1;i<=tri.NbNodes();i++){
          const p=tri.Node(i),q=p.Transformed(tr);V.push(q.X(),q.Y(),q.Z());q.delete();p.delete();
        }
        for(let i=1;i<=tri.NbTriangles();i++){
          const t=tri.Triangle(i);T.push(off+t.Value(1),off+t.Value(2),off+t.Value(3));t.delete();
        }
      }finally{local.close()}
    });
    afterMesh?.(shape);
    return {solids,faces,types,volume,area,cad:{cad:true,V:Float64Array.from(V),T:Uint32Array.from(T)}};
  }finally{pool.close();try{oc.FS.unlink('/inspect.step')}catch{}}
}
export async function inspect(oc,text,mesh,parallel,afterMesh){
  const {cad,...stats}=readFinal(oc,text,afterMesh);
  const deviation=await compare(mesh,cad,parallel);
  return {...stats,deviation};
}
