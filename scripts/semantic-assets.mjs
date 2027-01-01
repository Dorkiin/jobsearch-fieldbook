import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const dir='dist/web/e5-761b726';
const revision='761b726dd34fb83930e26aab4e9ac3899aa1fa78';
await mkdir(dir,{recursive:true});
// SHA-256 checksums of the two public files at the pinned revision.
for (const [hash,file] of [
  ['f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193','model_quantized.onnx'],
  ['0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39','tokenizer.json']
]) {
  const local=process.env.MATCHMAPPE_E5_DIR;
  const path=file.endsWith('.onnx')?'onnx/'+file:file;
  const bytes=local?await readFile(join(local,file)):Buffer.from(await (await fetch(
    'https://huggingface.co/Xenova/multilingual-e5-small/resolve/'+revision+'/'+path,
    {signal:AbortSignal.timeout(180000)})).arrayBuffer());
  if (createHash('sha256').update(bytes).digest('hex')!==hash) throw Error('Unexpected E5 asset: '+file);
  await writeFile(join(dir,file),bytes);
}
for (const name of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']) {
  await copyFile('node_modules/onnxruntime-web/dist/'+name,join(dir,name));
}
await copyFile('node_modules/@huggingface/tokenizers/dist/tokenizers.min.mjs',join(dir,'tokenizers.min.mjs'));
await copyFile('node_modules/@huggingface/tokenizers/LICENSE',join(dir,'tokenizers-LICENSE.txt'));
await copyFile('catalog/NOTICE.txt',join(dir,'NOTICE.txt'));
if (process.env.MATCHMAPPE_PERSONAL !== 'off') {
  const raw=await readFile(process.env.MATCHMAPPE_E5_INDEX || 'catalog/e5.json','utf8');
  const records=Object.entries(JSON.parse(raw));
  if (!records.length || !records.every(([k,v])=>/^[a-f0-9]{64}$/.test(k) && typeof v==='string' && /^[a-zA-Z0-9+/]{2048}$/.test(v))) {
    throw Error('Expected only hashed public passages and 384-dimensional vectors');
  }
  await writeFile(join(dir,'public.json'),raw);
  const page='dist/web/index.html';
  const html=await readFile(page,'utf8');
  if (!html.includes('name="semantic-discovery"')) {
    await writeFile(page,html.replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="script-src 'self'"><meta name="semantic-discovery" content="enabled">`));
  }
}
