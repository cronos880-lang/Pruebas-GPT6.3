// Un comentario ISO 10303-21 conserva la hipótesis sin alterar las entidades CAD.
// Solo se adjunta una operación que el motor realmente ha ejecutado y medido.
export function withRecipe(step,recipe){
  const json=JSON.stringify(recipe,null,1).replace(/[^\x20-\x7e\n]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
  if(json.includes('*/')||json.includes('/*'))throw Error('Texto no admitido.');
  return step.replace('ISO-10303-21;',()=> 'ISO-10303-21;\n/* G5_RECIPE_V1\n'+json+'\n*/');
}
export function readRecipe(step){
  const match=step.match(/\/\* G5_RECIPE_V1\s+([\s\S]*?)\*\//);
  if(!match)throw Error('Este STEP no contiene una reconstrucción por operaciones G5.');
  return JSON.parse(match[1]);
}
