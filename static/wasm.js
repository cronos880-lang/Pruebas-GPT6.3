export async function loadWasm(){
  const url=new URL('./vendor/replicad_single.wasm.gz',import.meta.url);
  const response=await fetch(url);
  if(!response.ok)throw Error('No se pudo leer el motor CAD local.');
  let bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]===31&&bytes[1]===139){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes=new Uint8Array(await new Response(stream).arrayBuffer());
  }
  return WebAssembly.compile(bytes);
}

