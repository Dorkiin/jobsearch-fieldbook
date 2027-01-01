import { discover } from './discovery.mjs';

const dir='/e5-761b726/';
async function asset(file) {
  const response=await fetch(dir+file,{credentials:'omit',redirect:'error',cache:file==='public.json'?'no-cache':'force-cache'});
  if (!response.ok) throw Error('Model unavailable');
  return response;
}

async function encoder() {
  const ort=await import(dir+'ort.wasm.min.mjs');
  const {Tokenizer}=await import(dir+'tokenizers.min.mjs');
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=new URL(dir,location.origin).href;
  const tokenizer=new Tokenizer(await (await asset('tokenizer.json')).json(),{
    tokenizer_class:'XLMRobertaTokenizer',bos_token:'<s>',eos_token:'</s>',unk_token:'<unk>',pad_token:'<pad>',mask_token:'<mask>',
  });
  const bytes=await (await asset('model_quantized.onnx')).arrayBuffer();
  const model=await ort.InferenceSession.create(new Uint8Array(bytes),{executionProviders:['wasm']});
  return async text=>{
    const ids=tokenizer.encode(text).ids;
    if (ids.length>512) ids.splice(511,ids.length-512);
    const tensor=values=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),[1,ids.length]);
    const output=await model.run({input_ids:tensor(ids),attention_mask:tensor(ids.map(()=>1)),token_type_ids:tensor(ids.map(()=>0))});
    const hidden=output[model.outputNames[0]];
    const vector=new Float32Array(hidden.dims[2]);
    const data=hidden.data;
    for (let i=0;i<data.length;i++) vector[i%vector.length]+=data[i];
    hidden.dispose();
    const length=Math.hypot(...vector);
    if (!Number.isFinite(length)||!length) throw Error('Invalid vector');
    return vector.map(x=>x/length);
  };
}

// A cache failure only costs another inference. No query or CV is persisted.
async function publicEncoder(encode) {
  const bundled=await asset('public.json').then(r=>r.json()).catch(()=>({}));
  let cache;
  try {
    cache=await caches.open('matchmappe-e5-761b726');
    if ((await cache.keys()).length>1500) {
      await caches.delete('matchmappe-e5-761b726');
      cache=await caches.open('matchmappe-e5-761b726');
    }
  } catch { cache=null; }
  return async text=>{
    let key;
    try {
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
      const id=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
      if (bundled[id]) {
        const vector=new Float32Array(Uint8Array.from(atob(bundled[id]),c=>c.charCodeAt(0)).buffer);
        if (vector.length===384 && Math.abs(Math.hypot(...vector)-1)<.001) return vector;
      }
      if (cache) {
        key=location.origin+dir+id;
        const hit=await cache.match(key);
        if (hit) {
          const vector=new Float32Array(await hit.arrayBuffer());
          if (vector.length===384 && Math.abs(Math.hypot(...vector)-1)<.001) return vector;
        }
      }
    } catch { cache=null; }
    const vector=await encode('passage: '+text);
    if (cache && key) {
      try { await cache.put(key,new Response(vector)); } catch { cache=null; }
    }
    return vector;
  };
}

async function run(data) {
  const encode=await encoder();
  const passage=await publicEncoder(encode);
  return discover(data,{passage,query:text=>encode('query: '+text)},message=>self.postMessage(message));
}

self.onmessage=async event=>{
  try { self.postMessage(await run(event.data)); }
  catch { self.postMessage(null); }
};
