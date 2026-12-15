// Extraer las operaciones efectivamente aplicadas sin ejecutar el fichero STEP.
import fs from 'node:fs';
import {readRecipe} from '../static/core/recipe.js';
const [, , file]=process.argv;
if(!file)throw Error('Uso: node tools/operations.mjs pieza.step');
console.log(JSON.stringify(readRecipe(fs.readFileSync(file,'utf8')),null,2));
