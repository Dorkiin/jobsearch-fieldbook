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

test('Tailoring accepts only consented local excerpts and checks references and figures',async()=>{
  const {rewriteRequest,validateRewrite}=await import('../src/domain/rewrite.mjs');
  const input={consent:true,focus:'Operations analyst',lines:['Reported across 4 regions','Built dashboards']};
  const edits={lead:{id:1,text:'Built dashboards'},supporting:{id:0,text:'Reported across 4 regions'},edit0:input.lines[0],edit1:input.lines[1]};
  for (const change of [{consent:false},{lines:[]},{lines:['email@example.com']},{name:'Private'}])
    assert.throws(()=>rewriteRequest({...input,...change}));
  assert.deepEqual(validateRewrite(input,edits).sources,[1,0]);
  assert.ok(validateRewrite(input,{...edits,edit1:'Led dashboard development'}).bullets[1].keepOriginal);
  assert.ok(validateRewrite(input,{...edits,edit0:'Reported across regions'}).bullets[0].keepOriginal);
  for (const change of [{lead:{id:2,text:'Sales'}},{supporting:null},{lead:{id:1,text:'4 regions'}},
    {edit0:undefined},{edit1:'Built 14 dashboards'}])
    assert.throws(()=>validateRewrite(input,{...edits,...change}));
  const token=randomUUID();
  let calls=0;
  async function send(origin,flag,body,method='POST',site=origin,access=token) {
    const serve=gateway({FIELDBOOK_AI_ORIGIN:origin,FIELDBOOK_AI_REVIEW:'approved',FIELDBOOK_TAILOR:flag,
      MISTRAL_API_KEY:'fake',FIELDBOOK_PILOT_TOKEN:token,FIELDBOOK_AI_LEDGER:ledger()},async(url,params)=>{
      calls++;
      assert.equal(url,'https://api.eu.mistral.ai/v1/chat/completions');
      const prompt=JSON.parse(params.body);
      assert.equal(prompt.model,'mistral-small-2603');
      assert.ok(prompt.response_format.json_schema.strict);
      return Response.json({model:prompt.model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(edits)}}]});
    });
    const raw=JSON.stringify(body);
    const req=Object.assign(Readable.from([raw]),{method,url:'/api/pilot/tailor',headers:{
      'content-type':'application/json','content-length':String(Buffer.byteLength(raw)),origin:site,authorization:'Bearer '+access}});
    let status;
    const headers=new Map();
    await serve(req,{setHeader(k,v){headers.set(k,v);},once(){},writeHead(code){status=code;return {end(){}};}});
    if(origin==='https://matchmappe.de' && site===origin) {
      assert.equal(headers.get('Access-Control-Allow-Origin'),origin);
      assert.equal(headers.get('Vary'),'Origin');
    } else assert.equal(headers.size,0);
    return status;
  }
  const local='http://127.0.0.1:4319';
  assert.equal(await send('https://example.invalid','1',input),403);
  assert.equal(await send(local,'0',input),403);
  assert.equal(await send(local,'1',{...input,consent:false}),400);
  assert.equal(await send(local,'1',input),200);
  const publicSite='https://matchmappe.de';
  const retired='https://jobsearch-fieldbook.onrender.com';
  assert.equal(await send(retired,'1',input,'OPTIONS'),403);
  assert.equal(await send(publicSite,'1',input,'OPTIONS',retired),403);
  assert.equal(await send(publicSite,'1',input,'OPTIONS'),204);
  assert.equal(await send(publicSite,'1',input,'POST','https://other.invalid'),403);
  assert.equal(await send(publicSite,'1',input,'POST',publicSite,randomUUID()),403);
  assert.equal(await send(publicSite,'1',{...input,consent:false}),400);
  assert.equal(await send(publicSite,'1',input),200);
  assert.equal(calls,2);
});

test('Job context includes duties and keeps eligibility questions out of rewriting',async()=>{
  const {jobFocus,selectEvidence,validateRewrite,rewriteRequest}=await import('../src/domain/rewrite.mjs');
  const focus=jobFocus({role:'Analyst',posting:'Our team\nKey job responsibilities\n• Reconcile accounts\n• Check invoices\nAbout us\n• Benefits',
    mustHaves:'Excel\nNational of a member state'});
  assert.equal(focus,'Analyst\n• Reconcile accounts\n• Check invoices\nExcel');
  assert.equal(jobFocus({role:'Analyst',posting:'Aufgaben\n• '+'x'.repeat(910)+'\n• Berichte erstellen'}),'Analyst\n• Berichte erstellen');
  const rows=[{text:'Stocked shelves'},{text:'Checked invoices'}];
  assert.deepEqual([...selectEvidence(rows,[{text:'Checked invoices',score:4}])],[rows[1]]);
  const body={consent:true,focus,lines:['Reviewed 12 invoices']};
  assert.deepEqual(rewriteRequest(body).format.required,['edit0']);
  const result=validateRewrite(body,{edit0:'Checked 12 invoices'});
  assert.equal(result.profile,'');
  assert.equal(result.bullets[0].keepOriginal,false);
  assert.throws(()=>validateRewrite(body,{edit0:'Checked 100 invoices'}));
});
