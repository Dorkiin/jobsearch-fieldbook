import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { maskedSpan,vacancyKey } from '../src/domain/pilot.mjs';
import { budget,gateway } from '../src/server/managed.mjs';
import { publish } from '../scripts/managed-index.mjs';

const ledger=()=>join(tmpdir(),randomUUID()+'.sqlite');
test('Managed parsing stays off without review and reserves even failed requests across restarts',async()=>{
  const file=ledger();
  const env={FIELDBOOK_AI_ORIGIN:'https://example.invalid',FIELDBOOK_PILOT_TOKEN:randomUUID(),
    FIELDBOOK_AI_LEDGER:file,MISTRAL_API_KEY:'fake'};
  assert.equal(gateway(env),null);
  const approved={...env,FIELDBOOK_AI_REVIEW:'approved'};
  assert.equal(gateway({...approved,FIELDBOOK_AI_LEDGER:join(ledger(),'missing.sqlite')}),null);
  const calls=[];
  const provider=async(url,params)=>{calls.push({url,params});return new Response('fail',{status:503});};
  const serve=gateway(approved,provider);
  const input={consent:true,fragments:['analyst','[date]','[hidden] ag'],lines:[0,0,0]};
  async function send(handle,body,access=true){
    const raw=JSON.stringify(body);
    const req=Object.assign(Readable.from([raw]),{method:'POST',url:'/api/pilot/structure',headers:{
      'content-type':'application/json','content-length':String(Buffer.byteLength(raw)),
      origin:env.FIELDBOOK_AI_ORIGIN,authorization:access?'Bearer '+env.FIELDBOOK_PILOT_TOKEN:''}});
    let result;
    await handle(req,{once(){},writeHead(status){result=status;return {end(){}};}});
    return result;
  }
  assert.equal(await send(serve,input,false),403);
  assert.equal(await send(serve,{...input,consent:false}),400);
  assert.equal(await send(serve,{...input,fragments:['name@example.org','[date]','[hidden]']}),400);
  assert.equal(await send(serve,{...input,extra:'private'}),400);
  assert.equal(calls.length,0);
  assert.equal(await send(serve,input),503);
  assert.equal(await send(gateway(approved,provider),input),429);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://api.eu.mistral.ai/v1/chat/completions');
  assert.equal(calls[0].params.redirect,'error');
  assert.equal(JSON.parse(calls[0].params.body).model,'mistral-small-2603');
  assert.ok(!calls[0].params.body.includes(env.FIELDBOOK_PILOT_TOKEN));
});

test('Budget stops on attempt 501 and rolls over in UTC',()=>{
  const reserve=budget(':memory:');
  const start=Date.UTC(2026,1,1);
  for(let i=0;i<500;i++)assert.equal(reserve(start+i*15000),true);
  assert.equal(reserve(start+500*15000),false);
  assert.ok(reserve(Date.UTC(2026,2,1)));
});

test('No literal employer, name, date or achievement is used for classification',()=>{
  const parts=['Lead Analyst','2020','Example GmbH','• Reduced backlog by 42%.'];
  assert.deepEqual(parts.map((text,i)=>maskedSpan({text,header:i<3})),
    ['lead analyst','[date]','[hidden] gmbh','[bullet]']);
});

test('Refresh reuses unchanged vectors, drops obsolete evidence and requires a version match',async()=>{
  const job={canonicalId:'one',role:'A',posting:'work'};
  const hash=await vacancyKey(job);
  const manifest={jobs:{[hash]:'Engineer'},goals:['Engineering']};
  const boards=[{jobs:[job]}];
  const batches=[];
  const embed=async input=>{batches.push(input);return input.map(()=>Array(1024).fill(1));};
  const original=await publish(boards,manifest,null,embed);
  await assert.rejects(publish([{jobs:[],partial:true}],manifest,original,embed));
  const again=await publish(boards,manifest,original,embed);
  assert.deepEqual(again,original);
  assert.equal(batches.length,1);
  await publish(boards,manifest,{...original,model:'other'},embed);
  assert.equal(batches.length,2);
  job.posting='other work';
  const changed=await publish(boards,manifest,original,embed);
  assert.equal(Object.keys(changed.jobs).length,0);
  assert.equal(batches.length,2);
  await assert.rejects(publish(boards,manifest,null,async()=>[]));
});
