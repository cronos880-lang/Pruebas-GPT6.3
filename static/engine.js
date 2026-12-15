// Cada conversión ejecuta un único motor. La selección se realiza antes de analizar la malla.
export function route(triangles, experimental=false) {
  if(!Number.isInteger(triangles)||triangles<1||triangles>1000000)throw Error('STL vacío, inválido o superior a un millón de triángulos.');
  if(triangles>400000||experimental)return 'G5';
  return 'C17';
}
export async function engineFor(triangles,experimental){
  const name=route(triangles,experimental);
  const api=name==='C17'?await import('./c17/convert.js'):await import('./core/convert.js');
  return {name,convert:api.convertValidated};
}
