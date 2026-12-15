import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
const url = new URL('../static/vendor/replicad_single.wasm',import.meta.url);
writeFileSync(url,gunzipSync(readFileSync(new URL(url.href+'.gz'))));
