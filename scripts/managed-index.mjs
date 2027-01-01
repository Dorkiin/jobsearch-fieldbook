import { readFile,writeFile,rename } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { embedVersion,vacancyKey } from '../src/domain/pilot.mjs';
import { budget } from '../src/server/managed.mjs';

export async function publish(boards,approved,old,embed) {
  if(!boards.length||boards.some(b=>b.stale||b.partial||b.error))throw Error('Keep last complete catalog');
  const keys=new Set(await Promise.all(boards.filter(b=>!b.stale&&!b.partial).flatMap(b=>
    b.jobs.filter(j=>!j.stale&&j.canonicalId).map(vacancyKey))));
  const terms=Object.fromEntries(Object.entries(approved.jobs).filter(([id])=>keys.has(id)));
  const texts=[...new Set([...Object.values(terms),...approved.goals])];
  if(!texts.length || texts.some(t=>typeof t!=='string'||t.length>120||!t.trim()||/[@:/]|\d{5}|www\.|https/i.test(t)))throw Error('Invalid public terms');
  const previous=old?.model===embedVersion?old.vectors:{};
  const missing=texts.filter(t=>!Object.hasOwn(previous,t));
  if(missing.length>64||Buffer.byteLength(JSON.stringify(missing))>5000)throw Error('Batch exceeds pilot limit');
  const vectors=Object.fromEntries(texts.filter(t=>Object.hasOwn(previous,t)).map(t=>[t,previous[t]]));
  if(missing.length) {
    const result=await embed(missing);
    if(result.length!==missing.length)throw Error('Incomplete index');
    missing.forEach((text,i)=>vectors[text]=result[i]);
  }
  for(const vector of Object.values(vectors)) {
    if(!Array.isArray(vector)||vector.length!==1024||!vector.every(Number.isFinite)||!Math.hypot(...vector))throw Error('Invalid vector');
  }
  return {model:embedVersion,jobs:terms,goals:approved.goals,vectors};
}

async function main() {
  const [snapshot,manifest,dest]=process.argv.slice(2);
  const bytes=await readFile(manifest);
  const env=process.env;
  if(createHash('sha256').update(bytes).digest('hex')!==env.MATCHMAPPE_APPROVED_SHA256)throw Error('Review public manifest first');
  const boards=JSON.parse(await readFile(snapshot,'utf8'));
  const old=await readFile(dest,'utf8').then(JSON.parse).catch(e=>{if(e.code!=='ENOENT')throw e;});
  const result=await publish(boards,JSON.parse(bytes.toString()),old,async input=>{
    if(env.MATCHMAPPE_AI_REVIEW!=='approved'||!env.MISTRAL_API_KEY||!env.MATCHMAPPE_AI_LEDGER||
      !budget(env.MATCHMAPPE_AI_LEDGER)(Date.now()))throw Error('Disabled or limited');
    const res=await fetch('https://api.eu.mistral.ai/v1/embeddings',{method:'POST',redirect:'error',
      signal:AbortSignal.timeout(20000),headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.MISTRAL_API_KEY},
      body:JSON.stringify({input,model:embedVersion})});
    if(!res.ok)throw Error();
    const json=await res.json();
    if(json.model!==embedVersion||json.data.some((row,i)=>row.index!==i))throw Error();
    return json.data.map(row=>row.embedding);
  });
  await writeFile(dest+'.tmp',JSON.stringify(result));
  await rename(dest+'.tmp',dest);
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)main().catch(()=>{
  console.error('Publication failed. Keep the last complete index.');process.exitCode=1;
});
