import {directed} from './core/distance.js';
self.onmessage=({data})=>{
  try{self.postMessage({result:directed(data.a,data.b)})}
  catch(e){self.postMessage({error:String(e)})}
};
